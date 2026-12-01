package com.example.demo.dto.request.quiz;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.List;

/** Admin tạo/sửa trọn một bộ đề: thông tin chung + toàn bộ câu hỏi và đáp án. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class QuizUpsertRequest {

    private Long topicId;
    private String title;
    private String description;
    private String emoji;
    private Integer timeLimitSec;
    private Integer passScore;
    private Boolean isPublished;
    private Integer displayOrder;

    @Builder.Default
    private List<Question> questions = new ArrayList<>();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Question {
        private Long signId;
        private String questionText;
        private String explanation;
        private Integer points;
        @Builder.Default
        private List<Option> options = new ArrayList<>();
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Option {
        private String optionText;
        private Boolean isCorrect;
    }
}
