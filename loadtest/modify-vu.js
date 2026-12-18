import { check } from 'k6';
import {
    buildModifyPayload,
    buildRampOptions,
    checkListResponse,
    expectOnlyStatus200,
    getBaseUrl,
    listTransactions,
    modifyTransaction,
    readRampConfig,
    sampleObservedQps,
} from './lib/common.js';

/**
 * Load test for PATCH /transactions (modifyTransaction) using a closed
 * (VU-based) workload model with continuously growing concurrency.
 *
 * The scenario assumes Redis already contains at least one full page of 100
 * transactions (no setup seeding). One iteration is a read-then-update batch:
 *   1. GET /transactions?start=0&pageSize=100 lists the first 100 rows (the
 *      shared list checks require 200 with a data array and numeric total);
 *   2. PATCH /transactions updates every returned row with fresh random field
 *      values (referenceNo is immutable and not sent); every modify must
 *      return 200.
 * The next iteration starts only after the whole page has been updated.
 *
 * All VUs list the same first page (start=0, pageSize=100), so concurrent VUs
 * update the same rows and overwrite each other's changes (the backend does a
 * plain read-then-write with version + 1). That is intended: it exercises
 * concurrent PATCH traffic on shared rows instead of isolated per-VU rows.
 *
 * Knobs (override with `-e KEY=VALUE`, e.g. `node run.mjs modify-vu -e VUS=50`):
 *   VUS       VU count reached at the end of the linear ramp (default: 10)
 *   DURATION  duration of the linear 0 -> VUS ramp (default: 30s)
 *
 * Every iteration sends one list request plus one PATCH per returned row, so
 * `iterations/s` counts batches while the shared `qps` Trend (see
 * sampleObservedQps in lib/common.js) counts update (PATCH) requests per
 * second: it scales the completed-iteration rate by the fixed 100-row page
 * size, and a full-page check makes sure that multiplier is valid. The total
 * request rate across list and modify is shown by `http_reqs/s`. Thresholds
 * are evaluated over the whole run. */

// Label of the per-request check recorded for every modify request.
const MODIFY_OK_CHECK = 'modify status is 200';

// The qps multiplier is only exact while the list returns a full page; this
// check fails the run if Redis holds fewer than LIST_PAGE_SIZE rows.
const FULL_PAGE_CHECK = 'modify list returned full page';

// Page requested at the start of every iteration.
const LIST_START = 0;
const LIST_PAGE_SIZE = 100;

// Every full-page iteration sends exactly one PATCH per listed row, so the
// completed-iteration rate is scaled by the page size to report update QPS.
const UPDATES_PER_ITERATION = LIST_PAGE_SIZE;

// Only 200 is expected for valid list/modify requests; any other status
// counts as a failed request in http_req_failed.
expectOnlyStatus200();

const RAMP = readRampConfig();
const BASE_URL = getBaseUrl();

export const options = buildRampOptions('modify_vu', RAMP);

/** Updates one row with fresh random values and records the 200 check. */
function modifyRow(row) {
    const payload = buildModifyPayload(row.id);
    const response = modifyTransaction(BASE_URL, payload);
    check(response, {
        [MODIFY_OK_CHECK]: (res) => res.status === 200,
    });
}

export default function () {
    sampleObservedQps(UPDATES_PER_ITERATION);
    const listResponse = listTransactions(BASE_URL, LIST_START, LIST_PAGE_SIZE);
    const rows = checkListResponse(listResponse);
    const isFullPage = rows !== null && rows.length === LIST_PAGE_SIZE;
    check(listResponse, {
        [FULL_PAGE_CHECK]: () => isFullPage,
    });
    // A failed list response has already been recorded by checkListResponse;
    // skip the updates so the iteration ends without sending any modify.
    if (rows === null) {
        return;
    }
    for (let index = 0; index < rows.length; index += 1) {
        modifyRow(rows[index]);
    }
}
