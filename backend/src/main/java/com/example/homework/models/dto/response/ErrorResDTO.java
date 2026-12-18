package com.example.homework.models.dto.response;

import java.time.Instant;

import lombok.Data;

/**
 * Uniform error response body returned by the global exception handler.
 */
@Data
public class ErrorResDTO {
    private int status;
    private String error;
    private String message;
    private Instant timestamp;

    /**
     * Builds an error response with the current timestamp.
     *
     * @param status  HTTP status code
     * @param error   HTTP reason phrase
     * @param message human-readable explanation of the failure
     * @return populated error response body
     */
    public static ErrorResDTO of(int status, String error, String message) {
        ErrorResDTO errorResDTO = new ErrorResDTO();
        errorResDTO.setStatus(status);
        errorResDTO.setError(error);
        errorResDTO.setMessage(message);
        errorResDTO.setTimestamp(Instant.now());
        return errorResDTO;
    }
}
