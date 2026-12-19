package com.example.homework.models.dto.request;

import java.math.BigDecimal;

import com.example.homework.models.enums.TransactionStatus;
import com.example.homework.models.enums.TransactionType;
import com.example.homework.validations.ValidTargetAccount;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Data;

/**
 * Request body for modifying an existing transaction; the reference number is
 * immutable and not part of the update.
 *
 * <p>All mutable fields are required because modify replaces the stored
 * transaction. Bean Validation enforces the same field rules as create, and
 * the target account is required for TRANSFER and PAYMENT.</p>
 *
 * <p>The version is the one returned by the list endpoint when the client read
 * the transaction; it acts as an optimistic lock and a stale value is rejected
 * with 409 Conflict.</p>
 */
@Data
@ValidTargetAccount
public class ModifyTransactionDTO implements TransactionRequest {

    @NotNull(message = "must not be null")
    private Long id;

    @NotNull(message = "must not be null")
    private Long version;

    @NotBlank(message = "must not be blank")
    @Size(max = 64, message = "must be at most 64 characters")
    private String sourceAccount;

    @Size(max = 64, message = "must be at most 64 characters")
    private String targetAccount;

    @NotNull(message = "must not be null")
    @Positive(message = "must be greater than 0")
    @Digits(integer = 15, fraction = 2, message = "must have at most 15 integer digits and 2 decimal places")
    private BigDecimal amount;

    @NotNull(message = "must not be null")
    private TransactionType type;

    @NotNull(message = "must not be null")
    private TransactionStatus status;
}
