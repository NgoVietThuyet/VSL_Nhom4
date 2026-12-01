package com.example.demo.recognition;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.http.MediaType;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.time.Duration;
import java.util.Map;
import java.util.Set;

@Component
public class AiInferenceClient {
    private final RestClient client;
    public AiInferenceClient(@Value("${smr.ai.url:http://127.0.0.1:8001}") String url,
            @Value("${smr.ai.key:}") String key) {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(3));
        factory.setReadTimeout(Duration.ofSeconds(15));
        client = RestClient.builder().baseUrl(url).defaultHeader("X-AI-Key", key).requestFactory(factory).build();
    }
    public Map<?, ?> capabilities() {
        try { return client.get().uri("/capabilities").retrieve().body(Map.class); }
        catch (RestClientException ex) { throw unavailable(); }
    }
    public RecognitionResult predict(byte[] bytes, Long targetId) {
        var body = new MultipartBodyBuilder();
        body.part("image", bytes).filename("capture.jpg").contentType(MediaType.APPLICATION_OCTET_STREAM);
        if (targetId != null) body.part("targetSignId", targetId.toString());
        try {
            var result = client.post().uri("/predict").contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body.build()).retrieve().body(RecognitionResult.class);
            Set<String> statuses = Set.of("recognized", "unknown", "no_hand", "poor_quality", "unsupported",
                    "model_unavailable", "landmarker_unavailable");
            if (result == null || result.status() == null || !statuses.contains(result.status())
                || result.feedback() == null || result.landmarks() == null
                || (!result.landmarks().isEmpty() && result.landmarks().size()!=21)
                || result.landmarks().stream().anyMatch(p -> p==null || p.size()!=3 || p.stream().anyMatch(v -> v==null || !Double.isFinite(v)))
                || (result.confidence() != null && (!Double.isFinite(result.confidence()) || result.confidence()<0 || result.confidence()>1))
                || (result.passed() != null && (!"recognized".equals(result.status()) || result.modelVersion()==null || result.rubricVersion()==null))
                || ("recognized".equals(result.status()) && result.predictedSignId()==null)
                || (Boolean.TRUE.equals(result.passed()) && !java.util.Objects.equals(targetId,result.predictedSignId()))) throw unavailable();
            return result;
        } catch (RestClientException ex) { throw unavailable(); }
    }
    private ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Dịch vụ nhận diện chưa sẵn sàng. Vui lòng thử lại.");
    }
}
