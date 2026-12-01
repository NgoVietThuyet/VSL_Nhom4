package com.example.demo.quiz;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "quiz_sessions")
@Getter @Setter
public class QuizSession {
    @Id private UUID id;
    @Column(nullable = false) private Long userId;
    private Long topicId;
    @Column(nullable = false) private Instant createdAt;
    private Instant completedAt;
    /** List of {@link QuizModels.Question}, including the answer key. */
    @Column(columnDefinition = "text", nullable = false) private String questionsJson;
    /** Map questionIndex -> {@link QuizModels.Answer}. */
    @Column(columnDefinition = "text", nullable = false) private String answersJson;
    private Long attemptId;
}
