package com.example.homework.mappers;

import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

import com.example.homework.models.dto.request.CreateTransactionDTO;
import com.example.homework.models.dto.request.ModifyTransactionDTO;
import com.example.homework.models.dto.response.ListTransactionResDTO.TransactionResDTO;
import com.example.homework.models.entity.Transaction;

/**
 * MapStruct mapper between transaction DTOs and the stored entity.
 */
@Mapper(componentModel = "spring")
public interface TransactionMapper {

    /**
     * Maps a create request to a new entity, leaving the server-managed id,
     * timestamps and version unset.
     *
     * @param createTransactionDTO create request body
     * @return entity populated from the request
     */
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "version", ignore = true)
    Transaction toEntity(CreateTransactionDTO createTransactionDTO);

    /**
     * Maps a modify request to an entity, leaving the immutable reference
     * number and the server-managed timestamps and version unset.
     *
     * @param modifyTransactionDTO modify request body
     * @return entity populated from the request
     */
    @Mapping(target = "referenceNo", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "version", ignore = true)
    Transaction toEntity(ModifyTransactionDTO modifyTransactionDTO);

    /**
     * Maps a stored transaction to a list response row.
     *
     * @param transaction stored transaction entity
     * @return response row for the list endpoint
     */
    TransactionResDTO toTransactionResDTO(Transaction transaction);
}
