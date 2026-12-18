package com.example.homework.models.dto.request;

import com.example.homework.models.enums.TransactionType;

/**
 * Common transaction fields shared by the create and modify request bodies.
 */
public interface TransactionRequest {

    /**
     * Returns the transaction type.
     *
     * @return transaction type, or null when not provided
     */
    TransactionType getType();

    /**
     * Returns the target account.
     *
     * @return target account, or null when not provided
     */
    String getTargetAccount();
}
