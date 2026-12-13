import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  Switch,
  RefreshControl,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS, SPACING, RADIUS, SHADOWS, TOUCH } from '../constants/theme';
import { apiGetMe, apiGetDashboard, apiGetAchievements, clearAuth, getCurrentUser } from '../api/apiClient';
import { pickAndUploadAvatar } from '../utils/avatar';
import { setHapticsEnabled, isHapticsEnabled, feedback } from '../utils/feedback';
import { FEATURES } from '../constants/features';

// Màu hiển thị theo mã hạng; tên hạng, mốc XP và danh hiệu cấp do Backend tính (GET /me/achievements)
const RANK_COLORS = {
  diamond: '#3b82f6',
  gold: '#b7791f',
  silver: '#64748b',
  bronze: '#9c4a1a',
};
import Touchable from '../components/Touchable';
import { resetToLogin } from '../navigation/navigationRef';
import { confirmAction } from '../utils/notify';

export default function ProfileScreen({ navigation }) {
  const [profile, setProfile] = useState(getCurrentUser());
  const [courseOverview, setCourseOverview] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [achievements, setAchievements] = useState(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [hapticFeedback, setHapticFeedback] = useState(isHapticsEnabled());

  const fetchProfile = async () => {
    try {
      const [data, dashboard, ach] = await Promise.all([
        apiGetMe(),
        apiGetDashboard(),
        apiGetAchievements().catch(() => null),
      ]);
      if (data) {
        setProfile(data);
      }
      setCourseOverview(dashboard?.courseOverview || null);
      setAchievements(ach);
    } catch (err) {
      console.warn('Lỗi lấy thông tin cá nhân:', err.message);
    } finally {
      setRefreshing(false);
    }
  };

  // Tải lại mỗi khi mở tab Hồ sơ -> thấy ngay XP, cấp độ, chuỗi ngày vừa thay đổi
  useFocusEffect(
    useCallback(() => {
      fetchProfile();
    }, [])
  );

  const changeAvatar = async () => {
    if (uploadingAvatar) return;
    setUploadingAvatar(true);
    const updated = await pickAndUploadAvatar();
    setUploadingAvatar(false);
    if (updated) setProfile((p) => ({ ...p, ...updated }));
  };

  const toggleHaptics = (value) => {
    setHapticFeedback(value);
    setHapticsEnabled(value);
    if (value) feedback.light();
  };

  const handleLogout = () => {
    confirmAction('Đăng xuất', 'Bạn có chắc chắn muốn đăng xuất?', 'Đăng xuất', () => {
      clearAuth();
      resetToLogin();
    });
  };

  // Map profile fields safely
  const userName = profile?.fullName || '';
  const userEmail = profile?.email || '';
  const userAvatar = profile?.avatarUrl;
  const userRole = profile?.role === 'STUDENT' ? 'Học viên VSL' : (profile?.role || '');
  const levelProgress = achievements?.levelProgress || null;
  const userLevel = levelProgress?.level ?? profile?.level ?? 1;
  const userXp = levelProgress?.xp ?? profile?.xp ?? 0;
  const nextXp = levelProgress?.nextLevelXp ?? null;
  const xpPercent = nextXp ? Math.min(100, Math.round((userXp / nextXp) * 100)) : 0;
  const streakDays = profile?.streakDays ?? 0;
  const rank = levelProgress
    ? { name: levelProgress.rankName, color: RANK_COLORS[levelProgress.rankCode] || COLORS.primary }
    : null;
  const badges = achievements?.badges || [];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Hồ Sơ & Thành Tích</Text>
        <Touchable
          style={styles.settingsBtn}
          onPress={() => navigation.navigate('EditProfile')}
          accessibilityLabel="Cài đặt tài khoản"
        >
          <MaterialIcons name="settings" size={22} color={COLORS.onSurface} />
        </Touchable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchProfile();
            }}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* User Card */}
        <View style={styles.userCard}>
          <View style={styles.userRow}>
            <View style={styles.avatarWrap}>
              {userAvatar ? (
                <Image source={{ uri: userAvatar }} style={styles.avatarImg} />
              ) : (
                <View style={[styles.avatarImg, styles.avatarPlaceholder]}>
                  <MaterialIcons name="person" size={36} color={COLORS.primary} />
                </View>
              )}
              <Touchable
                style={styles.editAvatarMini}
                onPress={changeAvatar}
                disabled={uploadingAvatar}
                accessibilityLabel="Đổi ảnh đại diện"
              >
                {uploadingAvatar ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <MaterialIcons name="edit" size={14} color="#fff" />
                )}
              </Touchable>
            </View>

            <View style={{ flex: 1 }}>
              <View style={styles.badgeRow}>
                <MaterialIcons name="verified" size={14} color={COLORS.primary} />
                <Text style={styles.roleText}>{userRole}</Text>
              </View>
              <Text style={styles.userNameText}>{userName}</Text>
              <Text style={styles.userEmailText}>{userEmail}</Text>
            </View>
          </View>

          {/* Gamified Level & XP Progress Track */}
          <View style={styles.xpCard}>
            <View style={styles.xpHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <MaterialIcons name="military-tech" size={18} color={COLORS.secondaryContainer} />
                <Text style={styles.xpLevelTitle}>
                  Cấp độ {userLevel}{levelProgress?.levelTitle ? `: ${levelProgress.levelTitle}` : ''}
                </Text>
              </View>
              <Text style={styles.xpFractionText}>
                {nextXp
                  ? `${userXp.toLocaleString()} / ${nextXp.toLocaleString()} XP`
                  : `${userXp.toLocaleString()} XP`}
              </Text>
            </View>

            <View style={styles.xpTrack}>
              <View
                style={[
                  styles.xpFill,
                  { width: `${xpPercent}%` },
                ]}
              />
            </View>

            <View style={styles.xpFooterRow}>
              <Text style={styles.xpNextLevelText}>
                {!nextXp
                  ? ''
                  : nextXp > userXp
                    ? `Chỉ còn ${(nextXp - userXp).toLocaleString()} XP để lên Cấp ${userLevel + 1}`
                    : `Đã đủ XP lên Cấp ${userLevel + 1} ở lần học tới`}
              </Text>
              {!!rank && <Text style={[styles.xpRankText, { color: rank.color }]}>Hạng {rank.name} VSL</Text>}
            </View>
          </View>
        </View>

        {/* Learning Stats Bento Grid (4 Tiles) */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeading}>Chỉ số rèn luyện</Text>
          <Text style={styles.updatedTodayText}>Cập nhật hôm nay</Text>
        </View>

        <View style={styles.bentoGrid}>
          {/* Tile 1: Streak */}
          <View style={styles.bentoTile}>
            <View style={[styles.tileIconCircle, { backgroundColor: COLORS.secondaryFixed }]}>
              <MaterialIcons name="local-fire-department" size={22} color={COLORS.secondary} />
            </View>
            <Text style={styles.tileBigNumber}>{streakDays} ngày</Text>
            <Text style={styles.tileLabel}>Chuỗi học liên tục</Text>
          </View>

          {/* Tile 2: Mastered Signs */}
          <View style={styles.bentoTile}>
            <View style={[styles.tileIconCircle, { backgroundColor: COLORS.primaryFixed }]}>
              <MaterialIcons name="front-hand" size={22} color={COLORS.primary} />
            </View>
            <Text style={styles.tileBigNumber}>{courseOverview?.masteredSigns ?? 0} từ</Text>
            <Text style={styles.tileLabel}>Ký hiệu đã thuộc</Text>
          </View>

          {/* Tile 3: AI Camera (khi bật) hoặc số bộ đề Quiz đã đạt */}
          {FEATURES.aiCamera ? (
            <View style={styles.bentoTile}>
              <View style={[styles.tileIconCircle, { backgroundColor: COLORS.tertiaryFixed }]}>
                <MaterialIcons name="neurology" size={22} color={COLORS.tertiary} />
              </View>
              <Text style={styles.tileBigNumber}>{courseOverview?.aiAccuracy ?? 0}%</Text>
              <Text style={styles.tileLabel}>Độ chuẩn AI khớp</Text>
            </View>
          ) : (
            <View style={styles.bentoTile}>
              <View style={[styles.tileIconCircle, { backgroundColor: COLORS.tertiaryFixed }]}>
                <MaterialIcons name="task-alt" size={22} color={COLORS.tertiary} />
              </View>
              <Text style={styles.tileBigNumber}>{achievements?.stats?.quizzesPassed ?? 0} bộ</Text>
              <Text style={styles.tileLabel}>Bộ đề Quiz đã đạt</Text>
            </View>
          )}

          {/* Tile 4: Total XP */}
          <View style={styles.bentoTile}>
            <View style={[styles.tileIconCircle, { backgroundColor: COLORS.surfaceContainerHigh }]}>
              <MaterialIcons name="military-tech" size={22} color={COLORS.secondaryContainer} />
            </View>
            <Text style={styles.tileBigNumber}>{userXp.toLocaleString()}</Text>
            <Text style={styles.tileLabel}>Tổng điểm XP</Text>
            {!!rank && <Text style={[styles.tileSubNote, { color: rank.color }]}>Hạng {rank.name}</Text>}
          </View>
        </View>

        {/* Achievements / Badges */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeading}>Huy hiệu & Cột mốc</Text>
          {achievements && (
            <Text style={styles.updatedTodayText}>
              {achievements.earnedCount}/{achievements.totalCount} đã đạt
            </Text>
          )}
        </View>

        <View style={styles.badgeGrid}>
          {badges.length === 0 && <Text style={styles.achDesc}>Chưa tải được huy hiệu.</Text>}
          {badges.map((b) => (
            <View key={b.code} style={[styles.badgeTile, !b.earned && styles.badgeTileLocked]}>
              <View style={[styles.badgeIcon, b.earned ? styles.badgeIconEarned : styles.badgeIconLocked]}>
                <MaterialIcons
                  name={b.earned ? b.icon : 'lock'}
                  size={22}
                  color={b.earned ? COLORS.onPrimary : COLORS.outline}
                />
              </View>
              <Text style={styles.badgeTitle} numberOfLines={1}>{b.title}</Text>
              <Text style={styles.badgeDesc} numberOfLines={2}>{b.description}</Text>
              {!b.earned && (
                <View style={styles.badgeTrack}>
                  <View style={[styles.badgeFill, { width: `${Math.round((b.current / b.target) * 100)}%` }]} />
                </View>
              )}
              <Text style={styles.badgeProgress}>{b.earned ? 'Đã đạt' : `${b.current}/${b.target}`}</Text>
            </View>
          ))}
        </View>

        {/* Preferences & Settings */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeading}>Cài đặt tiện ích</Text>
        </View>

        <View style={styles.settingsCard}>
          <Touchable style={styles.settingItemRow} onPress={() => navigation.navigate('EditProfile')}>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingLabel}>Tài khoản & bảo mật</Text>
              <Text style={styles.settingSub}>Sửa họ tên, số điện thoại, ảnh đại diện, đổi mật khẩu</Text>
            </View>
            <MaterialIcons name="chevron-right" size={24} color={COLORS.outline} />
          </Touchable>

          {Platform.OS !== 'web' && (
            <>
              <View style={styles.settingDivider} />
              <View style={styles.settingItemRow}>
                <View style={styles.settingTextCol}>
                  <Text style={styles.settingLabel}>Rung phản hồi</Text>
                  <Text style={styles.settingSub}>Rung khi trả lời đúng/sai và khi hoàn thành bài</Text>
                </View>
                <Switch
                  value={hapticFeedback}
                  onValueChange={toggleHaptics}
                  trackColor={{ false: COLORS.surfaceContainerHigh, true: COLORS.primaryFixed }}
                  thumbColor={hapticFeedback ? COLORS.primary : '#fff'}
                />
              </View>
            </>
          )}
        </View>

        {/* Logout Button */}
        <Touchable style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.8}>
          <MaterialIcons name="logout" size={20} color={COLORS.error} />
          <Text style={styles.logoutButtonText}>Đăng xuất tài khoản</Text>
        </Touchable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  badgeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  badgeTile: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.surfaceContainerLowest,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: 4,
    ...SHADOWS.sm,
  },
  badgeTileLocked: {
    backgroundColor: COLORS.surfaceContainerLow,
  },
  badgeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  badgeIconEarned: {
    backgroundColor: COLORS.tertiaryContainer,
  },
  badgeIconLocked: {
    backgroundColor: COLORS.surfaceContainerHigh,
  },
  badgeTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  badgeDesc: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
    lineHeight: 16,
    minHeight: 32,
  },
  badgeTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.surfaceContainerHigh,
    overflow: 'hidden',
    marginTop: 2,
  },
  badgeFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
  },
  badgeProgress: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  avatarPlaceholder: {
    backgroundColor: COLORS.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.margin,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  settingsBtn: {
    width: TOUCH.min,
    height: TOUCH.min,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: SPACING.margin,
    paddingTop: 8,
    paddingBottom: 40,
  },
  userCard: {
    backgroundColor: COLORS.surfaceContainerLowest,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
    ...SHADOWS.sm,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarImg: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.full,
    borderWidth: 2,
    borderColor: COLORS.primaryFixed,
  },
  editAvatarMini: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  roleText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  userNameText: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.onSurface,
    marginTop: 2,
  },
  userEmailText: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
    marginTop: 1,
  },
  xpCard: {
    backgroundColor: COLORS.surfaceContainerLow,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  xpHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  xpLevelTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  xpFractionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  xpTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceContainerHigh,
    overflow: 'hidden',
  },
  xpFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  xpFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  xpNextLevelText: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
  },
  xpRankText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.secondary,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  updatedTodayText: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
  },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  bentoTile: {
    width: '48.5%',
    backgroundColor: COLORS.surfaceContainerLowest,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: 4,
    ...SHADOWS.sm,
  },
  tileIconCircle: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  tileBigNumber: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.onSurface,
  },
  tileLabel: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
  },
  tileSubNote: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  achievementsCol: {
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  achCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceContainerLowest,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: SPACING.md,
    ...SHADOWS.sm,
  },
  achIconWrap: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  achTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  achDesc: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
    marginTop: 2,
  },
  achUnlockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.tertiaryFixed,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    gap: 2,
  },
  achUnlockedDate: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.onTertiaryFixed,
  },
  achProgressText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.outline,
  },
  settingsCard: {
    backgroundColor: COLORS.surfaceContainerLowest,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
    ...SHADOWS.sm,
  },
  settingItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  settingTextCol: {
    flex: 1,
    paddingRight: SPACING.md,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.onSurface,
  },
  settingSub: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
    marginTop: 2,
  },
  settingDivider: {
    height: 1,
    backgroundColor: COLORS.surfaceContainerHigh,
    marginVertical: 8,
  },
  logoutButton: {
    height: 48,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.errorContainer,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 20,
  },
  logoutButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.error,
  },
});
