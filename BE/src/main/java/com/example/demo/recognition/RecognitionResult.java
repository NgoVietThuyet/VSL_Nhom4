package com.example.demo.recognition;

import java.util.List;

public record RecognitionResult(String status, Long predictedSignId, String predictedLabel, Double confidence,
        Double qualityScore, Boolean passed, List<Feedback> feedback, List<List<Double>> landmarks,
        String modelVersion, String rubricVersion) {
    public record Feedback(String code, String message, List<Integer> landmarkIds) {}
}
