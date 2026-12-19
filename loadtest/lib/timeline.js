import exec from 'k6/execution';
import { Counter, Trend } from 'k6/metrics';

/**
 * Per-second timeline sampling for the HTML load-test report.
 *
 * k6's --summary-export only contains aggregate statistics and never exports
 * tagged sub-metrics, so a dynamic `bucket` tag cannot carry a time series
 * out of the test run. Instead the timeline is encoded as one named metric
 * per one-second bucket of the scenario:
 *   - timeline_requests_<op>_b<bucket>  Counter of requests per operation
 *   - timeline_latency_b<bucket>        Trend (ms) of every request latency
 * k6 omits metrics that received no samples from the summary, so an idle
 * bucket simply does not appear in the export (the report renders it as 0).
 * The bucket count is sized from DURATION + HOLD in buildRampOptions() and
 * capped, keeping the number of generated metrics small; requests that
 * finish after the configured window (graceful stop) are not sampled so the
 * chart never ends with a fake partial-second drop.
 */

// Operation names used in the timeline metric names (the HTML report parses
// the metric names, see report-charts.mjs).
export const TIMELINE_OP_LIST = 'list';
export const TIMELINE_OP_CREATE = 'create';
export const TIMELINE_OP_MODIFY = 'modify';
export const TIMELINE_OP_DELETE = 'delete';

// Fixed order keeps metric creation deterministic across VUs.
const TIMELINE_OPS = [
    TIMELINE_OP_LIST,
    TIMELINE_OP_CREATE,
    TIMELINE_OP_MODIFY,
    TIMELINE_OP_DELETE,
];

// One bucket covers one second of the scenario (ramp + hold).
const BUCKET_MS = 1000;

// Hard cap on buckets (15 minutes at 1s) to bound the metric count.
const MAX_BUCKETS = 900;

// Duration unit multipliers for parsing k6 duration strings ("30s", "1m30s").
const DURATION_UNIT_MS = { ms: 1, s: 1000, m: 60000, h: 3600000 };
const DURATION_PART_PATTERN = /(\d+(?:\.\d+)?)(ms|s|m|h)/g;

// Per-VU metric handles, created once in initTimeline() in the init context.
let requestCounters = [];
let latencyTrends = [];
let bucketLimit = 0;
let initialized = false;

/** Parses a k6 duration string ("30s", "1m30s", "500ms") into milliseconds. */
function parseDurationMs(text) {
    if (typeof text !== 'string') {
        return 0;
    }
    let totalMs = 0;
    DURATION_PART_PATTERN.lastIndex = 0;
    let match = DURATION_PART_PATTERN.exec(text);
    while (match !== null) {
        totalMs += Number(match[1]) * DURATION_UNIT_MS[match[2]];
        match = DURATION_PART_PATTERN.exec(text);
    }
    return totalMs;
}

/**
 * Creates the timeline bucket metrics. Called once per VU from
 * buildRampOptions() (init context); the capacity is derived from the ramp
 * `duration` plus the optional `hold` stage.
 */
export function initTimeline(ramp) {
    if (initialized) {
        return;
    }
    initialized = true;
    const totalMs = parseDurationMs(ramp && ramp.duration) + parseDurationMs(ramp && ramp.hold);
    const seconds = Math.ceil(totalMs / BUCKET_MS);
    bucketLimit = Math.min(Math.max(seconds, 1), MAX_BUCKETS);
    for (let bucket = 0; bucket < bucketLimit; bucket += 1) {
        latencyTrends.push(new Trend(`timeline_latency_b${bucket}`, true));
        const counters = [];
        for (const op of TIMELINE_OPS) {
            counters.push(new Counter(`timeline_requests_${op}_b${bucket}`));
        }
        requestCounters.push(counters);
    }
}

/** Returns the scenario start time in epoch milliseconds, if available. */
function scenarioStartMs() {
    try {
        const scenario = exec.scenario;
        if (!scenario || scenario.startTime === undefined || scenario.startTime === null) {
            return undefined;
        }
        if (typeof scenario.startTime === 'number') {
            return scenario.startTime;
        }
        const parsed = new Date(scenario.startTime).getTime();
        return Number.isFinite(parsed) ? parsed : undefined;
    } catch (error) {
        // setup() and teardown() have no scenario context.
        return undefined;
    }
}

/**
 * Records one completed HTTP request in the timeline: increments the request
 * counter of its operation and adds the latency to the total latency trend,
 * both in the second bucket that contains the completion time. Requests sent
 * from setup() (no scenario context) or past the capped bucket range are
 * ignored.
 */
export function recordTimelineRequest(op, durationMs) {
    if (!initialized) {
        return;
    }
    const startMs = scenarioStartMs();
    if (startMs === undefined) {
        return;
    }
    const bucket = Math.floor((Date.now() - startMs) / BUCKET_MS);
    if (bucket < 0 || bucket >= bucketLimit) {
        return;
    }
    const opIndex = TIMELINE_OPS.indexOf(op);
    if (opIndex === -1) {
        return;
    }
    requestCounters[bucket][opIndex].add(1);
    if (typeof durationMs === 'number' && Number.isFinite(durationMs)) {
        latencyTrends[bucket].add(durationMs);
    }
}
