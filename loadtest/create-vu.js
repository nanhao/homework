import {
    buildRampOptions,
    expectOnlyStatus200,
    getBaseUrl,
    readRampConfig,
    runCreateIteration,
    sampleObservedQps,
} from './lib/common.js';

/**
 * Single-endpoint load test for POST /transactions (createTransaction) using
 * a closed (VU-based) workload model with continuously growing concurrency.
 *
 * A ramping-vus scenario starts with 0 VUs and linearly increases the number
 * of VUs to VUS over DURATION. Every VU sends the next create as soon as the
 * previous response arrives (no think time), so the offered load grows with
 * the VU count: throughput ~= VUS(t) / average response time. When the API
 * saturates, throughput plateaus while latency keeps climbing and the
 * whole-run latency thresholds eventually fail. Each iteration uses a unique
 * referenceNo, so every request must succeed with 200.
 *
 * Knobs (override with `-e KEY=VALUE`, e.g. `node run.mjs create-vu -e VUS=50`):
 *   VUS       VU count reached at the end of the linear ramp (default: 10)
 *   DURATION  duration of the linear 0 -> VUS ramp (default: 30s)
 *   HOLD      optional steady-state plateau: keep VUS for this duration after
 *             the ramp ends (default: none), e.g. `-e HOLD=30s`
 *
 * Thresholds are evaluated over the whole run, so a failing p95/p99 means the
 * ramp went past the sustainable concurrency; the VU count in the progress
 * line shows roughly where latency started to break down. The closed model
 * has no dropped_iterations metric because iterations are never scheduled
 * ahead of time.
 *
 * Because the ramp does not hold a steady rate, the built-in `iterations/s`
 * in the k6 summary is only the average over the whole run, not the peak.
 * The scenario therefore records the shared custom `qps` Trend (see
 * sampleObservedQps in lib/common.js), whose `max` in the summary is the peak
 * QPS reached during the ramp.
 */

// Only 200 is expected for valid, unique creates; any other status counts as a
// failed request in http_req_failed.
expectOnlyStatus200();

const RAMP = readRampConfig();
const BASE_URL = getBaseUrl();
const REFERENCE_PREFIX = 'create-vu';

export const options = buildRampOptions('create_vu', RAMP);

export default function () {
    sampleObservedQps();
    runCreateIteration(BASE_URL, REFERENCE_PREFIX);
}
