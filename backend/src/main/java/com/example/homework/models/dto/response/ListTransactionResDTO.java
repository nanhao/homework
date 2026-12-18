package com.example.homework.models.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import com.example.homework.models.enums.TransactionStatus;
import com.example.homework.models.enums.TransactionType;

import lombok.Data;

/**
 * Response body for the paginated transaction list.
 */
@Data
public class ListTransactionResDTO {

    /**
     * Single transaction row in the list response.
     */
    @Data
    public static class TransactionResDTO {
        // Serialized as a string because 64-bit Snowflake ids exceed JavaScript's safe integer range.
        private String id;
        private String referenceNo;
        private String sourceAccount;
        private String targetAccount;
        private BigDecimal amount;
        private TransactionType type;
        private TransactionStatus status;
        private Instant createdAt;
        private Instant updatedAt;
        private Long version;
    }

    private List<TransactionResDTO> data;
    private Long total;
}
