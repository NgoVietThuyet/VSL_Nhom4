package com.example.demo.dto.request.quiz;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/** Học viên nộp bài cho một bộ đề; BE tự chấm. */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class QuizAnswerRequest {

    private LocalDateTime startedAt;
    private List<Answer> answers = new ArrayList<>();

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Answer {
        private Long questionId;
        private Long optionId; // null = bỏ qua câu này
    }
}
