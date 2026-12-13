package com.example.demo.controller.admin;

import com.example.demo.dto.request.quiz.QuizUpsertRequest;
import com.example.demo.entities.QuizAttempt;
import com.example.demo.entities.Sign;
import com.example.demo.repository.QuizAttemptRepository;
import com.example.demo.repository.QuizRepository;
import com.example.demo.service.QuizSetService;
import com.example.demo.repository.SignRepository;
import com.example.demo.repository.TopicRepository;
import com.example.demo.shared.response.CommonResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1/admin/quiz")
@RequiredArgsConstructor
@Transactional(readOnly = true)
@Tag(name = "Admin Quiz", description = "Quản lý bài kiểm tra trắc nghiệm (Module 5)")
public class AdminQuizController {

    private final QuizAttemptRepository quizAttemptRepository;
    private final TopicRepository topicRepository;
    private final SignRepository signRepository;
    private final QuizRepository quizRepository;
    private final QuizSetService quizService;

    // ─────────────────────── Bộ đề Quiz (CRUD) ───────────────────────

    @GetMapping("/quizzes")
    @Operation(summary = "Danh sách bộ đề kèm số lượt làm và điểm trung bình")
    public ResponseEntity<CommonResponse<List<Map<String, Object>>>> listQuizzes() {
        return ResponseEntity.ok(CommonResponse.success(quizService.listForAdmin(), "Lấy danh sách bộ đề thành công"));
    }

    @GetMapping("/quizzes/{id}")
    @Operation(summary = "Chi tiết bộ đề kèm đáp án đúng")
    public ResponseEntity<CommonResponse<Map<String, Object>>> getQuiz(@PathVariable Long id) {
        return ResponseEntity.ok(CommonResponse.success(quizService.getForAdmin(id), "Lấy bộ đề thành công"));
    }

    @PostMapping("/quizzes")
    @Transactional
    @Operation(summary = "Tạo bộ đề mới cùng toàn bộ câu hỏi")
    public ResponseEntity<CommonResponse<Map<String, Object>>> createQuiz(@RequestBody QuizUpsertRequest req) {
        return ResponseEntity.ok(CommonResponse.success(quizService.create(req), "Tạo bộ đề thành công"));
    }

    @PutMapping("/quizzes/{id}")
    @Transactional
    @Operation(summary = "Cập nhật bộ đề (thay toàn bộ câu hỏi)")
    public ResponseEntity<CommonResponse<Map<String, Object>>> updateQuiz(@PathVariable Long id,
                                                                         @RequestBody QuizUpsertRequest req) {
        return ResponseEntity.ok(CommonResponse.success(quizService.update(id, req), "Cập nhật bộ đề thành công"));
    }

    @PatchMapping("/quizzes/{id}/publish")
    @Transactional
    @Operation(summary = "Bật/tắt xuất bản bộ đề cho học viên")
    public ResponseEntity<CommonResponse<Map<String, Object>>> togglePublish(@PathVariable Long id) {
        return ResponseEntity.ok(CommonResponse.success(quizService.togglePublish(id), "Cập nhật trạng thái thành công"));
    }

    @DeleteMapping("/quizzes/{id}")
    @Transactional
    @Operation(summary = "Xóa bộ đề (lượt làm bài cũ vẫn giữ)")
    public ResponseEntity<CommonResponse<Void>> deleteQuiz(@PathVariable Long id) {
        quizService.delete(id);
        return ResponseEntity.ok(CommonResponse.success(null, "Xóa bộ đề thành công"));
    }

    @GetMapping("/quizzes/generate")
    @Operation(summary = "Sinh bản nháp câu hỏi từ ký hiệu của chủ đề (chưa lưu)")
    public ResponseEntity<CommonResponse<Map<String, Object>>> generateDraft(
            @RequestParam(required = false) Long topicId,
            @RequestParam(defaultValue = "5") int count
    ) {
        return ResponseEntity.ok(CommonResponse.success(quizService.generateDraft(topicId, count), "Sinh câu hỏi thành công"));
    }

    @GetMapping("/sign-options")
    @Operation(summary = "Danh sách ký hiệu gọn để chọn minh họa câu hỏi")
    public ResponseEntity<CommonResponse<List<Map<String, Object>>>> signOptions(
            @RequestParam(required = false) Long topicId
    ) {
        return ResponseEntity.ok(CommonResponse.success(quizService.signOptions(topicId), "Lấy ký hiệu thành công"));
    }

    @GetMapping("/overview")
    @Operation(summary = "Lấy chỉ số tổng quan về bài kiểm tra Quiz")
    public ResponseEntity<CommonResponse<Map<String, Object>>> getOverview() {
        long totalAttempts = quizAttemptRepository.count();
        BigDecimal avgScore = quizAttemptRepository.averageScore();
        if (avgScore == null) {
            avgScore = BigDecimal.ZERO;
        } else {
            avgScore = avgScore.setScale(1, RoundingMode.HALF_UP);
        }

        int defaultPassScore = quizService.defaultPassScore();
        long passedAttempts = quizAttemptRepository.countPassedAttempts(BigDecimal.valueOf(defaultPassScore));
        double passRate = totalAttempts > 0 ? ((double) passedAttempts * 100.0 / totalAttempts) : 0.0;
        BigDecimal passRateBd = BigDecimal.valueOf(passRate).setScale(1, RoundingMode.HALF_UP);

        long totalQuestionPool = signRepository.countByIsActive(true);

        Map<String, Object> map = new HashMap<>();
        map.put("totalQuizzes", quizRepository.count());
        map.put("publishedQuizzes", quizRepository.countByIsPublished(true));
        map.put("totalAttempts", totalAttempts);
        map.put("averageScore", avgScore);
        map.put("passRate", passRateBd);
        map.put("totalQuestionPool", totalQuestionPool);
        map.put("defaultPassScore", defaultPassScore);

        return ResponseEntity.ok(CommonResponse.success(map, "Lấy tổng quan Quiz thành công"));
    }

