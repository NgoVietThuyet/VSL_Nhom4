package com.example.demo.recognition;

import java.util.Optional;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface PracticeSessionRepository extends JpaRepository<PracticeSession, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from PracticeSession s where s.id=:id and s.userId=:userId")
    Optional<PracticeSession> findOwnedForUpdate(@Param("id") UUID id, @Param("userId") Long userId);
    Optional<PracticeSession> findByIdAndUserId(UUID id, Long userId);
}
