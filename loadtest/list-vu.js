import {
    buildRampOptions,
    checkListResponse,
    expectOnlyStatus200,
    getBaseUrl,
    integerEnv,
    listTransactions,
    randomInteger,
    readRampConfig,
    sampleObservedQps,
} from './lib/common.js';

/**
 * Single-endpoint load test for GET /transactions (listAllTransactions) using
 * a closed (VU-based) workload model with continuously growing concurrency.
 *
 * A ramping-vus scenario starts with 0 VUs and linearly increases the number
 * of VUs to VUS over DURATION. Every VU sends the next list request as soon
 * as the previous response arrives (no think time), so the offered load grows
 * with the VU count: throughput ~= VUS(t) / average response time. Every
 * request must return 200 with a `data` array and a numeric `total`.
 *
 * Knobs (override with `-e KEY=VALUE`, e.g. `node run.mjs list-vu -e VUS=50`):
 *   VUS        VU count reached at the end of the linear ramp (default: 10)
 *   DURATION   duration of the linear 0 -> VUS ramp (default: 30s)
 *   PAGE_SIZE  rows returned per response (default: 20, range: 1-100)
 *
 * The page offset (`start`) is not fixed: every iteration picks a fresh
 * random start in [0, 200], so requests spread over the first 201 scan
 * positions instead of repeatedly hitting the same page. The backend fills a
 * page by scanning the Redis hash from the beginning and skipping `start`
 * entries, so each request's cost grows with the sampled start offset.
 *
 * Thresholds are evaluated over the whole run, so a failing p95/p99 means the
 * ramp went past the sustainable concurrency. The shared `qps` Trend (see
 * sampleObservedQps in lib/common.js) reports the peak list iterations per
 * second reached during the ramp.
 */

// Only 200 is expected for valid list requests; any other status counts as a
// failed request in http_req_failed.
expectOnlyStatus200();

const ENV_PAGE_SIZE = 'PAGE_SIZE';
const DEFAULT_PAGE_SIZE = 20;
const MIN_PAGE_SIZE = 1;
// Matches ListTransactionDTO.MAX_PAGE_SIZE: request validation rejects larger
// page sizes with 400.
const MAX_PAGE_SIZE = 100;

// Every iteration samples its page offset uniformly from this inclusive range.
const START_MIN = 0;
const START_MAX = 200;

const RAMP = readRampConfig();
const PAGE_SIZE = integerEnv(ENV_PAGE_SIZE, DEFAULT_PAGE_SIZE, MIN_PAGE_SIZE, MAX_PAGE_SIZE);
const BASE_URL = getBaseUrl();

export const options = buildRampOptions('list_vu', RAMP);

export default function () {
    sampleObservedQps();
    const start = randomInteger(START_MIN, START_MAX);
    checkListResponse(listTransactions(BASE_URL, start, PAGE_SIZE));
}
