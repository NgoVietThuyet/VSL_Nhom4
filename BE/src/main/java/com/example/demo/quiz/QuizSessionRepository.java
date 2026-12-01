package com.example.demo.quiz;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface QuizSessionRepository extends JpaRepository<QuizSession, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select q from QuizSession q where q.id=:id and q.userId=:userId")
    Optional<QuizSession> findOwnedForUpdate(@Param("id") UUID id, @Param("userId") Long userId);

    Optional<QuizSession> findByIdAndUserId(UUID id, Long userId);
}
