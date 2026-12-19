import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Trend } from 'k6/metrics';
import {
    initTimeline,
    recordTimelineRequest,
    TIMELINE_OP_CREATE,
    TIMELINE_OP_DELETE,
    TIMELINE_OP_LIST,
    TIMELINE_OP_MODIFY,
} from './timeline.js';

/**
 * Shared configuration and HTTP helpers for the k6 load-test scripts.
 *
 * The target under test is configured through the BASE_URL environment
 * variable (`k6 run -e BASE_URL=http://host:port script.js`); `run.mjs`
 * exposes it as the `--base-url` parameter.
 */

/** Base URL of the REST API; override with `-e BASE_URL=http://host:port`. */
const DEFAULT_BASE_URL = 'http://localhost:8080';

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const TRANSACTION_TYPES = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER', 'PAYMENT'];
const TRANSACTION_STATUSES = ['PENDING', 'COMPLETED', 'FAILED', 'REVERSED'];
const MAX_AMOUNT_CENTS = 10000000;

// Pass criteria shared by the load scenarios (see buildLoadThresholds).
const MAX_FAILED_REQUEST_RATE = 0.01;
const P95_DURATION_THRESHOLD_MS = 100;
const P99_DURATION_THRESHOLD_MS = 200;

// Labels of the checks recorded by the shared load-iteration helpers.
const CREATE_OK_CHECK = 'create status is 200';
const LIST_OK_CHECK = 'list status is 200';
const LIST_SHAPE_CHECK = 'list body has data and total';

// Knobs shared by every ramping-vus scenario (`-e VUS=... -e DURATION=...`).
const ENV_VUS = 'VUS';
const ENV_DURATION = 'DURATION';
const ENV_HOLD = 'HOLD';
const DEFAULT_RAMP_VUS = 10;
const DEFAULT_RAMP_DURATION = '30s';

// Ramping-vus scenarios start from zero VUs and grow linearly to the target.
const INITIAL_RAMP_VUS = 0;

// Trend statistics written to the k6 summary and the --summary-export JSON.
// p(99) is included explicitly so http_req_duration and the per-operation
// mixed_*_duration Trends expose p(99) to the HTML report (k6 only exports
// p(90)/p(95) by default).
const SUMMARY_TREND_STATS = ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'];

// Each VU compares the global completed-iteration counter at most once per
// second; the resulting window rate is pushed to the `qps` Trend metric.
const QPS_SAMPLE_INTERVAL_MS = 1000;
const QPS_METRIC_NAME = 'qps';

// Each sample is the iteration rate observed over roughly one second; the
// `max` of this Trend in the k6 summary is the peak QPS of the whole run.
const observedQps = new Trend(QPS_METRIC_NAME, false);

// Per-VU sampling state: every VU gets its own copy of init-level variables.
let qpsLastSampleTimeMs = 0;
let qpsLastCompletedIterations = 0;

