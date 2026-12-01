package com.example.demo.recognition;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name="recognition_sessions")
@Getter @Setter
public class PracticeSession {
    @Id private UUID id;
    @Column(nullable=false) private Long userId;
    @Column(nullable=false) private Long targetSignId;
    @Column(nullable=false) private Instant createdAt;
    private Instant evaluatedAt;
    private UUID clientAttemptId;
    @Column(columnDefinition="text") private String resultJson;
}
