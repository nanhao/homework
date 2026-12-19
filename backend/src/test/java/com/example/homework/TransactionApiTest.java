package com.example.homework;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.example.homework.mappers.TransactionDbMapper;
import com.example.homework.models.dto.request.ListTransactionDTO;
import com.example.homework.models.entity.Transaction;
import com.example.homework.models.enums.TransactionStatus;
import com.example.homework.models.enums.TransactionType;
import com.jayway.jsonpath.JsonPath;

/**
 * API tests for all four transaction endpoints.
 *
 * <p>The full Spring MVC stack (controller, service, mapper, exception handler,
 * CORS configuration and JSON serialization) is exercised through
 * {@link MockMvc} against the real in-memory H2 database started by the
 * application context. No mocks and no external service are required.</p>
 */
@SpringBootTest
class TransactionApiTest {

    private static final String TRANSACTIONS_URL = "/transactions";
    private static final String REFERENCE_NO = "REF-20261218-0001";
    private static final String MODIFIED_REFERENCE_NO = "REF-20261218-0002";
    private static final String SOURCE_ACCOUNT = "ACC-001";
    private static final String TARGET_ACCOUNT = "ACC-002";
    private static final String MODIFIED_SOURCE_ACCOUNT = "ACC-010";
    private static final String MODIFIED_TARGET_ACCOUNT = "ACC-020";
    private static final BigDecimal AMOUNT = new BigDecimal("250.75");
    private static final BigDecimal MODIFIED_AMOUNT = new BigDecimal("99.99");
    private static final Instant FIXED_TIME = Instant.parse("2026-01-01T00:00:00Z");
    private static final String DISALLOWED_ORIGIN = "http://evil.example.com";
    private static final int CONCURRENT_REQUESTS = 2;
    private static final long CONCURRENT_TIMEOUT_SECONDS = 10L;

    @Value("${FRONTEND_PORT:3000}")
    private int frontendPort;

    private String allowedOrigin;

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private TransactionDbMapper transactionDbMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private MockMvc mockMvc;

    /**
     * Empties the transactions table and builds a MockMvc instance backed by
     * the full web application context.
     */
    @BeforeEach
    void setUp() {
        this.jdbcTemplate.update("DELETE FROM transactions");
        this.allowedOrigin = "http://localhost:" + this.frontendPort;
        this.mockMvc = MockMvcBuilders.webAppContextSetup(this.webApplicationContext).build();
    }

    /**
     * Clears all data written by the test.
     */
    @AfterEach
    void tearDown() {
        this.jdbcTemplate.update("DELETE FROM transactions");
    }

    /**
     * POST /transactions persists the transaction, assigns an id, initial
     * version and timestamps.
     */
    @Test
    void createTransaction_shouldPersistNewTransaction() throws Exception {
        ApiResponse response = createTransaction(buildCreateJson());

        assertThat(response.status()).isEqualTo(HttpStatus.OK.value());
        Transaction saved = findStoredByReferenceNo(REFERENCE_NO);
        assertThat(saved).isNotNull();
        assertThat(saved.getId()).isNotNull();
        assertThat(saved.getReferenceNo()).isEqualTo(REFERENCE_NO);
        assertThat(saved.getSourceAccount()).isEqualTo(SOURCE_ACCOUNT);
        assertThat(saved.getTargetAccount()).isEqualTo(TARGET_ACCOUNT);
        assertThat(saved.getAmount()).isEqualByComparingTo(AMOUNT);
        assertThat(saved.getType()).isEqualTo(TransactionType.TRANSFER);
        assertThat(saved.getStatus()).isEqualTo(TransactionStatus.PENDING);
        assertThat(saved.getVersion()).isEqualTo(0L);
        assertThat(saved.getCreatedAt()).isNotNull();
        assertThat(saved.getUpdatedAt()).isEqualTo(saved.getCreatedAt());
    }

    /**
     * POST /transactions with an existing reference number returns 409 Conflict
     * with an error body and only the original transaction remains stored.
     */
    @Test
    void createTransaction_withDuplicateReferenceNo_shouldRejectDuplicate() throws Exception {
        assertThat(createTransaction(buildCreateJson()).status()).isEqualTo(HttpStatus.OK.value());

        ApiResponse duplicate = createTransaction(buildCreateJson());

        assertThat(duplicate.status()).isEqualTo(HttpStatus.CONFLICT.value());
        assertErrorBody(duplicate.body(), HttpStatus.CONFLICT);
        assertThat(readString(duplicate.body(), "$.message")).contains("already exists");
        assertThat(transactionCount()).isEqualTo(1L);
    }

