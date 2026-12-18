package com.example.homework.models.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.Data;

/**
 * Query parameters for listing transactions with offset pagination.
 */
@Data
public class ListTransactionDTO {

    /**
     * Maximum number of rows accepted for a single page.
     */
    public static final int MAX_PAGE_SIZE = 100;

    // Zero is allowed so requests without pagination parameters still return the total count.
    @Min(value = 0, message = "must not be negative")
    @Max(value = MAX_PAGE_SIZE, message = "must be at most " + MAX_PAGE_SIZE)
    private int pageSize;

    // Negative offsets are clamped to zero by the service instead of being rejected.
    private int start;
}
