package com.example.demo.service;

import com.example.demo.entities.User;
import com.example.demo.repository.UserRepository;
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
    @InjectMocks LearnerRewardService service;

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
}
