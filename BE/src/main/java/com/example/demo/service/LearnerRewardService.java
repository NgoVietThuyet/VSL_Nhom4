package com.example.demo.service;

import com.example.demo.entities.User;
import com.example.demo.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Thưởng cho học viên sau mỗi hoạt động học: cộng XP, lên cấp và đồng bộ chuỗi ngày học
 * (users.streak_days) từ hoạt động thực tế để màn hình Home/Hồ sơ hiển thị đúng.
 * Mức XP lấy từ cấu hình hệ thống (Admin > Hệ thống), không cố định trong code.
 */
@Service
@RequiredArgsConstructor
public class LearnerRewardService {

    /** Hạng theo cấp độ, xếp từ cao xuống thấp; mục cuối là mặc định. */
    private record Rank(int minLevel, String code, String name) {}

    private static final List<Rank> RANKS = List.of(
            new Rank(20, "diamond", "Kim Cương"),
            new Rank(10, "gold", "Vàng"),
            new Rank(5, "silver", "Bạc"),
            new Rank(1, "bronze", "Đồng"));

    private final UserRepository userRepository;
    private final LearningStreakService learningStreakService;
    private final SystemConfigService systemConfigService;

    /** XP khi lần đầu đánh dấu thuộc một ký hiệu. */
    public int xpForSignMastered() {
        return systemConfigService.getInt(SystemConfigService.XP_PER_MASTERY);
    }

    /** XP cho mỗi câu đúng vượt kỷ lục cũ của học viên trong một bộ đề. */
    public int xpPerQuizCorrect() {
        return systemConfigService.getInt(SystemConfigService.XP_PER_QUIZ_CORRECT);
    }

    /** Mỗi cấp N cần N * xpPerLevel XP để lên cấp N + 1. */
    public int xpPerLevel() {
        return Math.max(1, systemConfigService.getInt(SystemConfigService.XP_PER_LEVEL));
    }

    /**
     * Gọi sau khi đã lưu hoạt động học (progress / quiz attempt) trong cùng transaction.
     * @return { xpGained, xp, level, leveledUp, streakDays }
     */
    @Transactional
    public Map<String, Object> reward(User user, int xpGained) {
        int gained = Math.max(0, xpGained);
        int perLevel = xpPerLevel();
        int level = levelOf(user);
        int xp = (user.getXp() != null ? user.getXp() : 0) + gained;
        boolean leveledUp = false;
        // Chỉ xét lên cấp khi thực sự nhận XP (hoạt động 0 XP không làm đổi cấp)
        while (gained > 0 && xp >= level * perLevel) {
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

    /** Tiến độ cấp độ để màn Hồ sơ hiển thị: { level, xp, nextLevelXp, levelTitle, rankCode, rankName }. */
    public Map<String, Object> levelProgress(User user) {
        int level = levelOf(user);
        Rank rank = rankOf(level);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("level", level);
        m.put("xp", user.getXp() != null ? user.getXp() : 0);
        m.put("nextLevelXp", level * xpPerLevel());
        m.put("levelTitle", levelTitle(level));
        m.put("rankCode", rank.code());
        m.put("rankName", rank.name());
        return m;
    }

    /** Danh hiệu cấp độ, dùng chung thang với cấp độ chủ đề. */
    public static String levelTitle(Integer level) {
        int lv = level != null ? level : 1;
        if (lv <= 1) return "Nhập môn";
        if (lv == 2) return "Cơ bản";
        if (lv == 3) return "Trung cấp";
        return "Nâng cao";
    }

    private static Rank rankOf(int level) {
        return RANKS.stream().filter(r -> level >= r.minLevel()).findFirst().orElse(RANKS.get(RANKS.size() - 1));
    }

    private static int levelOf(User user) {
        return user.getLevel() != null && user.getLevel() > 0 ? user.getLevel() : 1;
    }
}
