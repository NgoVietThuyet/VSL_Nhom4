package com.example.demo.service;

import com.example.demo.dto.request.user.ChangePasswordRequest;
import com.example.demo.dto.response.user.UserResponse;
import com.example.demo.entities.User;
import com.example.demo.mapper.UserMapper;
import com.example.demo.repository.LearningProgressRepository;
import com.example.demo.repository.QuizAttemptRepository;
import com.example.demo.repository.SignRepository;
import com.example.demo.repository.UserRepository;
import com.example.demo.shared.exception.AppException;
import com.example.demo.shared.exception.BadRequestException;
import com.example.demo.shared.exception.ErrorCode;
import com.example.demo.shared.minio.MinioService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.util.*;

/** Hồ sơ của học viên đang đăng nhập: ảnh đại diện, mật khẩu, huy hiệu. */
@Service
@RequiredArgsConstructor
public class ProfileService {

    static final long MAX_AVATAR_BYTES = 5L * 1024 * 1024;
    private static final Set<String> AVATAR_TYPES = Set.of("image/jpeg", "image/png", "image/webp", "image/gif");

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final MinioService minioService;
    private final LearningProgressRepository progressRepository;
    private final SignRepository signRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final LearningStreakService learningStreakService;
    private final LearnerRewardService learnerRewardService;

    public User requireUser(String email) {
        if (email == null || email.isBlank()) throw new AppException(ErrorCode.UNAUTHENTICATED);
        return userRepository.findByEmail(email).orElseThrow(() -> new AppException(ErrorCode.UNAUTHENTICATED));
    }

    @Transactional
    public UserResponse updateAvatar(String email, MultipartFile file) {
        User user = requireUser(email);
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Chưa chọn ảnh");
        }
        String type = file.getContentType() != null ? file.getContentType().toLowerCase() : "";
        if (!AVATAR_TYPES.contains(type)) {
            throw new BadRequestException("Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF");
        }
        if (file.getSize() > MAX_AVATAR_BYTES) {
            throw new BadRequestException("Ảnh tối đa 5MB");
        }

        String oldUrl = user.getAvatarUrl();
        String url = minioService.uploadFile(file, "avatars/" + user.getUserId());
        user.setAvatarUrl(url);
        userRepository.save(user);
        // Ảnh cũ do hệ thống lưu thì xóa; ảnh ngoài (VD: link Unsplash trong dữ liệu mẫu) được bỏ qua
        if (oldUrl != null && !oldUrl.equals(url)) minioService.deleteByUrlQuietly(oldUrl);
        return withLiveStreak(userMapper.toUserResponse(user));
    }

    @Transactional
    public void changePassword(String email, ChangePasswordRequest request) {
        User user = requireUser(email);
        // Trả 400 (không phải 401) để app không hiểu nhầm là phiên đăng nhập hết hạn
        if (request.getCurrentPassword() == null || !request.getCurrentPassword().equals(user.getPasswordHash())) {
            throw new BadRequestException("Mật khẩu hiện tại không đúng");
        }
        if (request.getNewPassword().equals(request.getCurrentPassword())) {
            throw new BadRequestException("Mật khẩu mới phải khác mật khẩu hiện tại");
        }
        // Cùng cách lưu với đăng ký/đăng nhập hiện tại của hệ thống
        user.setPasswordHash(request.getNewPassword());
        userRepository.save(user);
    }

    /** Thay streak lưu sẵn bằng chuỗi ngày học tính từ hoạt động thực tế. */
    public UserResponse withLiveStreak(UserResponse res) {
        if (res != null && res.getUserId() != null) {
            res.setStreakDays(learningStreakService.currentStreak(res.getUserId()));
        }
        return res;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> achievements(String email) {
        User user = requireUser(email);
        Long userId = user.getUserId();

        long mastered = progressRepository.countByUser_UserIdAndStatus(userId, "mastered");
        int streak = learningStreakService.currentStreak(userId);
        long quizzesPassed = quizAttemptRepository.countPassedQuizzes(userId);
        int level = user.getLevel() != null ? user.getLevel() : 1;

        // Đã thuộc hết ký hiệu của ít nhất 1 chủ đề
        Map<Long, Long> activeByTopic = new HashMap<>();
        for (Object[] r : signRepository.countActiveByTopic()) activeByTopic.put((Long) r[0], (Long) r[1]);
        long completedTopics = 0;
        for (Object[] r : progressRepository.countMasteredByTopic(userId)) {
            Long total = activeByTopic.get((Long) r[0]);
            if (total != null && total > 0 && (Long) r[1] >= total) completedTopics++;
        }

        List<Map<String, Object>> badges = new ArrayList<>();
        badges.add(badge("first_sign", "Bước đầu tiên", "Thuộc ký hiệu đầu tiên", "front-hand", mastered, 1));
        badges.add(badge("signs_10", "Chăm chỉ", "Thuộc 10 ký hiệu", "school", mastered, 10));
        badges.add(badge("topic_done", "Hoàn thành chủ đề", "Thuộc hết ký hiệu của một chủ đề", "workspace-premium", completedTopics, 1));
        badges.add(badge("streak_3", "Lửa nhỏ", "Học 3 ngày liên tiếp", "local-fire-department", streak, 3));
        badges.add(badge("streak_7", "Bền bỉ", "Học 7 ngày liên tiếp", "whatshot", streak, 7));
        badges.add(badge("quiz_pass_1", "Qua cửa đầu tiên", "Đạt một bộ đề Quiz", "task-alt", quizzesPassed, 1));
        badges.add(badge("quiz_pass_5", "Nhà vô địch Quiz", "Đạt 5 bộ đề Quiz khác nhau", "emoji-events", quizzesPassed, 5));
        badges.add(badge("level_5", "Người kết nối", "Đạt cấp độ 5", "military-tech", level, 5));

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("earnedCount", badges.stream().filter(b -> Boolean.TRUE.equals(b.get("earned"))).count());
        res.put("totalCount", badges.size());
        res.put("badges", badges);
        res.put("stats", Map.of(
                "masteredSigns", mastered,
                "streakDays", streak,
                "quizzesPassed", quizzesPassed,
                "completedTopics", completedTopics,
                "level", level));
        // Mốc XP lên cấp, danh hiệu và hạng: tính ở Backend theo cấu hình hệ thống
        res.put("levelProgress", learnerRewardService.levelProgress(user));
        return res;
    }

    private static Map<String, Object> badge(String code, String title, String desc, String icon, long current, long target) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", code);
        m.put("title", title);
        m.put("description", desc);
        m.put("icon", icon);
        m.put("current", Math.min(current, target));
        m.put("target", target);
        m.put("earned", current >= target);
        return m;
    }
}
