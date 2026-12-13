package com.example.demo.service;

import com.example.demo.entities.User;
import com.example.demo.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class LearnerRewardServiceTest {

    @Mock UserRepository userRepository;
    @Mock LearningStreakService learningStreakService;
    @Mock SystemConfigService systemConfigService;
    @InjectMocks LearnerRewardService service;

    @BeforeEach
    void defaultConfig() {
        lenient().when(systemConfigService.getInt(SystemConfigService.XP_PER_LEVEL)).thenReturn(500);
        lenient().when(systemConfigService.getInt(SystemConfigService.XP_PER_MASTERY)).thenReturn(25);
        lenient().when(systemConfigService.getInt(SystemConfigService.XP_PER_QUIZ_CORRECT)).thenReturn(5);
    }

    private User user(int xp, int level) {
        User u = new User();
        u.setUserId(7L);
        u.setXp(xp);
        u.setLevel(level);
        u.setStreakDays(1);
        return u;
    }

    @Test
    void addsXpAndSyncsStreakWithoutLevelUp() {
        when(learningStreakService.currentStreak(7L)).thenReturn(4);
        User u = user(100, 1);

        Map<String, Object> r = service.reward(u, 25);

        assertEquals(125, u.getXp());
        assertEquals(1, u.getLevel());
        assertEquals(4, u.getStreakDays());
        assertEquals(false, r.get("leveledUp"));
        verify(userRepository).save(u);
    }

    @Test
    void levelsUpWhenCrossingThreshold() {
        when(learningStreakService.currentStreak(7L)).thenReturn(1);
        User u = user(490, 1); // cấp 1 cần 500 XP

        Map<String, Object> r = service.reward(u, 25);

        assertEquals(515, u.getXp());
        assertEquals(2, u.getLevel());
        assertEquals(true, r.get("leveledUp"));
    }

    @Test
    void levelThresholdFollowsSystemConfig() {
        when(systemConfigService.getInt(SystemConfigService.XP_PER_LEVEL)).thenReturn(100);
        when(learningStreakService.currentStreak(7L)).thenReturn(1);
        User u = user(90, 1); // cấp 1 cần 100 XP, cấp 2 cần 200 XP

        Map<String, Object> r = service.reward(u, 120);

        assertEquals(210, u.getXp());
        assertEquals(3, u.getLevel());
        assertEquals(true, r.get("leveledUp"));
    }

    @Test
    void xpAmountsComeFromSystemConfig() {
        when(systemConfigService.getInt(SystemConfigService.XP_PER_MASTERY)).thenReturn(40);
        when(systemConfigService.getInt(SystemConfigService.XP_PER_QUIZ_CORRECT)).thenReturn(7);

        assertEquals(40, service.xpForSignMastered());
        assertEquals(7, service.xpPerQuizCorrect());
    }

    @Test
    void zeroOrNegativeXpStillRefreshesStreak() {
        when(learningStreakService.currentStreak(7L)).thenReturn(2);
        User u = user(10, 1);

        Map<String, Object> r = service.reward(u, -5);

        assertEquals(10, u.getXp());
        assertEquals(0, r.get("xpGained"));
        assertEquals(2, u.getStreakDays());
    }

    @Test
    void zeroXpDoesNotChangeLevelEvenIfDataIsInconsistent() {
        when(learningStreakService.currentStreak(7L)).thenReturn(1);
        User u = user(9999, 10); // dữ liệu mẫu: XP vượt ngưỡng nhưng cấp chưa cập nhật

        Map<String, Object> r = service.reward(u, 0);

        assertEquals(10, u.getLevel());
        assertEquals(false, r.get("leveledUp"));
    }

    @Test
    void levelProgressGivesNextThresholdTitleAndRank() {
        Map<String, Object> p = service.levelProgress(user(1200, 3));

        assertEquals(3, p.get("level"));
        assertEquals(1500, p.get("nextLevelXp"));
        assertEquals("Trung cấp", p.get("levelTitle"));
        assertEquals("bronze", p.get("rankCode"));

        assertEquals("silver", service.levelProgress(user(0, 5)).get("rankCode"));
        assertEquals("diamond", service.levelProgress(user(0, 25)).get("rankCode"));
    }
}