    /**
     * POST /transactions with the same reference number arriving concurrently
     * accepts exactly one request and rejects the other as a duplicate, leaving
     * a single stored transaction. The unique constraint on reference_no
     * serializes the two inserts inside H2.
     */
    @Test
    void createTransaction_withConcurrentDuplicateReferenceNo_shouldAcceptOnlyOne() throws Exception {
        String jsonBody = buildCreateJson();
        ExecutorService executor = Executors.newFixedThreadPool(CONCURRENT_REQUESTS);
        try {
            List<Integer> statuses = runConcurrently(executor, () -> createTransaction(jsonBody));

            assertThat(statuses).containsExactlyInAnyOrder(
                    HttpStatus.OK.value(), HttpStatus.CONFLICT.value());
            assertThat(transactionCount()).isEqualTo(1L);
            assertThat(findStoredByReferenceNo(REFERENCE_NO)).isNotNull();
        } finally {
            executor.shutdownNow();
        }
    }

    /**
     * POST /transactions with an unreadable JSON body (unknown enum value)
     * returns 400 Bad Request with an error body and stores nothing.
     */
    @Test
    void createTransaction_withMalformedBody_shouldReturnBadRequest() throws Exception {
        ApiResponse response = createTransaction(
                "{\"referenceNo\":\"" + REFERENCE_NO + "\",\"type\":\"UNKNOWN_TYPE\"}");

        assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
        assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
        assertThat(readString(response.body(), "$.message")).isEqualTo("Malformed request body");
        assertThat(transactionCount()).isZero();
    }

    /**
     * POST /transactions with missing required fields returns 400 Bad Request
     * naming every violated field and stores nothing.
     */
    @Test
    void createTransaction_withMissingRequiredFields_shouldReturnBadRequest() throws Exception {
        ApiResponse response = createTransaction("{}");

        assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
        assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
        assertThat(readString(response.body(), "$.message")).contains(
                "referenceNo: must not be blank",
                "sourceAccount: must not be blank",
                "amount: must not be null",
                "type: must not be null",
                "status: must not be null");
        assertThat(transactionCount()).isZero();
    }

    /**
     * POST /transactions with a blank or oversized reference number returns
     * 400 Bad Request without storing anything, while a 128-character
     * reference number is accepted.
     */
    @Test
    void createTransaction_withInvalidReferenceNo_shouldReturnBadRequest() throws Exception {
        for (String referenceNo : List.of("   ", "R".repeat(129))) {
            ApiResponse response = createTransaction(buildCreateJsonWithReferenceNo(referenceNo));

            assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
            assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
            assertThat(readString(response.body(), "$.message")).contains("referenceNo");
        }
        assertThat(transactionCount()).isZero();

        String maxLengthReferenceNo = "R".repeat(128);
        ApiResponse accepted = createTransaction(buildCreateJsonWithReferenceNo(maxLengthReferenceNo));

        assertThat(accepted.status()).isEqualTo(HttpStatus.OK.value());
        assertThat(findStoredByReferenceNo(maxLengthReferenceNo)).isNotNull();
    }

    /**
     * POST /transactions with a non-positive amount or more than two decimal
     * places returns 400 Bad Request and stores nothing.
     */
    @Test
    void createTransaction_withInvalidAmount_shouldReturnBadRequest() throws Exception {
        for (String amount : List.of("0", "-10", "12.345")) {
            ApiResponse response = createTransaction(buildCreateJson(
                    amount, "\"" + TransactionType.TRANSFER.name() + "\"", "\"" + TARGET_ACCOUNT + "\""));

            assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
            assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
            assertThat(readString(response.body(), "$.message")).contains("amount");
        }
        assertThat(transactionCount()).isZero();
    }

    /**
     * POST /transactions without a target account is rejected for TRANSFER and
     * PAYMENT transactions but accepted for DEPOSIT.
     */
    @Test
    void createTransaction_withoutTargetAccount_shouldFollowTypeRule() throws Exception {
        for (TransactionType type : List.of(TransactionType.TRANSFER, TransactionType.PAYMENT)) {
            ApiResponse response = createTransaction(buildCreateJson(
                    AMOUNT.toPlainString(), "\"" + type.name() + "\"", "null"));

            assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
            assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
            assertThat(readString(response.body(), "$.message"))
                    .contains("targetAccount must not be blank for TRANSFER and PAYMENT transactions");
        }
        assertThat(transactionCount()).isZero();

        ApiResponse deposit = createTransaction(buildCreateJson(
                AMOUNT.toPlainString(), "\"" + TransactionType.DEPOSIT.name() + "\"", "null"));

        assertThat(deposit.status()).isEqualTo(HttpStatus.OK.value());
        Transaction saved = findStoredByReferenceNo(REFERENCE_NO);
        assertThat(saved).isNotNull();
        assertThat(saved.getTargetAccount()).isNull();
    }

