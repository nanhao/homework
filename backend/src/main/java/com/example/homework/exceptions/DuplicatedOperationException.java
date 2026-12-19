package com.example.homework.exceptions;

/**
 * Thrown when creating a transaction whose reference number is already used
 * by another transaction.
 */
public class DuplicatedOperationException extends RuntimeException {
}
