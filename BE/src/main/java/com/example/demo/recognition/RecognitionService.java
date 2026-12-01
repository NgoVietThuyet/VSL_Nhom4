package com.example.demo.recognition;

import com.example.demo.repository.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Service @RequiredArgsConstructor
public class RecognitionService {
    private final AiInferenceClient ai;
    private final PracticeSessionRepository sessions;
    private final UserRepository users;
    private final SignRepository signs;
    private final ObjectMapper json;
    private Long userId(String email) {
        return users.findByEmail(email).filter(u -> !Boolean.FALSE.equals(u.getStatus()))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED)).getUserId();
    }
    public Map<?, ?> capabilities() { return ai.capabilities(); }
    public RecognitionResult predict(MultipartFile image) { return ai.predict(bytes(image), null); }
    @Transactional
    public PracticeSession create(String email, Long signId) {
        Long uid = userId(email);
        signs.findById(signId).filter(s -> Boolean.TRUE.equals(s.getIsActive()))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy ký hiệu"));
        var session = new PracticeSession();
        session.setId(UUID.randomUUID()); session.setUserId(uid); session.setTargetSignId(signId);
        session.setCreatedAt(Instant.now());
        return sessions.save(session);
    }
    @Transactional(readOnly=true)
    public PracticeSession get(String email, UUID id) {
        return sessions.findByIdAndUserId(id, userId(email))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phiên luyện"));
    }
    @Transactional
    public RecognitionResult evaluate(String email, UUID id, UUID attemptId, MultipartFile image) {
        var session = sessions.findOwnedForUpdate(id, userId(email))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phiên luyện"));
        try {
            if (session.getResultJson() != null) {
                if (!attemptId.equals(session.getClientAttemptId()))
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Phiên đã đánh giá; hãy tạo phiên mới");
                return json.readValue(session.getResultJson(), RecognitionResult.class);
            }
            if (session.getCreatedAt().isBefore(Instant.now().minusSeconds(1800)))
                throw new ResponseStatusException(HttpStatus.GONE, "Phiên luyện đã hết hạn");
            var result = ai.predict(bytes(image), session.getTargetSignId());
            // Persist diagnostic results only. No XP/mastery until validated model/rubric acceptance.
            session.setResultJson(json.writeValueAsString(result));
            session.setClientAttemptId(attemptId); session.setEvaluatedAt(Instant.now());
            sessions.save(session);
            return result;
        } catch (IOException ex) { throw new IllegalStateException("Không đọc được kết quả phiên luyện", ex); }
    }
    private byte[] bytes(MultipartFile image) {
        if (image.isEmpty() || image.getSize()>5*1024*1024)
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Ảnh phải nhỏ hơn 5 MB");
        try { return image.getBytes(); }
        catch (IOException ex) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Không đọc được ảnh"); }
    }
}
