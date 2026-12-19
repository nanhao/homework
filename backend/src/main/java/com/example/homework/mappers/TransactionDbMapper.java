package com.example.homework.mappers;

import java.util.List;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.example.homework.models.entity.Transaction;

/**
 * MyBatis-Plus mapper for the {@code transactions} table. Basic CRUD comes from
 * {@link BaseMapper}; the page query and the versioned update are explicit SQL
 * so null fields and the optimistically locked columns behave predictably.
 */
@Mapper
public interface TransactionDbMapper extends BaseMapper<Transaction> {

    /**
     * Returns one page of transactions, newest first. Id is the primary key, so
     * ordering by it uses the index and gives stable pagination.
     *
     * @param start    number of rows to skip (offset)
     * @param pageSize maximum number of rows to return
     * @return page of transactions ordered by id descending
     */
    @Select("SELECT * FROM transactions ORDER BY id DESC LIMIT #{pageSize} OFFSET #{start}")
    List<Transaction> selectPage(@Param("start") int start, @Param("pageSize") int pageSize);

    /**
     * Counts all stored transactions.
     *
     * @return total number of rows in the table
     */
    @Select("SELECT COUNT(*) FROM transactions")
    long countAll();

    /**
     * Updates the mutable fields of a transaction only when the stored version
     * still equals the expected version carried by the entity. The reference
     * number and creation timestamp are never touched, target account is written
     * even when null, and the version is incremented atomically.
     *
     * @param transaction entity carrying the id, expected version and new field values
     * @return number of affected rows (0 when the row is missing or the version is stale)
     */
    @Update("""
            UPDATE transactions
            SET source_account = #{sourceAccount},
                target_account = #{targetAccount,jdbcType=VARCHAR},
                amount = #{amount},
                type = #{type},
                status = #{status},
                updated_at = #{updatedAt},
                version = version + 1
            WHERE id = #{id} AND version = #{version}
            """)
    int updateWithVersion(Transaction transaction);
}
