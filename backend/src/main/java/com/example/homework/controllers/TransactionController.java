package com.example.homework.controllers;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.homework.models.dto.request.CreateTransactionDTO;
import com.example.homework.models.dto.request.ListTransactionDTO;
import com.example.homework.models.dto.request.ModifyTransactionDTO;
import com.example.homework.models.dto.response.ListTransactionResDTO;
import com.example.homework.services.TransactionService;

import jakarta.validation.Valid;

/**
 * REST endpoints for managing transactions under {@code /transactions}.
 */
@RestController
@RequestMapping("/transactions")
public class TransactionController {

    private final TransactionService transactionService;

    /**
     * @param transactionService service handling transaction operations
     */
    public TransactionController(TransactionService transactionService) {
        this.transactionService = transactionService;
    }

    /**
     * Creates a new transaction and reserves its reference number. Returns 400
     * Bad Request when the request body fails validation or cannot be read, and
     * 409 Conflict when the reference number already exists.
     *
     * @param createTransactionDTO transaction fields to store
     */
    @PostMapping
    public void createTransaction(@Valid @RequestBody CreateTransactionDTO createTransactionDTO) {
        this.transactionService.createTransaction(createTransactionDTO);
    }

    /**
     * Deletes the transaction with the given id. Returns 404 Not Found when the
     * transaction does not exist and 400 Bad Request for a non-numeric id.
     *
     * @param id identifier of the transaction to delete
     */
    @DeleteMapping("/{id}")
    public void deleteTransaction(@PathVariable Long id) {
        this.transactionService.deleteTransaction(id);
    }

    /**
     * Modifies an existing transaction. The transaction is identified by the id
     * in the request body; returns 400 Bad Request when the body fails
     * validation or cannot be read, and 404 Not Found when the transaction does
     * not exist. The reference number is kept immutable.
     *
     * @param modifyTransactionDTO transaction id and new field values
     */
    @PatchMapping
    public void modifyTransaction(@Valid @RequestBody ModifyTransactionDTO modifyTransactionDTO) {
        this.transactionService.modifyTransaction(modifyTransactionDTO);
    }

    /**
     * Lists a page of transactions together with the total transaction count.
     * Returns 400 Bad Request when the pagination parameters are invalid.
     *
     * @param listTransactionDTO offset and page size query parameters
     * @return page of transactions and the total count
     */
    @GetMapping
    public ListTransactionResDTO listAllTransactions(@Valid ListTransactionDTO listTransactionDTO) {
        return this.transactionService.listAllTransactions(listTransactionDTO);
    }
}
