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
 * Request body for creating a transaction.
 *
 * <p>Required fields, string lengths, amount limits and the target account
 * rule (required for TRANSFER and PAYMENT) are enforced with Bean Validation.</p>
 */
@Data
@ValidTargetAccount
public class CreateTransactionDTO implements TransactionRequest {

    @NotBlank(message = "must not be blank")
    @Size(max = 128, message = "must be at most 128 characters")
    private String referenceNo;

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
