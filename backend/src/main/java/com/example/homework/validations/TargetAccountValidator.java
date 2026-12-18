package com.example.homework.validations;

import com.example.homework.models.dto.request.TransactionRequest;
import com.example.homework.models.enums.TransactionType;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/**
 * Validates that TRANSFER and PAYMENT transactions specify a target account.
 */
public class TargetAccountValidator implements ConstraintValidator<ValidTargetAccount, TransactionRequest> {

    /**
     * Accepts any request whose type does not require a target account and
     * requires a non-blank target account for TRANSFER and PAYMENT.
     *
     * @param request object being validated
     * @param context constraint violation context
     * @return true when the target account rule is satisfied
     */
    @Override
    public boolean isValid(TransactionRequest request, ConstraintValidatorContext context) {
        if (request == null || request.getType() == null) {
            return true;
        }
        if (request.getType() != TransactionType.TRANSFER && request.getType() != TransactionType.PAYMENT) {
            return true;
        }
        return request.getTargetAccount() != null && !request.getTargetAccount().isBlank();
    }
}
