package com.example.demo.service;

import com.example.demo.entities.User;
import com.example.demo.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Thưởng cho học viên sau mỗi hoạt động học: cộng XP, lên cấp và đồng bộ chuỗi ngày học
 * (users.streak_days) từ hoạt động thực tế để màn hình Home/Hồ sơ hiển thị đúng.
 */
@Service
@RequiredArgsConstructor
public class LearnerRewardService {

    /** XP khi lần đầu đánh dấu thuộc một ký hiệu. */
    public static final int XP_SIGN_MASTERED = 25;
    /** XP cho mỗi câu đúng vượt kỷ lục cũ của học viên trong một bộ đề. */
    public static final int XP_PER_QUIZ_CORRECT = 5;
    /** Mỗi cấp cần level * XP_PER_LEVEL XP (cùng công thức với màn hình Hồ sơ). */
    public static final int XP_PER_LEVEL = 500;

    private final UserRepository userRepository;
    private final LearningStreakService learningStreakService;

    /**
     * Gọi sau khi đã lưu hoạt động học (progress / quiz attempt) trong cùng transaction.
     * @return { xpGained, xp, level, leveledUp, streakDays }
     */
    @Transactional
    public Map<String, Object> reward(User user, int xpGained) {
        int gained = Math.max(0, xpGained);
        int level = user.getLevel() != null && user.getLevel() > 0 ? user.getLevel() : 1;
        int xp = (user.getXp() != null ? user.getXp() : 0) + gained;
        boolean leveledUp = false;
        // Chỉ xét lên cấp khi thực sự nhận XP (hoạt động 0 XP không làm đổi cấp)
        while (gained > 0 && xp >= level * XP_PER_LEVEL) {
            level++;
            leveledUp = true;
        }
        user.setXp(xp);
        user.setLevel(level);
        user.setStreakDays(learningStreakService.currentStreak(user.getUserId()));
        userRepository.save(user);

        Map<String, Object> r = new LinkedHashMap<>();
        r.put("xpGained", gained);
        r.put("xp", xp);
        r.put("level", level);
        r.put("leveledUp", leveledUp);
        r.put("streakDays", user.getStreakDays());
        return r;
    }
}