    /**
     * GET /transactions returns the requested page newest first and the total
     * count, with all fields serialized from the stored entity.
     */
    @Test
    void listAllTransactions_shouldReturnTransactionsWithPagination() throws Exception {
        seedTransaction(101L, "REF-SEED-101");
        seedTransaction(102L, "REF-SEED-102");
        seedTransaction(103L, "REF-SEED-103");

        String responseBody = getTransactions(0, 10);

        assertThat(readTotal(responseBody)).isEqualTo(3L);
        List<Map<String, Object>> data = readData(responseBody);
        assertThat(data).hasSize(3);
        assertThat(data)
                .extracting(row -> row.get("id"))
                .containsExactly("103", "102", "101");

        Map<String, Object> firstRow = findRowById(responseBody, 101L);
        assertThat(firstRow.get("referenceNo")).isEqualTo("REF-SEED-101");
        assertThat(firstRow.get("sourceAccount")).isEqualTo(SOURCE_ACCOUNT);
        assertThat(firstRow.get("targetAccount")).isEqualTo(TARGET_ACCOUNT);
        assertThat(((Number) firstRow.get("amount")).doubleValue()).isEqualTo(AMOUNT.doubleValue());
        assertThat(firstRow.get("type")).isEqualTo(TransactionType.TRANSFER.name());
        assertThat(firstRow.get("status")).isEqualTo(TransactionStatus.COMPLETED.name());
        assertThat(firstRow.get("createdAt")).isEqualTo(FIXED_TIME.toString());
        assertThat(firstRow.get("updatedAt")).isEqualTo(FIXED_TIME.toString());
        assertThat(((Number) firstRow.get("version")).longValue()).isEqualTo(0L);

        String pageBody = getTransactions(1, 1);
        assertThat(readTotal(pageBody)).isEqualTo(3L);
        List<Map<String, Object>> pageData = readData(pageBody);
        assertThat(pageData).hasSize(1);
        assertThat(pageData.get(0).get("id")).isEqualTo("102");
    }

    /**
     * GET /transactions without pagination parameters defaults to zero page
     * size while still reporting the total count.
     */
    @Test
    void listAllTransactions_withoutPaginationParameters_shouldReturnEmptyPageWithTotal() throws Exception {
        seedTransaction(201L, "REF-SEED-201");
        seedTransaction(202L, "REF-SEED-202");

        String responseBody = getAllTransactions();

        assertThat(readTotal(responseBody)).isEqualTo(2L);
        assertThat(readData(responseBody)).isEmpty();
    }

    /**
     * GET /transactions with a negative start clamps the offset to zero.
     */
    @Test
    void listAllTransactions_withNegativeStart_shouldClampToZero() throws Exception {
        seedTransaction(251L, "REF-SEED-251");
        seedTransaction(252L, "REF-SEED-252");

        String responseBody = getTransactions(-5, 1);

        assertThat(readTotal(responseBody)).isEqualTo(2L);
        List<Map<String, Object>> data = readData(responseBody);
        assertThat(data).hasSize(1);
        assertThat(data.get(0).get("id")).isEqualTo("252");
    }

    /**
     * GET /transactions rejects a negative or oversized pageSize with 400 Bad
     * Request while accepting the maximum page size.
     */
    @Test
    void listAllTransactions_withInvalidPageSize_shouldReturnBadRequest() throws Exception {
        seedTransaction(261L, "REF-SEED-261");

        for (int pageSize : List.of(-1, ListTransactionDTO.MAX_PAGE_SIZE + 1)) {
            ApiResponse response = perform(get(TRANSACTIONS_URL)
                    .param("start", "0")
                    .param("pageSize", String.valueOf(pageSize)));

            assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
            assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
            assertThat(readString(response.body(), "$.message")).contains("pageSize");
        }

        String responseBody = getTransactions(0, ListTransactionDTO.MAX_PAGE_SIZE);
        assertThat(readTotal(responseBody)).isEqualTo(1L);
        assertThat(readData(responseBody)).hasSize(1);
    }

