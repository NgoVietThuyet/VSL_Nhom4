package com.example.demo.quiz;

import com.example.demo.dto.response.quiz.QuizAttemptResponse;
import com.example.demo.quiz.QuizModels.*;
import com.example.demo.shared.response.CommonResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/quizzes")
@RequiredArgsConstructor
public class QuizController {
    private final QuizService service;

    @PostMapping
    public CommonResponse<QuizView> create(Authentication auth, @RequestBody(required = false) QuizRequest request) {
        return CommonResponse.success(service.create(auth.getName(), request));
    }

    @GetMapping("/history")
    public CommonResponse<List<QuizAttemptResponse>> history(Authentication auth) {
        return CommonResponse.success(service.history(auth.getName()));
    }

    @GetMapping("/{id}")
    public CommonResponse<QuizView> get(Authentication auth, @PathVariable UUID id) {
        return CommonResponse.success(service.get(auth.getName(), id));
    }

    @PostMapping("/{id}/questions/{index}/answer")
    public CommonResponse<AnswerView> answer(Authentication auth, @PathVariable UUID id, @PathVariable int index,
                                             @RequestBody(required = false) AnswerRequest request) {
        return CommonResponse.success(service.answer(auth.getName(), id, index, request));
    }

    @PostMapping("/{id}/complete")
    public CommonResponse<QuizView> complete(Authentication auth, @PathVariable UUID id) {
        return CommonResponse.success(service.complete(auth.getName(), id));
    }
}
