import { check } from 'k6';
import { Counter } from 'k6/metrics';
import {
    buildModifyPayload,
    buildRampOptions,
    checkListResponse,
    deleteTransaction,
    expectStatuses200And404,
    getBaseUrl,
    listTransactions,
    modifyTransaction,
    randomInteger,
    readRampConfig,
    runCreateIteration,
    sampleObservedQps,
} from './lib/common.js';

/**
 * Mixed-endpoint load test using a closed (VU-based) workload model with
 * continuously growing concurrency: 80% reads and 20% writes, where the
 * writes are split evenly between create, modify and delete:
 *   - 80%     GET /transactions (list)
 *   - 6.67%   POST /transactions (create)
 *   - 6.67%   PATCH /transactions (modify)
 *   - 6.67%   DELETE /transactions/{id} (delete)
 *
 * Every iteration picks one operation at random and sends one request, so
 * `qps` / `iterations/s` are mixed operations per second and the operation
 * shares equal the request shares. The custom counters `mixed_list_ops`,
 * `mixed_create_ops`, `mixed_modify_ops` and `mixed_delete_ops` in the k6
 * summary show how the sampled requests actually split.
 *
 * Modify and delete need existing row ids. Redis is assumed to already hold
 * data: setup() lists one 100-row page once and hands the ids to the VUs as
 * the initial per-VU id cache. Every successful list operation refreshes that
 * VU's cache with the ids of the page it just read, and modify/delete pick a
 * random cached id (when the cache is empty, one extra single-row list fetches
 * a fresh id). Concurrent VUs can delete a row another VU still has cached,
 * so modify and delete accept both 200 and 404 (404 means the row is already
 * gone, registered as expected); list and create still require 200. Creates
 * and deletes balance out over a run, so the table size stays stable.
 *
 * Knobs (override with `-e KEY=VALUE`, e.g. `node run.mjs mixed-vu -e VUS=100`):
 *   VUS       VU count reached at the end of the linear ramp (default: 10)
 *   DURATION  duration of the linear 0 -> VUS ramp (default: 30s)
 *
 * Thresholds are evaluated over the whole run.
 */

// Traffic mix: 80% reads, 20% writes evenly split into three write kinds.
const READ_RATIO = 0.8;
const WRITE_RATIO = 0.2;
const WRITE_OPERATIONS = 3;
const WRITE_SHARE = WRITE_RATIO / WRITE_OPERATIONS;

// Operation names returned by pickOperation().
const OP_LIST = 'list';
const OP_CREATE = 'create';
const OP_MODIFY = 'modify';
const OP_DELETE = 'delete';

const CREATE_REFERENCE_PREFIX = 'mixed-vu';

// Read operations list a random page window, matching list-vu.js.
const LIST_START_MIN = 0;
const LIST_START_MAX = 200;
const READ_PAGE_SIZE = 20;

// setup() lists one page of existing rows to prime the per-VU id cache.
const SETUP_START = 0;
const SETUP_PAGE_SIZE = 100;
const SINGLE_ROW_PAGE_SIZE = 1;

// Check labels for operations not covered by the shared helpers.
const MODIFY_OK_CHECK = 'modify status is 200 or 404';
const DELETE_OK_CHECK = 'delete status is 200 or 404';
const TARGET_ROW_CHECK = 'mixed write target available';

// Per-operation counters shown in the k6 summary (count and rate).
const listOperations = new Counter('mixed_list_ops');
const createOperations = new Counter('mixed_create_ops');
const modifyOperations = new Counter('mixed_modify_ops');
const deleteOperations = new Counter('mixed_delete_ops');

// Modify and delete may hit a row deleted by a concurrent VU (404), so both
// 200 and 404 are expected responses; list and create checks still require 200.
expectStatuses200And404();

const RAMP = readRampConfig();
const BASE_URL = getBaseUrl();

export const options = buildRampOptions('mixed_vu', RAMP);

// Per-VU state: every VU gets its own copy of init-level variables. The cache
// holds row ids learned from setup() and the latest successful list page.
let cachedIds = [];
let cacheInitialized = false;

