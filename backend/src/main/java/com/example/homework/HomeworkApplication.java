package com.example.homework;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Application entry point for the homework backend.
 *
 * <p>Bootstraps the Spring application context and the embedded web server.</p>
 */
@SpringBootApplication
public class HomeworkApplication {

    /**
     * Starts the Spring Boot application.
     *
     * @param args command-line arguments passed to the application
     */
    public static void main(String[] args) {
        SpringApplication.run(HomeworkApplication.class, args);
    }
}