    /**
     * GET /transactions serializes the generated Snowflake id as a JSON string
     * so clients do not lose precision on 64-bit values.
     */
    @Test
    void listAllTransactions_shouldSerializeCreatedIdAsString() throws Exception {
        assertThat(createTransaction(buildCreateJson()).status()).isEqualTo(HttpStatus.OK.value());
        Transaction saved = findStoredByReferenceNo(REFERENCE_NO);

        String responseBody = getTransactions(0, 10);
        Map<String, Object> row = findRowById(responseBody, saved.getId());

        assertThat(row.get("id")).isInstanceOf(String.class);
        assertThat(row.get("id")).isEqualTo(String.valueOf(saved.getId()));
    }

    /**
     * PATCH /transactions updates all modifiable fields, increments the version,
     * preserves the original creation timestamp and keeps the stored referenceNo
     * unchanged even when the request carries a different one.
     */
    @Test
    void modifyTransaction_shouldUpdateFieldsAndIncrementVersion() throws Exception {
        seedTransaction(301L, "REF-SEED-301");

        ApiResponse response = modifyTransaction(buildModifyJson(301L));

        assertThat(response.status()).isEqualTo(HttpStatus.OK.value());
        String responseBody = getTransactions(0, 10);
        Map<String, Object> row = findRowById(responseBody, 301L);
        assertThat(row.get("referenceNo")).isEqualTo("REF-SEED-301");
        assertThat(row.get("sourceAccount")).isEqualTo(MODIFIED_SOURCE_ACCOUNT);
        assertThat(row.get("targetAccount")).isEqualTo(MODIFIED_TARGET_ACCOUNT);
        assertThat(((Number) row.get("amount")).doubleValue()).isEqualTo(MODIFIED_AMOUNT.doubleValue());
        assertThat(row.get("type")).isEqualTo(TransactionType.PAYMENT.name());
        assertThat(row.get("status")).isEqualTo(TransactionStatus.REVERSED.name());
        assertThat(((Number) row.get("version")).longValue()).isEqualTo(1L);
        assertThat(row.get("createdAt")).isEqualTo(FIXED_TIME.toString());
        assertThat(Instant.parse(row.get("updatedAt").toString())).isAfter(FIXED_TIME);
    }

    /**
     * PATCH /transactions accepts the id as a JSON string, matching the format
     * returned by the list endpoint.
     */
    @Test
    void modifyTransaction_withStringId_shouldSucceed() throws Exception {
        seedTransaction(351L, "REF-SEED-351");

        ApiResponse response = modifyTransaction(buildModifyJsonWithQuotedId(351L));

        assertThat(response.status()).isEqualTo(HttpStatus.OK.value());
        Map<String, Object> row = findRowById(getTransactions(0, 10), 351L);
        assertThat(row.get("referenceNo")).isEqualTo("REF-SEED-351");
        assertThat(((Number) row.get("amount")).doubleValue()).isEqualTo(MODIFIED_AMOUNT.doubleValue());
    }

    /**
     * PATCH /transactions for a missing transaction returns 404 Not Found with
     * an error body without creating data.
     */
    @Test
    void modifyTransaction_whenTransactionMissing_shouldFailWithoutCreatingData() throws Exception {
        ApiResponse response = modifyTransaction(buildModifyJson(999L));

        assertThat(response.status()).isEqualTo(HttpStatus.NOT_FOUND.value());
        assertErrorBody(response.body(), HttpStatus.NOT_FOUND);
        assertThat(transactionExists(999L)).isFalse();
    }

    /**
     * PATCH /transactions with a stale version returns 409 Conflict with an
     * error body and leaves the stored transaction unchanged.
     */
    @Test
    void modifyTransaction_withStaleVersion_shouldReturnConflict() throws Exception {
        seedTransaction(381L, "REF-SEED-381");

        ApiResponse response = modifyTransaction(buildModifyJson(381L, 7L));

        assertThat(response.status()).isEqualTo(HttpStatus.CONFLICT.value());
        assertErrorBody(response.body(), HttpStatus.CONFLICT);
        assertThat(readString(response.body(), "$.message")).contains("modified by another request");
        Transaction stored = this.transactionDbMapper.selectById(381L);
        assertThat(stored.getSourceAccount()).isEqualTo(SOURCE_ACCOUNT);
        assertThat(stored.getAmount()).isEqualByComparingTo(AMOUNT);
        assertThat(stored.getVersion()).isEqualTo(0L);
        assertThat(stored.getUpdatedAt()).isEqualTo(FIXED_TIME);
    }

