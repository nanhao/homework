-- Schema for the in-memory H2 database. Spring Boot runs this file on every startup
-- (spring.sql.init.mode=always); IF NOT EXISTS keeps repeated runs and shared named
-- in-memory databases across test contexts safe.
CREATE TABLE IF NOT EXISTS transactions (
    id             BIGINT                   NOT NULL PRIMARY KEY,
    reference_no   VARCHAR(128)             NOT NULL,
    source_account VARCHAR(64)              NOT NULL,
    target_account VARCHAR(64),
    amount         DECIMAL(19, 2)           NOT NULL,
    type           VARCHAR(16)              NOT NULL,
    status         VARCHAR(16)              NOT NULL,
    created_at     TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at     TIMESTAMP WITH TIME ZONE NOT NULL,
    version        BIGINT                   NOT NULL DEFAULT 0,
    -- The unique constraint is what rejects duplicate reference numbers atomically.
    CONSTRAINT uk_transactions_reference_no UNIQUE (reference_no)
);
