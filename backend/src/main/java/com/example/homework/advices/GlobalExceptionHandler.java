package com.example.homework.advices;

import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.validation.ObjectError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

import com.example.homework.exceptions.DuplicatedOperationException;
import com.example.homework.exceptions.TransactionNotFoundException;
import com.example.homework.exceptions.VersionConflictException;
import com.example.homework.models.dto.response.ErrorResDTO;

/**
 * Translates exceptions raised by controllers and services into a uniform
 * {@link ErrorResDTO} response body.
 *
 * <p>Standard Spring MVC errors (malformed JSON, invalid parameter types,
 * unsupported methods, etc.) keep their original HTTP status and are formatted
 * through {@link #handleExceptionInternal}.</p>
 */
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger logger = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    private static final String MALFORMED_BODY_MESSAGE = "Malformed request body";
    private static final String INVALID_REQUEST_MESSAGE = "Invalid request";
    private static final String INTERNAL_ERROR_MESSAGE = "Unexpected server error";

    /**
     * Maps a duplicate transaction creation attempt to 409 Conflict.
     */
    @ExceptionHandler(DuplicatedOperationException.class)
    public ResponseEntity<ErrorResDTO> handleDuplicatedOperation(DuplicatedOperationException exception) {
        return buildResponse(HttpStatus.CONFLICT, "Transaction with the same reference number already exists");
    }

    /**
     * Maps a modify attempt with a stale version to 409 Conflict.
     */
    @ExceptionHandler(VersionConflictException.class)
    public ResponseEntity<ErrorResDTO> handleVersionConflict(VersionConflictException exception) {
        return buildResponse(HttpStatus.CONFLICT, "Transaction was modified by another request; reload and retry");
    }

    /**
     * Maps operations on a missing transaction to 404 Not Found.
     */
    @ExceptionHandler(TransactionNotFoundException.class)
    public ResponseEntity<ErrorResDTO> handleTransactionNotFound(TransactionNotFoundException exception) {
        return buildResponse(HttpStatus.NOT_FOUND, "Transaction not found");
    }

    /**
     * Fallback for any exception that is not handled elsewhere; logs the cause
     * and hides internal details from the client.
     */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResDTO> handleUnexpectedException(Exception exception) {
        logger.error("Unhandled exception", exception);
        return buildResponse(HttpStatus.INTERNAL_SERVER_ERROR, INTERNAL_ERROR_MESSAGE);
    }

    /**
     * Replaces the default ProblemDetail body of validation failures with
     * {@link ErrorResDTO} and joins every violation into the error message.
     */
    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException exception,
            HttpHeaders headers,
            HttpStatusCode statusCode,
            WebRequest request) {
        String message = exception.getBindingResult().getAllErrors().stream()
                .map(GlobalExceptionHandler::formatViolation)
                .sorted()
                .collect(Collectors.joining("; "));
        if (message.isEmpty()) {
            message = INVALID_REQUEST_MESSAGE;
        }
        ErrorResDTO errorResDTO = ErrorResDTO.of(statusCode.value(), reasonPhrase(statusCode), message);
        return new ResponseEntity<>(errorResDTO, headers, statusCode);
    }

    /**
     * Replaces the default ProblemDetail body of Spring MVC exceptions with
     * {@link ErrorResDTO} while keeping the original status code and headers.
     */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception exception,
            Object body,
            HttpHeaders headers,
            HttpStatusCode statusCode,
            WebRequest request) {
        String reasonPhrase = reasonPhrase(statusCode);
        String message = exception instanceof HttpMessageNotReadableException
                ? MALFORMED_BODY_MESSAGE
                : reasonPhrase;
        ErrorResDTO errorResDTO = ErrorResDTO.of(statusCode.value(), reasonPhrase, message);
        return new ResponseEntity<>(errorResDTO, headers, statusCode);
    }

    /**
     * Builds a response entity for exceptions handled directly in this class.
     */
    private ResponseEntity<ErrorResDTO> buildResponse(HttpStatus status, String message) {
        ErrorResDTO errorResDTO = ErrorResDTO.of(status.value(), status.getReasonPhrase(), message);
        return ResponseEntity.status(status).body(errorResDTO);
    }

    /**
     * Formats one validation violation as "field: message", or just the message
     * for class-level constraints that are not tied to a single field.
     */
    private static String formatViolation(ObjectError error) {
        if (error instanceof FieldError fieldError && !fieldError.getField().isEmpty()) {
            return fieldError.getField() + ": " + fieldError.getDefaultMessage();
        }
        return error.getDefaultMessage();
    }

    /**
     * Resolves the HTTP reason phrase for a status code, falling back to the
     * numeric value for non-standard codes.
     */
    private static String reasonPhrase(HttpStatusCode statusCode) {
        HttpStatus status = HttpStatus.resolve(statusCode.value());
        return status != null ? status.getReasonPhrase() : String.valueOf(statusCode.value());
    }
}