    /**
     * PATCH /transactions succeeds with the current version, then a second
     * request carrying the previous version is rejected as a conflict, so
     * versions must advance with each successful update.
     */
    @Test
    void modifyTransaction_withSequentialVersions_shouldAdvanceVersion() throws Exception {
        seedTransaction(391L, "REF-SEED-391");

        assertThat(modifyTransaction(buildModifyJson(391L, 0L)).status()).isEqualTo(HttpStatus.OK.value());
        assertThat(modifyTransaction(buildModifyJson(391L, 1L)).status()).isEqualTo(HttpStatus.OK.value());
        assertThat(this.transactionDbMapper.selectById(391L).getVersion()).isEqualTo(2L);

        ApiResponse stale = modifyTransaction(buildModifyJson(391L, 1L));
        assertThat(stale.status()).isEqualTo(HttpStatus.CONFLICT.value());
    }

    /**
     * PATCH /transactions without a version returns 400 Bad Request and leaves
     * the stored transaction unchanged.
     */
    @Test
    void modifyTransaction_withoutVersion_shouldReturnBadRequest() throws Exception {
        seedTransaction(363L, "REF-SEED-363");
        String jsonBody = "{"
                + "\"id\":363,"
                + "\"sourceAccount\":\"" + MODIFIED_SOURCE_ACCOUNT + "\","
                + "\"targetAccount\":\"" + MODIFIED_TARGET_ACCOUNT + "\","
                + "\"amount\":" + MODIFIED_AMOUNT.toPlainString() + ","
                + "\"type\":\"" + TransactionType.PAYMENT.name() + "\","
                + "\"status\":\"" + TransactionStatus.REVERSED.name() + "\""
                + "}";

        ApiResponse response = modifyTransaction(jsonBody);

        assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
        assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
        assertThat(readString(response.body(), "$.message")).contains("version: must not be null");
        Transaction stored = this.transactionDbMapper.selectById(363L);
        assertThat(stored.getVersion()).isEqualTo(0L);
        assertThat(stored.getSourceAccount()).isEqualTo(SOURCE_ACCOUNT);
    }

    /**
     * PATCH /transactions with the same version arriving concurrently accepts
     * exactly one request and rejects the other as a version conflict.
     */
    @Test
    void modifyTransaction_withConcurrentSameVersion_shouldAcceptOnlyOne() throws Exception {
        seedTransaction(395L, "REF-SEED-395");
        String jsonBody = buildModifyJson(395L, 0L);
        ExecutorService executor = Executors.newFixedThreadPool(CONCURRENT_REQUESTS);
        try {
            List<Integer> statuses = runConcurrently(executor, () -> modifyTransaction(jsonBody));

            assertThat(statuses).containsExactlyInAnyOrder(
                    HttpStatus.OK.value(), HttpStatus.CONFLICT.value());
            assertThat(this.transactionDbMapper.selectById(395L).getVersion()).isEqualTo(1L);
        } finally {
            executor.shutdownNow();
        }
    }

    /**
     * PATCH /transactions without an id returns 400 Bad Request and leaves the
     * stored transaction unchanged.
     */
    @Test
    void modifyTransaction_withoutId_shouldReturnBadRequest() throws Exception {
        seedTransaction(361L, "REF-SEED-361");
        String jsonBody = "{"
                + "\"version\":0,"
                + "\"sourceAccount\":\"" + MODIFIED_SOURCE_ACCOUNT + "\","
                + "\"targetAccount\":\"" + MODIFIED_TARGET_ACCOUNT + "\","
                + "\"amount\":" + MODIFIED_AMOUNT.toPlainString() + ","
                + "\"type\":\"" + TransactionType.PAYMENT.name() + "\","
                + "\"status\":\"" + TransactionStatus.REVERSED.name() + "\""
                + "}";

        ApiResponse response = modifyTransaction(jsonBody);

        assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
        assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
        assertThat(readString(response.body(), "$.message")).contains("id: must not be null");
        Transaction stored = this.transactionDbMapper.selectById(361L);
        assertThat(stored.getSourceAccount()).isEqualTo(SOURCE_ACCOUNT);
        assertThat(stored.getVersion()).isEqualTo(0L);
    }

