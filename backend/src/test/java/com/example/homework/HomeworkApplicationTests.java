package com.example.homework;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

/**
 * Smoke test that verifies the Spring application context loads successfully.
 */
@SpringBootTest
class HomeworkApplicationTests {

    /**
     * Ensures the application context starts without errors.
     */
    @Test
    void contextLoads() {
        // An empty body is enough: failure to start the context makes this test fail.
    }
}
