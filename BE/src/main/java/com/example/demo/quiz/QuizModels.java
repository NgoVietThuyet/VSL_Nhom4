package com.example.demo.quiz;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/** Stored quiz state (server only) and the views sent to clients. */
public final class QuizModels {
    private QuizModels() {}

    public static final String WORD_FROM_SIGN = "WORD_FROM_SIGN";
    public static final String SIGN_FROM_WORD = "SIGN_FROM_WORD";
    public static final String WORD_FROM_DESCRIPTION = "WORD_FROM_DESCRIPTION";
    public static final String PERFORM = "PERFORM";

    // ---- stored ----
    public record Option(String id, Long signId, String text, String videoThumb) {}

    /** correctOptionId is null for PERFORM questions (graded by the recognition service).
     *  description is already masked so it never contains the answer word. */
    public record Question(String type, Long signId, String word, String prompt, String videoUrl, String videoThumb,
                           String description, List<Option> options, String correctOptionId, String explanation) {}

    /** correct == null: not graded (recognition unavailable) and excluded from the score. */
    public record Answer(String optionId, UUID practiceSessionId, Boolean correct, String explanation,
                         List<String> feedback) {}

    // ---- client views ----
    public record QuizRequest(Long topicId, Integer questionCount, Boolean includeCamera) {}

    public record AnswerRequest(String optionId, UUID practiceSessionId, Boolean skip) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record OptionView(String id, String text, String videoThumb) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record AnswerView(boolean answered, Boolean correct, boolean graded, boolean retry,
                             String selectedOptionId, String correctOptionId, String explanation,
                             List<String> feedback) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record QuestionView(int index, String type, String prompt, String word, String videoUrl, String videoThumb,
                               String description, Long targetSignId, List<OptionView> options, AnswerView answer) {}

    public record Summary(BigDecimal score, int gradedQuestions, int correctAnswers, int ungradedQuestions) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record QuizView(UUID id, Long topicId, String createdAt, String completedAt,
                           List<QuestionView> questions, Summary summary) {}
}
