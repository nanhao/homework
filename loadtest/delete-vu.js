import { check } from 'k6';
import {
    buildRampOptions,
    checkListResponse,
    deleteTransaction,
    expectStatuses200And404,
    getBaseUrl,
    listTransactions,
    readRampConfig,
    sampleObservedQps,
} from './lib/common.js';

/**
 * Load test for DELETE /transactions/{id} (deleteTransaction) using a closed
 * (VU-based) workload model with continuously growing concurrency.
 *
 * The scenario assumes the backend already contains at least one full page of
 * 100 transactions (no setup seeding). One iteration is a list-then-delete
 * batch:
 *   1. GET /transactions?start=0&pageSize=100 lists the first 100 rows (the
 *      shared list checks require 200 with a data array and numeric total);
 *   2. DELETE /transactions/{id} removes every returned row.
 * The next iteration starts only after the whole page has been deleted.
 *
 * All VUs list the same first page (start=0, pageSize=100), so concurrent VUs
 * race to delete the same rows: the first delete returns 200, later ones 404.
 * Both mean "the row is gone" and are accepted here (and registered as
 * expected statuses so http_req_failed stays clean, while the list checks
 * still require 200).
 *
 * Deletes remove rows permanently, so the table shrinks with every wave of
 * batches; once fewer than 100 rows remain, the full-page check fails and the
 * run has to be repeated against a repopulated table (e.g. after a create run).
 *
 * Knobs (override with `-e KEY=VALUE`, e.g. `node run.mjs delete-vu -e VUS=50`):
 *   VUS       VU count reached at the end of the linear ramp (default: 10)
 *   DURATION  duration of the linear 0 -> VUS ramp (default: 30s)
 *   HOLD      optional steady-state plateau: keep VUS for this duration after
 *             the ramp ends (default: none), e.g. `-e HOLD=30s`
 *
 * Every iteration sends one list request plus one DELETE per returned row, so
 * `iterations/s` counts batches while the shared `qps` Trend (see
 * sampleObservedQps in lib/common.js) counts delete requests per second: it
 * scales the completed-iteration rate by the fixed 100-row page size, and a
 * full-page check makes sure that multiplier is valid. Thresholds are
 * evaluated over the whole run.
 */

// Labels of the checks recorded by this scenario.
const DELETE_OK_CHECK = 'delete status is 200 or 404';

// The qps multiplier is only exact while the list returns a full page; this
// check fails the run if the table holds fewer than LIST_PAGE_SIZE rows.
const FULL_PAGE_CHECK = 'delete list returned full page';

// Page requested at the start of every iteration.
const LIST_START = 0;
const LIST_PAGE_SIZE = 100;

// Every full-page iteration sends exactly one DELETE per listed row, so the
// completed-iteration rate is scaled by the page size to report delete QPS.
const DELETES_PER_ITERATION = LIST_PAGE_SIZE;

// Rows are listed before deleting, so both 200 (deleted now) and 404 (already
// deleted by a racing VU) are valid delete outcomes.
expectStatuses200And404();

const RAMP = readRampConfig();
const BASE_URL = getBaseUrl();

export const options = buildRampOptions('delete_vu', RAMP);

/** Deletes one row and records the 200/404 check. */
function deleteRow(row) {
    const response = deleteTransaction(BASE_URL, row.id);
    check(response, {
        [DELETE_OK_CHECK]: (res) => res.status === 200 || res.status === 404,
    });
}

export default function () {
    sampleObservedQps(DELETES_PER_ITERATION);
    const listResponse = listTransactions(BASE_URL, LIST_START, LIST_PAGE_SIZE);
    const rows = checkListResponse(listResponse);
    const isFullPage = rows !== null && rows.length === LIST_PAGE_SIZE;
    check(listResponse, {
        [FULL_PAGE_CHECK]: () => isFullPage,
    });
    // A failed list response has already been recorded by checkListResponse;
    // skip the deletes so the iteration ends without sending any DELETE.
    if (rows === null) {
        return;
    }
    for (let index = 0; index < rows.length; index += 1) {
        deleteRow(rows[index]);
    }
}
