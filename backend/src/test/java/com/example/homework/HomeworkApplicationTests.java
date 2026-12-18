package com.example.homework;

import org.junit.jupiter.api.Test;
import org.redisson.api.RedissonClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * Smoke test that verifies the Spring application context loads successfully
 * with the Redis client mocked.
 */
@SpringBootTest
class HomeworkApplicationTests {

    @MockitoBean
    private RedissonClient redissonClient;

    /**
     * Ensures the application context starts without errors.
     */
    @Test
    void contextLoads() {
        // An empty body is enough: failure to start the context makes this test fail.
    }
}
