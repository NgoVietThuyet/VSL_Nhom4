package com.example.demo.recognition;

import com.example.demo.shared.response.CommonResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.util.Map;
import java.util.UUID;

@RestController @RequestMapping("/api/v1") @RequiredArgsConstructor
public class RecognitionController {
    private final RecognitionService service;
    public record CreateRequest(@NotNull @Positive Long targetSignId) {}
    @GetMapping("/recognition/capabilities")
    public CommonResponse<Map<?, ?>> capabilities() { return CommonResponse.success(service.capabilities()); }
    @PostMapping(value="/recognition/predict", consumes="multipart/form-data")
    public CommonResponse<RecognitionResult> predict(@RequestPart("image") MultipartFile image) {
        return CommonResponse.success(service.predict(image));
    }
    @PostMapping("/practice-sessions")
    public CommonResponse<PracticeSession> create(Authentication auth, @Valid @RequestBody CreateRequest request) {
        return CommonResponse.success(service.create(auth.getName(), request.targetSignId()));
    }
    @GetMapping("/practice-sessions/{id}")
    public CommonResponse<PracticeSession> get(Authentication auth, @PathVariable UUID id) {
        return CommonResponse.success(service.get(auth.getName(),id));
    }
    @PostMapping(value="/practice-sessions/{id}/evaluate", consumes="multipart/form-data")
    public CommonResponse<RecognitionResult> evaluate(Authentication auth, @PathVariable UUID id,
            @RequestParam UUID clientAttemptId, @RequestPart("image") MultipartFile image) {
        return CommonResponse.success(service.evaluate(auth.getName(),id,clientAttemptId,image));
    }
}
