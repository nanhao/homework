package com.example.homework.exceptions;

/**
 * Thrown when a modify request carries a version that no longer matches the
 * stored transaction, meaning another request changed it first.
 */
public class VersionConflictException extends RuntimeException {
}
