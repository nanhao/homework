package com.example.homework.models.entity;

import java.math.BigDecimal;
import java.time.Instant;

import com.example.homework.models.enums.TransactionStatus;
import com.example.homework.models.enums.TransactionType;

import lombok.Data;

/**
 * Transaction entity stored in the Redis hash.
 */
@Data
public class Transaction {
    private Long id;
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