/**
 * Lists one page of existing rows before the ramp so every VU starts with a
 * non-empty id cache for modify/delete. Redis is assumed to hold data; the
 * run aborts when no row can be read.
 */
export function setup() {
    const listResponse = listTransactions(BASE_URL, SETUP_START, SETUP_PAGE_SIZE);
    const rows = checkListResponse(listResponse);
    if (rows === null || rows.length === 0) {
        throw new Error(`Setup list returned no rows (status ${listResponse.status}); populate Redis first`);
    }
    return { ids: rows.map((row) => row.id) };
}

export default function (data) {
    if (!cacheInitialized) {
        cachedIds = data.ids.slice();
        cacheInitialized = true;
    }
    sampleObservedQps();
    const operation = pickOperation();
    if (operation === OP_LIST) {
        listOperations.add(1);
        runListOperation();
    } else if (operation === OP_CREATE) {
        createOperations.add(1);
        runCreateIteration(BASE_URL, CREATE_REFERENCE_PREFIX);
    } else if (operation === OP_MODIFY) {
        modifyOperations.add(1);
        runModifyOperation();
    } else {
        deleteOperations.add(1);
        runDeleteOperation();
    }
}

/** Picks the operation of one iteration according to the 80/20 mix. */
function pickOperation() {
    const roll = Math.random();
    if (roll < READ_RATIO) {
        return OP_LIST;
    }
    if (roll < READ_RATIO + WRITE_SHARE) {
        return OP_CREATE;
    }
    if (roll < READ_RATIO + 2 * WRITE_SHARE) {
        return OP_MODIFY;
    }
    return OP_DELETE;
}

/** 80% read path: list a random page and refresh the VU's id cache. */
function runListOperation() {
    const start = randomInteger(LIST_START_MIN, LIST_START_MAX);
    const listResponse = listTransactions(BASE_URL, start, READ_PAGE_SIZE);
    const rows = checkListResponse(listResponse);
    if (rows !== null && rows.length > 0) {
        cachedIds = rows.map((row) => row.id);
    }
}

/**
 * Picks a random cached row id for modify/delete. When the cache is empty
 * (all cached rows were deleted), fetches one row with an extra list request
 * and records a check so an exhausted dataset fails loudly instead of
 * silently skipping the write.
 */
function pickTargetId() {
    if (cachedIds.length === 0) {
        const start = randomInteger(LIST_START_MIN, LIST_START_MAX);
        const listResponse = listTransactions(BASE_URL, start, SINGLE_ROW_PAGE_SIZE);
        const rows = checkListResponse(listResponse);
        const hasRow = rows !== null && rows.length > 0;
        check(listResponse, {
            [TARGET_ROW_CHECK]: () => hasRow,
        });
        if (!hasRow) {
            return null;
        }
        cachedIds = rows.map((row) => row.id);
    }
    return cachedIds[randomInteger(0, cachedIds.length - 1)];
}

/** Drops an id locally once the row is known to be gone. */
function forgetRowId(id) {
    cachedIds = cachedIds.filter((cachedId) => cachedId !== id);
}

/** 6.67% write path: modify one random cached row. */
function runModifyOperation() {
    const id = pickTargetId();
    if (id === null) {
        return;
    }
    const payload = buildModifyPayload(id);
    const response = modifyTransaction(BASE_URL, payload);
    check(response, {
        [MODIFY_OK_CHECK]: (res) => res.status === 200 || res.status === 404,
    });
    if (response.status === 404) {
        forgetRowId(id);
    }
}

/** 6.67% write path: delete one random cached row. */
function runDeleteOperation() {
    const id = pickTargetId();
    if (id === null) {
        return;
    }
    const response = deleteTransaction(BASE_URL, id);
    check(response, {
        [DELETE_OK_CHECK]: (res) => res.status === 200 || res.status === 404,
    });
    if (response.status === 200 || response.status === 404) {
        forgetRowId(id);
    }
}
