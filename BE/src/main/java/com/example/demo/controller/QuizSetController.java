package com.example.demo.controller;

import com.example.demo.dto.request.quiz.QuizAnswerRequest;
import com.example.demo.service.QuizSetService;
import com.example.demo.shared.response.CommonResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/quiz-sets")
@RequiredArgsConstructor
@Tag(name = "Quiz Sets", description = "Học viên làm các bộ đề Quiz do admin tạo")
public class QuizSetController {

    private final QuizSetService quizService;

    private static String emailOf(Authentication authentication) {
        return authentication != null && authentication.isAuthenticated()
                && !(authentication instanceof AnonymousAuthenticationToken) ? authentication.getName() : null;
    }

    @GetMapping
    @Operation(summary = "Danh sách bộ đề đã xuất bản (kèm điểm cao nhất của tôi nếu đã đăng nhập)")
    public ResponseEntity<CommonResponse<List<Map<String, Object>>>> list(Authentication authentication) {
        return ResponseEntity.ok(CommonResponse.success(
                quizService.listPublished(emailOf(authentication)), "Lấy danh sách quiz thành công"));
    }

    @GetMapping("/history")
    @Operation(summary = "Lịch sử làm bộ đề của tôi (30 lượt gần nhất, cần đăng nhập)")
    public ResponseEntity<CommonResponse<List<Map<String, Object>>>> history(Authentication authentication) {
        return ResponseEntity.ok(CommonResponse.success(
                quizService.myHistory(emailOf(authentication)), "Lấy lịch sử làm bài thành công"));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Lấy đề (không kèm đáp án đúng)")
    public ResponseEntity<CommonResponse<Map<String, Object>>> get(@PathVariable Long id) {
        return ResponseEntity.ok(CommonResponse.success(quizService.getForLearner(id), "Lấy đề quiz thành công"));
    }

    @PostMapping("/{id}/questions/{questionId}/check")
    @Operation(summary = "Kiểm tra một câu trả lời (không lưu) để hiện phản hồi ngay")
    public ResponseEntity<CommonResponse<Map<String, Object>>> check(@PathVariable Long id,
                                                                    @PathVariable Long questionId,
                                                                    @RequestBody QuizAnswerRequest.Answer answer) {
        return ResponseEntity.ok(CommonResponse.success(
                quizService.checkAnswer(id, questionId, answer.getOptionId()), "Kiểm tra đáp án thành công"));
    }

    @PostMapping("/{id}/submit")
    @Operation(summary = "Nộp bài; BE chấm điểm, lưu lượt làm bài nếu đã đăng nhập")
    public ResponseEntity<CommonResponse<Map<String, Object>>> submit(@PathVariable Long id,
                                                                     @RequestBody QuizAnswerRequest req,
                                                                     Authentication authentication) {
        String email = authentication != null && authentication.isAuthenticated()
                && !(authentication instanceof AnonymousAuthenticationToken) ? authentication.getName() : null;
        return ResponseEntity.ok(CommonResponse.success(quizService.submit(id, req, email), "Nộp bài thành công"));
    }
}
