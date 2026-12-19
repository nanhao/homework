import { check } from 'k6';
import {
    buildModifyPayload,
    buildRampOptions,
    checkListResponse,
    expectStatuses200And409,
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
 * The scenario assumes the backend already contains at least one full page of
 * 100 transactions (no setup seeding). One iteration is a read-then-update
 * batch:
 *   1. GET /transactions?start=0&pageSize=100 lists the first 100 rows (the
 *      shared list checks require 200 with a data array and numeric total);
 *   2. PATCH /transactions updates every returned row with fresh random field
 *      values (referenceNo is immutable and not sent), sending the `version`
 *      of each row from the list response as the optimistic lock; every
 *      modify must return 200 (updated) or 409 (stale version).
 * The next iteration starts only after the whole page has been updated.
 *
 * All VUs list the same first page (start=0, pageSize=100), so concurrent VUs
 * update the same rows: the first PATCH on a row bumps its version and wins
 * (200), while racing PATCHes carrying the old version are rejected with 409.
 * That is intended: it exercises optimistic-locking contention on shared rows
 * instead of isolated per-VU rows, and the next iteration lists fresh
 * versions again.
 *
 * Knobs (override with `-e KEY=VALUE`, e.g. `node run.mjs modify-vu -e VUS=50`):
 *   VUS       VU count reached at the end of the linear ramp (default: 10)
 *   DURATION  duration of the linear 0 -> VUS ramp (default: 30s)
 *   HOLD      optional steady-state plateau: keep VUS for this duration after
 *             the ramp ends (default: none), e.g. `-e HOLD=30s`
 *
 * Every iteration sends one list request plus one PATCH per returned row, so
 * `iterations/s` counts batches while the shared `qps` Trend (see
 * sampleObservedQps in lib/common.js) counts update (PATCH) requests per
 * second: it scales the completed-iteration rate by the fixed 100-row page
 * size, and a full-page check makes sure that multiplier is valid. The total
 * request rate across list and modify is shown by `http_reqs/s`. Thresholds
 * are evaluated over the whole run. */

// Label of the per-request check recorded for every modify request.
const MODIFY_OK_CHECK = 'modify status is 200 or 409';

// The qps multiplier is only exact while the list returns a full page; this
// check fails the run if the table holds fewer than LIST_PAGE_SIZE rows.
const FULL_PAGE_CHECK = 'modify list returned full page';

// Page requested at the start of every iteration.
const LIST_START = 0;
const LIST_PAGE_SIZE = 100;

// Every full-page iteration sends exactly one PATCH per listed row, so the
// completed-iteration rate is scaled by the page size to report update QPS.
const UPDATES_PER_ITERATION = LIST_PAGE_SIZE;

// Only 200 is expected for valid list requests, while modify accepts 200
// (updated) and 409 (stale version); any other status counts as a failed
// request in http_req_failed.
expectStatuses200And409();

const RAMP = readRampConfig();
const BASE_URL = getBaseUrl();

export const options = buildRampOptions('modify_vu', RAMP);

/** Updates one row with fresh random values and records the 200/409 check. */
function modifyRow(row) {
    const payload = buildModifyPayload(row.id, row.version);
    const response = modifyTransaction(BASE_URL, payload);
    check(response, {
        [MODIFY_OK_CHECK]: (res) => res.status === 200 || res.status === 409,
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