    @GetMapping("/questions")
    @Operation(summary = "Lấy danh sách câu hỏi trắc nghiệm được sinh từ các ký hiệu trong hệ thống")
    public ResponseEntity<CommonResponse<List<Map<String, Object>>>> getQuestions(
            @RequestParam(required = false) Long topicId
    ) {
        List<Sign> signs = topicId != null
                ? signRepository.findByTopic_TopicIdAndIsActive(topicId, true)
                : signRepository.findAll().stream().filter(s -> Boolean.TRUE.equals(s.getIsActive())).collect(Collectors.toList());

        List<Sign> allActive = signRepository.findAll().stream().filter(s -> Boolean.TRUE.equals(s.getIsActive())).collect(Collectors.toList());

        List<Map<String, Object>> questions = new ArrayList<>();
        int qId = 1;
        for (Sign s : signs) {
            String topicName = s.getTopic() != null ? s.getTopic().getName() : "VSL";
            String question = "Cử chỉ của ký hiệu \"" + s.getNameVi() + "\" trong từ điển VSL mô tả ý nghĩa nào?";

            List<String> distractors = allActive.stream()
                    .filter(other -> !other.getSignId().equals(s.getSignId()))
                    .map(Sign::getNameVi)
                    .distinct()
                    .collect(Collectors.toList());
            Collections.shuffle(distractors);

            List<String> options = new ArrayList<>();
            options.add(s.getNameVi());
            for (int i = 0; i < Math.min(3, distractors.size()); i++) {
                options.add(distractors.get(i));
            }
            Collections.shuffle(options);

            List<String> labeledOptions = new ArrayList<>();
            String correctAnswer = "";
            char label = 'A';
            for (String opt : options) {
                String fullOpt = label + ". " + opt;
                labeledOptions.add(fullOpt);
                if (opt.equals(s.getNameVi())) {
                    correctAnswer = fullOpt;
                }
                label++;
            }

            Map<String, Object> qMap = new HashMap<>();
            qMap.put("id", qId++);
            qMap.put("signId", s.getSignId());
            qMap.put("topicName", topicName);
            qMap.put("question", question);
            qMap.put("options", labeledOptions);
            qMap.put("correctAnswer", correctAnswer);
            qMap.put("explanation", s.getDescription() != null && !s.getDescription().isBlank()
                    ? s.getDescription()
                    : "Đây là ký hiệu chuẩn trong chủ đề " + topicName + ".");

            questions.add(qMap);
            if (questions.size() >= 20) break;
        }

        return ResponseEntity.ok(CommonResponse.success(questions, "Lấy danh sách câu hỏi thành công"));
    }

    @GetMapping("/attempts")
    @Operation(summary = "Lấy danh sách các lượt làm bài kiểm tra gần nhất")
    public ResponseEntity<CommonResponse<List<Map<String, Object>>>> listAttempts(
            @RequestParam(required = false) Long topicId,
            @RequestParam(required = false) Long userId
    ) {
        List<QuizAttempt> attempts = quizAttemptRepository.findTop50ByOrderByStartedAtDesc();

        if (topicId != null) {
            attempts = attempts.stream()
                    .filter(a -> a.getTopic() != null && a.getTopic().getTopicId().equals(topicId))
                    .collect(Collectors.toList());
        }

        if (userId != null) {
            attempts = attempts.stream()
                    .filter(a -> a.getUser() != null && a.getUser().getUserId().equals(userId))
                    .collect(Collectors.toList());
        }

        int defaultPassScore = quizService.defaultPassScore();
        List<Map<String, Object>> res = attempts.stream().map(a -> {
            Map<String, Object> map = new HashMap<>();
            int passScore = a.getQuiz() != null ? a.getQuiz().getPassScore() : defaultPassScore;
            map.put("attemptId", a.getAttemptId());
            map.put("score", a.getScore());
            map.put("passScore", passScore);
            map.put("passed", a.getScore() != null && a.getScore().compareTo(BigDecimal.valueOf(passScore)) >= 0);
            map.put("totalQuestions", a.getTotalQuestions());
            map.put("correctAnswers", a.getCorrectAnswers());
            map.put("startedAt", a.getStartedAt());
            map.put("completedAt", a.getCompletedAt());
            if (a.getUser() != null) {
                map.put("userId", a.getUser().getUserId());
                map.put("userName", a.getUser().getFullName());
                map.put("userAvatar", a.getUser().getAvatarUrl());
                map.put("userEmail", a.getUser().getEmail());
            }
            if (a.getQuiz() != null) {
                map.put("quizId", a.getQuiz().getQuizId());
                map.put("quizTitle", a.getQuiz().getTitle());
            }
            if (a.getTopic() != null) {
                map.put("topicId", a.getTopic().getTopicId());
                map.put("topicName", a.getTopic().getName());
                map.put("topicEmoji", a.getTopic().getEmoji());
            }
            return map;
        }).collect(Collectors.toList());

        return ResponseEntity.ok(CommonResponse.success(res, "Lấy danh sách lượt thi thành công"));
    }
}