    /**
     * PATCH /transactions with invalid fields returns 400 Bad Request naming
     * every violation and leaves the stored transaction unchanged.
     */
    @Test
    void modifyTransaction_withInvalidFields_shouldReturnBadRequest() throws Exception {
        seedTransaction(371L, "REF-SEED-371");
        String jsonBody = "{"
                + "\"id\":371,"
                + "\"version\":0,"
                + "\"sourceAccount\":\"   \","
                + "\"amount\":0,"
                + "\"type\":\"" + TransactionType.TRANSFER.name() + "\""
                + "}";

        ApiResponse response = modifyTransaction(jsonBody);

        assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
        assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
        assertThat(readString(response.body(), "$.message")).contains(
                "sourceAccount: must not be blank",
                "targetAccount must not be blank for TRANSFER and PAYMENT transactions",
                "amount: must be greater than 0",
                "status: must not be null");
        Transaction stored = this.transactionDbMapper.selectById(371L);
        assertThat(stored.getSourceAccount()).isEqualTo(SOURCE_ACCOUNT);
        assertThat(stored.getAmount()).isEqualByComparingTo(AMOUNT);
        assertThat(stored.getType()).isEqualTo(TransactionType.TRANSFER);
        assertThat(stored.getVersion()).isEqualTo(0L);
    }

    /**
     * DELETE /transactions/{id} removes the transaction so the listing no
     * longer returns it.
     */
    @Test
    void deleteTransaction_shouldRemoveTransaction() throws Exception {
        seedTransaction(401L, "REF-SEED-401");

        ApiResponse response = deleteTransaction(401L);

        assertThat(response.status()).isEqualTo(HttpStatus.OK.value());
        assertThat(transactionExists(401L)).isFalse();
        String responseBody = getTransactions(0, 10);
        assertThat(readTotal(responseBody)).isEqualTo(0L);
        assertThat(readData(responseBody)).isEmpty();
    }

    /**
     * DELETE /transactions/{id} for a missing transaction returns 404 Not Found
     * with an error body and leaves the table empty.
     */
    @Test
    void deleteTransaction_whenTransactionMissing_shouldFailWithoutChangingData() throws Exception {
        ApiResponse response = deleteTransaction(999L);

        assertThat(response.status()).isEqualTo(HttpStatus.NOT_FOUND.value());
        assertErrorBody(response.body(), HttpStatus.NOT_FOUND);
        assertThat(transactionCount()).isZero();
    }

    /**
     * DELETE /transactions/{id} with a non-numeric id returns 400 Bad Request
     * with an error body.
     */
    @Test
    void deleteTransaction_withNonNumericId_shouldReturnBadRequest() throws Exception {
        ApiResponse response = sendDelete("not-a-number");

        assertThat(response.status()).isEqualTo(HttpStatus.BAD_REQUEST.value());
        assertErrorBody(response.body(), HttpStatus.BAD_REQUEST);
        assertThat(transactionCount()).isZero();
    }

    /**
     * CORS preflight from a configured origin is accepted and advertises the
     * allowed origin and methods.
     */
    @Test
    void corsPreflight_withAllowedOrigin_shouldReturnCorsHeaders() throws Exception {
        PreflightResponse response = sendPreflight(this.allowedOrigin);

        assertThat(response.status()).isEqualTo(HttpStatus.OK.value());
        assertThat(response.allowOrigin()).isEqualTo(this.allowedOrigin);
        assertThat(response.allowMethods()).contains(HttpMethod.POST.name());
    }

    /**
     * CORS preflight from an origin not listed in the configuration is rejected
     * without an allow-origin header.
     */
    @Test
    void corsPreflight_withDisallowedOrigin_shouldBeRejected() throws Exception {
        PreflightResponse response = sendPreflight(DISALLOWED_ORIGIN);

        assertThat(response.status()).isEqualTo(HttpStatus.FORBIDDEN.value());
        assertThat(response.allowOrigin()).isNull();
    }

    /**
     * Runs the given request action once per concurrent caller behind a shared
     * start gate so all callers hit the database at the same moment, and
     * returns the response statuses.
     */
    private List<Integer> runConcurrently(ExecutorService executor, RequestAction action) throws Exception {
        CountDownLatch startGate = new CountDownLatch(1);
        List<Future<ApiResponse>> futures = new ArrayList<>();
        for (int i = 0; i < CONCURRENT_REQUESTS; i++) {
            futures.add(executor.submit(() -> {
                startGate.await();
                return action.run();
            }));
        }
        startGate.countDown();
        List<Integer> statuses = new ArrayList<>();
        for (Future<ApiResponse> future : futures) {
            statuses.add(future.get(CONCURRENT_TIMEOUT_SECONDS, TimeUnit.SECONDS).status());
        }
        return statuses;
    }

