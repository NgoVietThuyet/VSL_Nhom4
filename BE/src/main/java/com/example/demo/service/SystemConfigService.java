package com.example.demo.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

/**
 * Tham số cấu hình hệ thống dùng chung giữa trang Admin và logic chấm điểm / thưởng XP.
 * Lưu ở bảng system_configs (migration V20261203); khoá chưa được Admin đổi dùng giá trị mặc định.
 * Mặc định khớp với mức Backend đang áp dụng trước khi có cấu hình, để bật tính năng không làm đổi hành vi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SystemConfigService {

    public static final String AI_CONFIDENCE_THRESHOLD = "aiConfidenceThreshold";
    public static final String FRAMES_PER_PREDICTION = "framesPerPrediction";
    /** XP khi lần đầu thuộc một ký hiệu. */
    public static final String XP_PER_MASTERY = "xpPerMastery";
    /** XP cho mỗi câu đúng vượt kỷ lục cũ của học viên trong một bộ đề. */
    public static final String XP_PER_QUIZ_CORRECT = "xpPerQuizCorrect";
    /** Cấp N cần N * xpPerLevel XP để lên cấp N + 1. */
    public static final String XP_PER_LEVEL = "xpPerLevel";
    /** Điểm đạt (thang 100) của bộ đề mới và của Quiz ngẫu nhiên. */
    public static final String QUIZ_PASS_SCORE = "quizPassScore";

    /** Khoá đang được logic Backend đọc thật sự. Hai khoá AI chờ dịch vụ nhận diện hoàn thiện. */
    private static final Set<String> APPLIED_KEYS = Set.of(XP_PER_MASTERY, XP_PER_QUIZ_CORRECT, XP_PER_LEVEL, QUIZ_PASS_SCORE);

    private record Rule(Number defaultValue, double min, double max, boolean decimal) {}

    private static final Map<String, Rule> RULES;

    static {
        Map<String, Rule> r = new LinkedHashMap<>();
        r.put(AI_CONFIDENCE_THRESHOLD, new Rule(0.85, 0, 1, true));
        r.put(FRAMES_PER_PREDICTION, new Rule(30, 1, 120, false));
        r.put(XP_PER_MASTERY, new Rule(25, 0, 1000, false));
        r.put(XP_PER_QUIZ_CORRECT, new Rule(5, 0, 1000, false));
        r.put(XP_PER_LEVEL, new Rule(500, 1, 100000, false));
        r.put(QUIZ_PASS_SCORE, new Rule(80, 0, 100, false));
        RULES = Collections.unmodifiableMap(r);
    }

    private final JdbcTemplate jdbc;

    /** Bộ nhớ đệm giá trị đã đọc từ DB; null = cần đọc lại. */
    private volatile Map<String, Number> cache;

    /** Giá trị hiện tại kèm danh sách khoá đang được áp dụng (để trang Admin hiển thị đúng). */
    public Map<String, Object> snapshot() {
        Map<String, Number> values = values();
        Map<String, Object> map = new LinkedHashMap<>();
        RULES.keySet().forEach(k -> map.put(k, values.get(k)));
        map.put("appliedKeys", new ArrayList<>(APPLIED_KEYS));
        return map;
    }

    /** Cập nhật và lưu các khoá đã biết; bỏ qua khoá lạ hoặc giá trị không phải số / ngoài khoảng cho phép. */
    @Transactional
    public Map<String, Object> update(Map<String, Object> changes) {
        if (changes != null) {
            changes.forEach((key, raw) -> {
                Rule rule = RULES.get(key);
                if (rule == null || !(raw instanceof Number n)) return;
                double v = n.doubleValue();
                if (Double.isNaN(v) || v < rule.min() || v > rule.max()) return;
                BigDecimal stored = rule.decimal() ? BigDecimal.valueOf(v) : BigDecimal.valueOf(Math.round(v));
                jdbc.update("INSERT INTO system_configs (config_key, config_value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)"
                        + " ON CONFLICT (config_key) DO UPDATE SET config_value = EXCLUDED.config_value,"
                        + " updated_at = CURRENT_TIMESTAMP", key, stored);
            });
            cache = null;
        }
        return snapshot();
    }

    public int getInt(String key) {
        Number n = values().get(key);
        return n != null ? n.intValue() : 0;
    }

    private Map<String, Number> values() {
        Map<String, Number> current = cache;
        if (current != null) return current;

        Map<String, Number> loaded = new LinkedHashMap<>();
        RULES.forEach((k, rule) -> loaded.put(k, rule.defaultValue()));
        try {
            jdbc.query("SELECT config_key, config_value FROM system_configs", rs -> {
                Rule rule = RULES.get(rs.getString(1));
                BigDecimal value = rs.getBigDecimal(2);
                if (rule != null && value != null) {
                    loaded.put(rs.getString(1), rule.decimal() ? value.doubleValue() : value.intValue());
                }
            });
        } catch (DataAccessException ex) {
            // Bảng chưa được tạo (Flyway đang tắt): dùng mặc định, lần sau đọc lại
            log.warn("Không đọc được bảng system_configs, dùng giá trị mặc định: {}", ex.getMessage());
            return Collections.unmodifiableMap(loaded);
        }
        Map<String, Number> result = Collections.unmodifiableMap(loaded);
        cache = result;
        return result;
    }
}
