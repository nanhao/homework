package com.example.homework.validations;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

/**
 * Class-level constraint requiring a non-blank target account for TRANSFER
 * and PAYMENT transactions. Other transaction types are not restricted.
 */
@Documented
@Constraint(validatedBy = TargetAccountValidator.class)
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
public @interface ValidTargetAccount {

    /**
     * Message reported when a TRANSFER or PAYMENT transaction has no target account.
     */
    String message() default "targetAccount must not be blank for TRANSFER and PAYMENT transactions";

    /**
     * Validation groups this constraint belongs to.
     */
    Class<?>[] groups() default {};

    /**
     * Payload metadata attached to this constraint.
     */
    Class<? extends Payload>[] payload() default {};
}
