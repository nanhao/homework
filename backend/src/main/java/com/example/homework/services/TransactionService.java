package com.example.homework.services;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

import org.redisson.api.RBucket;
import org.redisson.api.RMap;
import org.redisson.api.RedissonClient;
import org.springframework.stereotype.Service;

import com.baomidou.mybatisplus.core.toolkit.Sequence;
import com.example.homework.exceptions.DuplicatedOperationException;
import com.example.homework.exceptions.TransactionNotFoundException;
import com.example.homework.mappers.TransactionMapper;
import com.example.homework.models.dto.request.CreateTransactionDTO;
import com.example.homework.models.dto.request.ListTransactionDTO;
import com.example.homework.models.dto.request.ModifyTransactionDTO;
import com.example.homework.models.dto.response.ListTransactionResDTO;
import com.example.homework.models.entity.Transaction;

/**
 * Business logic for creating, modifying, deleting and listing transactions.
 *
 * <p>Transactions are stored in the Redis hash {@code transactions} keyed by
 * transaction id, and each reserved reference number is stored in its own
 * Redis bucket so duplicates can be rejected.</p>
 */
@Service
public class TransactionService {

    private static final String TRANSACTION_REDIS_KEY = "transactions";
    private static final String REFERENCE_NO_PREFIX = "referenceNo_";
    private static final int SCAN_BATCH_SIZE = 100;

    private final RedissonClient redissonClient;
    private final RMap<Long, Transaction> transactionRMap;
    private final Sequence sequence;
    private final TransactionMapper transactionMapper;

    /**
     * Binds the service to the Redis hash and creates the Snowflake id generator.
     *
     * @param redissonClient    client used to access the Redis hash and reference number buckets
     * @param transactionMapper mapper between DTOs and the stored entity
     * @throws UnknownHostException if the local host name required by the Snowflake generator cannot be resolved
     */
    public TransactionService(RedissonClient redissonClient, TransactionMapper transactionMapper) throws UnknownHostException {
        this.redissonClient = redissonClient;
        this.transactionRMap = redissonClient.getMap(TRANSACTION_REDIS_KEY);
        // The Snowflake worker id is derived from the local host name; a production
        // setup would read it from configuration instead.
        this.sequence = new Sequence(InetAddress.getLocalHost());
        this.transactionMapper = transactionMapper;
    }

    /**
     * Creates a new transaction after atomically reserving its reference number.
     *
     * @param createTransactionDTO request body of the new transaction
     * @throws DuplicatedOperationException if a transaction with the same reference number already exists
     */
    public void createTransaction(CreateTransactionDTO createTransactionDTO) {
        RBucket<String> referenceNoBucket =
                this.redissonClient.getBucket(REFERENCE_NO_PREFIX + createTransactionDTO.getReferenceNo());
        // trySet maps to Redis SET NX, making the duplicate check and the
        // reference number reservation a single atomic operation so concurrent
        // requests with the same reference number cannot both succeed.
        if (!referenceNoBucket.trySet(createTransactionDTO.getReferenceNo())) {
            throw new DuplicatedOperationException();
        }

        Transaction transaction = this.transactionMapper.toEntity(createTransactionDTO);
        transaction.setId(this.sequence.nextId());
        transaction.setVersion(0L);

        Instant instant = Instant.now();
        transaction.setCreatedAt(instant);
        transaction.setUpdatedAt(instant);
        this.transactionRMap.put(transaction.getId(), transaction);
    }

    /**
     * Deletes the transaction with the given id.
     *
     * @param id identifier of the transaction to delete
     * @throws TransactionNotFoundException if no transaction with the given id exists
     */
    public void deleteTransaction(Long id) {
        Transaction original = this.transactionRMap.get(id);
        if (original == null) {
            throw new TransactionNotFoundException();
        }

        // A production system would replace this with a soft delete.
        this.transactionRMap.fastRemove(id);
    }

    /**
     * Modifies the mutable fields of an existing transaction. The reference
     * number and creation timestamp are preserved and the version is incremented.
     *
     * @param modifyTransactionDTO request body containing the id and the new field values
     * @throws TransactionNotFoundException if no transaction with the given id exists
     */
    public void modifyTransaction(ModifyTransactionDTO modifyTransactionDTO) {
        Transaction original = this.transactionRMap.get(modifyTransactionDTO.getId());
        if (original == null) {
            throw new TransactionNotFoundException();
        }

        Transaction transaction = this.transactionMapper.toEntity(modifyTransactionDTO);
        // referenceNo is the idempotency key reserved on create, so it cannot be changed.
        transaction.setReferenceNo(original.getReferenceNo());
        transaction.setCreatedAt(original.getCreatedAt());
        transaction.setUpdatedAt(Instant.now());
        long currentVersion = original.getVersion() == null ? 0L : original.getVersion();
        transaction.setVersion(currentVersion + 1);

        // A production system would enforce optimistic locking here.
        this.transactionRMap.put(transaction.getId(), transaction);
    }

    /**
     * Returns one page of transactions together with the total transaction count.
     *
     * @param listTransactionDTO offset and page size of the requested page
     * @return page of transactions and the total count
     */
    public ListTransactionResDTO listAllTransactions(ListTransactionDTO listTransactionDTO) {
        int start = Math.max(listTransactionDTO.getStart(), 0);
        int pageSize = listTransactionDTO.getPageSize();
        int total = this.transactionRMap.size();

        List<ListTransactionResDTO.TransactionResDTO> data = new ArrayList<>();
        if (pageSize > 0 && start < total) {
            // Redisson's entrySet iterator is backed by Redis HSCAN (cursor-based),
            // so only SCAN_BATCH_SIZE entries are fetched per round trip and we stop once the page is filled.
            Iterator<Map.Entry<Long, Transaction>> iterator =
                    this.transactionRMap.entrySet(SCAN_BATCH_SIZE).iterator();
            int index = 0;
            while (iterator.hasNext() && data.size() < pageSize) {
                Transaction transaction = iterator.next().getValue();
                if (index++ < start) {
                    continue;
                }
                data.add(this.transactionMapper.toTransactionResDTO(transaction));
            }
        }

        ListTransactionResDTO response = new ListTransactionResDTO();
        response.setData(data);
        response.setTotal((long) total);
        return response;
    }
}