/** Returns the configured API base URL without a trailing slash. */
export function getBaseUrl() {
    return (__ENV.BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

/** Reads a positive numeric environment variable, falling back to `fallback`. */
function positiveNumberEnv(name, fallback) {
    const raw = __ENV[name];
    if (raw === undefined || raw === '') {
        return fallback;
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`${name} must be a positive number, got: ${raw}`);
    }
    return value;
}

/**
 * Reads an integer environment variable in [minValue, maxValue], or
 * `fallback`. When `maxValue` is omitted only the lower bound is enforced.
 */
export function integerEnv(name, fallback, minValue, maxValue) {
    const raw = __ENV[name];
    if (raw === undefined || raw === '') {
        return fallback;
    }
    const value = Number(raw);
    if (!Number.isInteger(value) || value < minValue) {
        throw new Error(`${name} must be an integer >= ${minValue}, got: ${raw}`);
    }
    if (maxValue !== undefined && value > maxValue) {
        throw new Error(`${name} must be an integer <= ${maxValue}, got: ${raw}`);
    }
    return value;
}

/** Returns a uniformly distributed integer in [min, max] (both inclusive). */
export function randomInteger(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Reads the knobs shared by every ramping-vus scenario: the VU count reached
 * at the end of the ramp, the duration of the linear 0 -> VUS ramp, and the
 * optional steady-state plateau (HOLD). When HOLD is set, the target VU count
 * is held for that duration after the ramp ends, so the run also covers a
 * constant-load window instead of only the moving ramp. An empty HOLD (the
 * default) keeps the single-stage ramp.
 */
export function readRampConfig() {
    return {
        vus: Math.ceil(positiveNumberEnv(ENV_VUS, DEFAULT_RAMP_VUS)),
        duration: __ENV[ENV_DURATION] || DEFAULT_RAMP_DURATION,
        hold: __ENV[ENV_HOLD] || '',
    };
}

/**
 * Builds the k6 options of a ramping-vus scenario: a linear stage from
 * INITIAL_RAMP_VUS to `ramp.vus` over `ramp.duration`, optionally followed
 * by a plateau stage that keeps `ramp.vus` for `ramp.hold`, combined with
 * the shared load thresholds.
 */
export function buildRampOptions(scenarioName, ramp) {
    // Size the per-second timeline buckets for the HTML report (DURATION + HOLD)
    // and create their metrics in the init context.
    initTimeline(ramp);
    const stages = [{ duration: ramp.duration, target: ramp.vus }];
    if (ramp.hold) {
        stages.push({ duration: ramp.hold, target: ramp.vus });
    }
    return {
        scenarios: {
            [scenarioName]: {
                executor: 'ramping-vus',
                startVUs: INITIAL_RAMP_VUS,
                stages,
            },
        },
        thresholds: buildLoadThresholds(),
        summaryTrendStats: SUMMARY_TREND_STATS,
    };
}

/**
 * Marks HTTP 200 as the only expected status for the current scenario, so
 * responses such as 404 or 409 count as failed requests. Used by the create
 * and list load scenarios, where every request has to succeed.
 */
export function expectOnlyStatus200() {
    http.setResponseCallback(http.expectedStatuses(200));
}

/**
 * Marks HTTP 200 and 404 as expected for the current scenario. Used by the
 * delete load scenario: concurrent VUs can resolve the same row and race to
 * delete it, so a 404 ("already deleted") is a valid outcome that must not
 * count as a failed request; every request still has its own check.
 */
export function expectStatuses200And404() {
    http.setResponseCallback(http.expectedStatuses(200, 404));
}

/**
 * Marks HTTP 200 and 409 as expected for the current scenario. Used by the
 * modify load scenario: every VU PATCHes each listed row with the `version`
 * it just read, so when concurrent VUs target the same row the first update
 * wins (200, version bumped) and later ones are rejected as stale (409,
 * optimistic-locking conflict). Both are valid outcomes that must not count
 * as failed requests; every request still has its own check.
 */
export function expectStatuses200And409() {
    http.setResponseCallback(http.expectedStatuses(200, 409));
}

/**
 * Marks HTTP 200, 404 and 409 as expected for the current scenario. Used by
 * the mixed load scenario: a modify or delete can hit a row another VU has
 * already deleted (404) and a modify can carry a version another VU already
 * bumped (409); every request still has its own check.
 */
export function expectStatuses200And404And409() {
    http.setResponseCallback(http.expectedStatuses(200, 404, 409));
}

/**
 * Returns the pass criteria shared by the load scenarios: every check passes,
 * fewer than 1% of requests fail, and p95/p99 latency stay under 100ms/200ms.
 */
export function buildLoadThresholds() {
    return {
        checks: ['rate==1'],
        http_req_failed: [`rate<${MAX_FAILED_REQUEST_RATE}`],
        http_req_duration: [
            `p(95)<${P95_DURATION_THRESHOLD_MS}`,
            `p(99)<${P99_DURATION_THRESHOLD_MS}`,
        ],
    };
}

/**
 * Records the global work rate observed since this VU's previous sample.
 * `exec.instance` exposes test-wide completed-iteration counters, so every VU
 * measures the overall rate rather than only its own share; staggered samples
 * from all VUs give a dense estimate whose maximum is the peak QPS during
 * the ramp. Scenarios call this once at the start of every iteration.
 *
 * `unitsPerIteration` converts completed iterations into the rate reported by
 * the `qps` metric: 1 for scenarios with a single target request per
 * iteration (create, list, delete), or the number of target requests sent per
 * iteration for batch scenarios (modify sends one PATCH per row of the page
 * it listed).
 */
export function sampleObservedQps(unitsPerIteration) {
    const multiplier = unitsPerIteration === undefined ? 1 : unitsPerIteration;
    const nowMs = exec.instance.currentTestRunDuration;
    if (qpsLastSampleTimeMs === 0) {
        // First iteration of this VU: only establish the window baseline.
        qpsLastSampleTimeMs = nowMs;
        qpsLastCompletedIterations = exec.instance.iterationsCompleted;
        return;
    }
    const elapsedMs = nowMs - qpsLastSampleTimeMs;
    if (elapsedMs < QPS_SAMPLE_INTERVAL_MS) {
        return;
    }
    const completedIterations = exec.instance.iterationsCompleted;
    const completedUnits = (completedIterations - qpsLastCompletedIterations) * multiplier;
    observedQps.add((completedUnits * 1000) / elapsedMs);
    qpsLastSampleTimeMs = nowMs;
    qpsLastCompletedIterations = completedIterations;
}

/** Picks a random entry from the given non-empty array. */
function randomItem(items) {
    return items[Math.floor(Math.random() * items.length)];
}

/** Builds a random bank account identifier. */
function randomAccount() {
    return `ACC-${Math.floor(100000 + Math.random() * 900000)}`;
}

/**
 * Builds a reference number that is unique across VUs, iterations, runs and
 * parallel load-test invocations, so concurrent creates never collide. Works
 * in setup() too, where k6 does not define __VU and __ITER; `typeof` guards
 * the missing globals.
 */
export function uniqueReferenceNo(prefix) {
    const random = Math.random().toString(36).slice(2, 8);
    const vu = typeof __VU === 'undefined' ? 0 : __VU;
    const iter = typeof __ITER === 'undefined' ? 0 : __ITER;
    return `LT-${prefix}-${Date.now().toString(36)}-${vu}-${iter}-${random}`;
}

/**
 * Builds the random transaction fields shared by create and modify payloads
 * (everything except `id` and `referenceNo`).
 */
function randomTransactionFields() {
    const amountCents = Math.floor(1 + Math.random() * MAX_AMOUNT_CENTS);
    return {
        sourceAccount: randomAccount(),
        targetAccount: randomAccount(),
        amount: (amountCents / 100).toFixed(2),
        type: randomItem(TRANSACTION_TYPES),
        status: randomItem(TRANSACTION_STATUSES),
    };
}

/**
 * Builds a valid create payload with the given reference number. `overrides`
 * adds or replaces fields.
 */
export function buildTransactionPayload(referenceNo, overrides) {
    return Object.assign({ referenceNo, ...randomTransactionFields() }, overrides);
}

/**
 * Builds a valid modify (PATCH) payload for the given id and the row version
 * the caller last read (optimistic lock). `referenceNo` is immutable and
 * therefore not part of the body; `overrides` adds or replaces fields.
 */
export function buildModifyPayload(id, version, overrides) {
    return Object.assign({ id, version, ...randomTransactionFields() }, overrides);
}

/** Builds k6 request params with a stable metric name and optional extra tags. */
function requestParams(name, extraTags) {
    return { headers: JSON_HEADERS, tags: Object.assign({ name }, extraTags) };
}

/** POST /transactions with the given payload. */
export function createTransaction(baseUrl, payload, extraTags) {
    const response = http.post(
        `${baseUrl}/transactions`,
        JSON.stringify(payload),
        requestParams('POST /transactions', extraTags),
    );
    recordTimelineRequest(TIMELINE_OP_CREATE, response.timings.duration);
    return response;
}

/**
 * Runs one create iteration for the create load scenarios: sends a create with
 * a fresh unique reference number, records the shared 200 check and returns
 * the HTTP response so callers can record per-operation timings.
 */
export function runCreateIteration(baseUrl, referencePrefix) {
    const payload = buildTransactionPayload(uniqueReferenceNo(referencePrefix));
    const response = createTransaction(baseUrl, payload);
    check(response, {
        [CREATE_OK_CHECK]: (res) => res.status === 200,
    });
    return response;
}

/** GET /transactions with the given pagination window. */
export function listTransactions(baseUrl, start, pageSize, extraTags) {
    const response = http.get(
        `${baseUrl}/transactions?start=${start}&pageSize=${pageSize}`,
        requestParams('GET /transactions', extraTags),
    );
    recordTimelineRequest(TIMELINE_OP_LIST, response.timings.duration);
    return response;
}

/** PATCH /transactions with the given payload (id, version and mutable fields). */
export function modifyTransaction(baseUrl, payload, extraTags) {
    const response = http.patch(
        `${baseUrl}/transactions`,
        JSON.stringify(payload),
        requestParams('PATCH /transactions', extraTags),
    );
    recordTimelineRequest(TIMELINE_OP_MODIFY, response.timings.duration);
    return response;
}

/** DELETE /transactions/{id}. */
export function deleteTransaction(baseUrl, id, extraTags) {
    const response = http.del(
        `${baseUrl}/transactions/${encodeURIComponent(id)}`,
        null,
        requestParams('DELETE /transactions/{id}', extraTags),
    );
    recordTimelineRequest(TIMELINE_OP_DELETE, response.timings.duration);
    return response;
}

/** Parses a response body as JSON, returning null when it is not valid JSON. */
function parseJsonBody(response) {
    try {
        return response.json();
    } catch {
        return null;
    }
}

/**
 * Records the shared list checks (HTTP 200 and a body with a `data` array plus
 * a numeric `total`) and returns the parsed `data` rows, or null when the
 * response has no usable row array. Used by the list, modify, delete and
 * mixed load scenarios.
 */
export function checkListResponse(response) {
    const body = response.status === 200 ? parseJsonBody(response) : null;
    const rows = body !== null && Array.isArray(body.data) ? body.data : null;
    check(response, {
        [LIST_OK_CHECK]: (res) => res.status === 200,
        [LIST_SHAPE_CHECK]: () => rows !== null && typeof body.total === 'number',
    });
    return rows;
}
