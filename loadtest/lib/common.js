import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Trend } from 'k6/metrics';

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
const DEFAULT_RAMP_VUS = 10;
const DEFAULT_RAMP_DURATION = '30s';

// Ramping-vus scenarios start from zero VUs and grow linearly to the target.
const INITIAL_RAMP_VUS = 0;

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
 * at the end of the ramp and the duration of the linear 0 -> VUS ramp.
 */
export function readRampConfig() {
    return {
        vus: Math.ceil(positiveNumberEnv(ENV_VUS, DEFAULT_RAMP_VUS)),
        duration: __ENV[ENV_DURATION] || DEFAULT_RAMP_DURATION,
    };
}

/**
 * Builds the k6 options of a ramping-vus scenario: a single linear stage from
 * INITIAL_RAMP_VUS to `ramp.vus` over `ramp.duration`, combined with the
 * shared load thresholds.
 */
export function buildRampOptions(scenarioName, ramp) {
    return {
        scenarios: {
            [scenarioName]: {
                executor: 'ramping-vus',
                startVUs: INITIAL_RAMP_VUS,
                stages: [{ duration: ramp.duration, target: ramp.vus }],
            },
        },
        thresholds: buildLoadThresholds(),
    };
}

/**
 * Marks HTTP 200 as the only expected status for the current scenario, so
 * responses such as 404 or 409 count as failed requests. Used by the create,
 * list and modify load scenarios, where every request has to succeed.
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
 * Builds a valid modify (PATCH) payload for the given id. `referenceNo` is
 * immutable and therefore not part of the body; `overrides` adds or replaces
 * fields.
 */
export function buildModifyPayload(id, overrides) {
    return Object.assign({ id, ...randomTransactionFields() }, overrides);
}

/** Builds k6 request params with a stable metric name and optional extra tags. */
function requestParams(name, extraTags) {
    return { headers: JSON_HEADERS, tags: Object.assign({ name }, extraTags) };
}

/** POST /transactions with the given payload. */
export function createTransaction(baseUrl, payload, extraTags) {
    return http.post(
        `${baseUrl}/transactions`,
        JSON.stringify(payload),
        requestParams('POST /transactions', extraTags),
    );
}

/**
 * Runs one create iteration for the create load scenarios: sends a create with
 * a fresh unique reference number and records the shared 200 check.
 */
export function runCreateIteration(baseUrl, referencePrefix) {
    const payload = buildTransactionPayload(uniqueReferenceNo(referencePrefix));
    const response = createTransaction(baseUrl, payload);
    check(response, {
        [CREATE_OK_CHECK]: (res) => res.status === 200,
    });
}

/** GET /transactions with the given pagination window. */
export function listTransactions(baseUrl, start, pageSize, extraTags) {
    return http.get(
        `${baseUrl}/transactions?start=${start}&pageSize=${pageSize}`,
        requestParams('GET /transactions', extraTags),
    );
}

/** PATCH /transactions with the given payload (id plus the mutable fields). */
export function modifyTransaction(baseUrl, payload, extraTags) {
    return http.patch(
        `${baseUrl}/transactions`,
        JSON.stringify(payload),
        requestParams('PATCH /transactions', extraTags),
    );
}

/** DELETE /transactions/{id}. */
export function deleteTransaction(baseUrl, id, extraTags) {
    return http.del(
        `${baseUrl}/transactions/${encodeURIComponent(id)}`,
        null,
        requestParams('DELETE /transactions/{id}', extraTags),
    );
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