    /**
     * Sends POST /transactions with a JSON body and returns status and body.
     */
    private ApiResponse createTransaction(String jsonBody) throws Exception {
        return perform(post(TRANSACTIONS_URL)
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonBody));
    }

    /**
     * Sends PATCH /transactions with a JSON body and returns status and body.
     */
    private ApiResponse modifyTransaction(String jsonBody) throws Exception {
        return perform(patch(TRANSACTIONS_URL)
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonBody));
    }

    /**
     * Sends DELETE /transactions/{id} for the given numeric id.
     */
    private ApiResponse deleteTransaction(long id) throws Exception {
        return sendDelete(String.valueOf(id));
    }

    /**
     * Sends DELETE /transactions/{id} with a raw path segment.
     */
    private ApiResponse sendDelete(String rawId) throws Exception {
        return perform(delete(TRANSACTIONS_URL + "/{id}", rawId));
    }

    /**
     * Sends a CORS preflight OPTIONS request for POST /transactions.
     */
    private PreflightResponse sendPreflight(String origin) throws Exception {
        MvcResult result = this.mockMvc.perform(options(TRANSACTIONS_URL)
                .header(HttpHeaders.ORIGIN, origin)
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, HttpMethod.POST.name()))
                .andReturn();
        MockHttpServletResponse response = result.getResponse();
        return new PreflightResponse(
                response.getStatus(),
                response.getHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN),
                response.getHeader(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS));
    }

    /**
     * Sends GET /transactions with explicit pagination parameters and returns
     * the response body.
     */
    private String getTransactions(int start, int pageSize) throws Exception {
        MvcResult result = this.mockMvc.perform(get(TRANSACTIONS_URL)
                .param("start", String.valueOf(start))
                .param("pageSize", String.valueOf(pageSize)))
                .andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(HttpStatus.OK.value());
        return result.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    /**
     * Sends GET /transactions without pagination parameters and returns the
     * response body.
     */
    private String getAllTransactions() throws Exception {
        MvcResult result = this.mockMvc.perform(get(TRANSACTIONS_URL))
                .andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(HttpStatus.OK.value());
        return result.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    /**
     * Executes a mock HTTP request and captures the status and raw body.
     */
    private ApiResponse perform(MockHttpServletRequestBuilder requestBuilder) throws Exception {
        MvcResult result = this.mockMvc.perform(requestBuilder).andReturn();
        return new ApiResponse(
                result.getResponse().getStatus(),
                result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    /**
     * Builds the JSON request body for creating a transaction.
     */
    private String buildCreateJson() {
        return buildCreateJsonWithReferenceNo(REFERENCE_NO);
    }

    /**
     * Builds a create request JSON body with the given reference number.
     */
    private String buildCreateJsonWithReferenceNo(String referenceNo) {
        return "{"
                + "\"referenceNo\":\"" + referenceNo + "\","
                + "\"sourceAccount\":\"" + SOURCE_ACCOUNT + "\","
                + "\"targetAccount\":\"" + TARGET_ACCOUNT + "\","
                + "\"amount\":" + AMOUNT.toPlainString() + ","
                + "\"type\":\"" + TransactionType.TRANSFER.name() + "\","
                + "\"status\":\"" + TransactionStatus.PENDING.name() + "\""
                + "}";
    }

    /**
     * Builds a create request JSON body with the given raw JSON amount, type
     * and target account literals.
     */
    private String buildCreateJson(String amountJson, String typeJson, String targetAccountJson) {
        return "{"
                + "\"referenceNo\":\"" + REFERENCE_NO + "\","
                + "\"sourceAccount\":\"" + SOURCE_ACCOUNT + "\","
                + "\"targetAccount\":" + targetAccountJson + ","
                + "\"amount\":" + amountJson + ","
                + "\"type\":" + typeJson + ","
                + "\"status\":\"" + TransactionStatus.PENDING.name() + "\""
                + "}";
    }

    /**
     * Builds the JSON request body for modifying a transaction with version 0.
     */
    private String buildModifyJson(long id) {
        return buildModifyJson(id, 0L);
    }

    /**
     * Builds the JSON request body for modifying a transaction with a numeric
     * id and the given expected version.
     */
    private String buildModifyJson(long id, long version) {
        return buildModifyJson(String.valueOf(id), String.valueOf(version));
    }

    /**
     * Builds the JSON request body for modifying a transaction with a string id.
     */
    private String buildModifyJsonWithQuotedId(long id) {
        return buildModifyJson("\"" + id + "\"", "0");
    }

    /**
     * Builds the JSON request body for modifying a transaction with the given
     * raw JSON id and version literals. It includes a different referenceNo on
     * purpose to verify that PATCH ignores attempts to change the immutable
     * referenceNo.
     */
    private String buildModifyJson(String idJson, String versionJson) {
        return "{"
                + "\"id\":" + idJson + ","
                + "\"version\":" + versionJson + ","
                + "\"referenceNo\":\"" + MODIFIED_REFERENCE_NO + "\","
                + "\"sourceAccount\":\"" + MODIFIED_SOURCE_ACCOUNT + "\","
                + "\"targetAccount\":\"" + MODIFIED_TARGET_ACCOUNT + "\","
                + "\"amount\":" + MODIFIED_AMOUNT.toPlainString() + ","
                + "\"type\":\"" + TransactionType.PAYMENT.name() + "\","
                + "\"status\":\"" + TransactionStatus.REVERSED.name() + "\""
                + "}";
    }

    /**
     * Writes a fully populated transaction directly into the H2 table so each
     * endpoint test is independent of the creation endpoint.
     */
    private void seedTransaction(long id, String referenceNo) {
        Transaction transaction = new Transaction();
        transaction.setId(id);
        transaction.setReferenceNo(referenceNo);
        transaction.setSourceAccount(SOURCE_ACCOUNT);
        transaction.setTargetAccount(TARGET_ACCOUNT);
        transaction.setAmount(AMOUNT);
        transaction.setType(TransactionType.TRANSFER);
        transaction.setStatus(TransactionStatus.COMPLETED);
        transaction.setCreatedAt(FIXED_TIME);
        transaction.setUpdatedAt(FIXED_TIME);
        transaction.setVersion(0L);
        this.transactionDbMapper.insert(transaction);
    }

    /**
     * Returns the total number of stored transactions.
     */
    private long transactionCount() {
        return this.transactionDbMapper.selectCount(null);
    }

    /**
     * Checks whether a transaction with the given id is stored.
     */
    private boolean transactionExists(long id) {
        return this.transactionDbMapper.selectById(id) != null;
    }

    /**
     * Finds a stored transaction by its reference number, or null if absent.
     */
    private Transaction findStoredByReferenceNo(String referenceNo) {
        return this.transactionDbMapper.selectOne(
                Wrappers.<Transaction>lambdaQuery().eq(Transaction::getReferenceNo, referenceNo));
    }

    /**
     * Asserts that an error response body has the expected structure and
     * status.
     */
    private void assertErrorBody(String responseBody, HttpStatus expectedStatus) {
        assertThat(readInt(responseBody, "$.status")).isEqualTo(expectedStatus.value());
        assertThat(readString(responseBody, "$.error")).isEqualTo(expectedStatus.getReasonPhrase());
        assertThat(readString(responseBody, "$.message")).isNotBlank();
        assertThat(readString(responseBody, "$.timestamp")).isNotBlank();
    }

    /**
     * Reads an integer field from a JSON response body.
     */
    private int readInt(String responseBody, String path) {
        Number value = JsonPath.read(responseBody, path);
        return value.intValue();
    }

    /**
     * Reads a string field from a JSON response body.
     */
    private String readString(String responseBody, String path) {
        return JsonPath.read(responseBody, path);
    }

    /**
     * Reads the total transaction count from a list response body.
     */
    private long readTotal(String responseBody) {
        Number total = JsonPath.read(responseBody, "$.total");
        return total.longValue();
    }

    /**
     * Reads the data array from a list response body.
     */
    private List<Map<String, Object>> readData(String responseBody) {
        return JsonPath.read(responseBody, "$.data");
    }

    /**
     * Finds a transaction row by id inside a list response body.
     */
    private Map<String, Object> findRowById(String responseBody, long id) {
        String expectedId = String.valueOf(id);
        return readData(responseBody).stream()
                .filter(row -> expectedId.equals(row.get("id")))
                .findFirst()
                .orElseThrow();
    }

    /**
     * A request call that produces an {@link ApiResponse}; used to run the
     * same request from several threads.
     */
    @FunctionalInterface
    private interface RequestAction {
        ApiResponse run() throws Exception;
    }

    /**
     * Status and raw body captured from an API call.
     */
    private record ApiResponse(int status, String body) {
    }

    /**
     * Status and CORS headers captured from a CORS preflight response.
     */
    private record PreflightResponse(int status, String allowOrigin, String allowMethods) {
    }
}
