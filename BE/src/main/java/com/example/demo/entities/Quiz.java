package com.example.demo.entities;

import com.example.demo.entities.base.BaseEntity;
import jakarta.persistence.*;
import lombok.*;

import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "QUIZZES")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Quiz extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "quiz_id")
    private Long quizId;

    // null = bộ đề tổng hợp, không thuộc chủ đề nào
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "topic_id")
    private Topic topic;

    @Column(name = "title", nullable = false, length = 200)
    private String title;

    @Column(name = "description", length = 1000)
    private String description;

    @Column(name = "emoji", length = 10)
    private String emoji;

    // null = không giới hạn thời gian
    @Column(name = "time_limit_sec")
    private Integer timeLimitSec;

    @Builder.Default
    @Column(name = "pass_score", nullable = false)
    private Integer passScore = 80;

    @Builder.Default
    @Column(name = "is_published", nullable = false)
    private Boolean isPublished = false;

    @Column(name = "display_order")
    private Integer displayOrder;

    @OneToMany(mappedBy = "quiz", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("displayOrder ASC, questionId ASC")
    @Builder.Default
    private List<QuizQuestion> questions = new ArrayList<>();
}
