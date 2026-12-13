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
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS, SPACING, RADIUS, SHADOWS, SURFACES, TYPOGRAPHY, TOUCH_TARGET, CONTENT_MAX_WIDTH } from '../constants/theme';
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
  const { width } = useWindowDimensions();
  const tileWidth = width >= 700 ? '48%' : '100%';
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
        <Text style={styles.headerTitle}>Hồ sơ</Text>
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
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, flexWrap: 'wrap' }}>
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
        </View>

        <View style={styles.bentoGrid}>
          {/* Tile 1: Streak */}
          <View style={[styles.bentoTile, { width: tileWidth }]}>
            <View style={[styles.tileIconCircle, { backgroundColor: COLORS.secondaryFixed }]}>
              <MaterialIcons name="local-fire-department" size={22} color={COLORS.secondary} />
            </View>
            <View style={styles.tileText}>
              <Text style={styles.tileLabel}>Chuỗi học liên tục</Text>
              <Text style={styles.tileBigNumber}>{streakDays} ngày</Text>
            </View>
          </View>

          {/* Tile 2: Mastered Signs */}
          <View style={[styles.bentoTile, { width: tileWidth }]}>
            <View style={[styles.tileIconCircle, { backgroundColor: COLORS.primaryFixed }]}>
              <MaterialIcons name="front-hand" size={22} color={COLORS.primary} />
            </View>
            <View style={styles.tileText}>
              <Text style={styles.tileLabel}>Ký hiệu đã thuộc</Text>
              <Text style={styles.tileBigNumber}>{courseOverview?.masteredSigns ?? 0} từ</Text>
            </View>
          </View>

          {/* Tile 3: AI Camera (khi bật) hoặc số bộ đề Quiz đã đạt */}
          {FEATURES.aiCamera ? (
            <View style={[styles.bentoTile, { width: tileWidth }]}>
              <View style={[styles.tileIconCircle, { backgroundColor: COLORS.tertiaryFixed }]}>
                <MaterialIcons name="neurology" size={22} color={COLORS.tertiary} />
              </View>
              <View style={styles.tileText}>
                <Text style={styles.tileLabel}>Độ chuẩn AI khớp</Text>
                <Text style={styles.tileBigNumber}>{courseOverview?.aiAccuracy ?? 0}%</Text>
              </View>
            </View>
          ) : (
            <View style={[styles.bentoTile, { width: tileWidth }]}>
              <View style={[styles.tileIconCircle, { backgroundColor: COLORS.tertiaryFixed }]}>
                <MaterialIcons name="task-alt" size={22} color={COLORS.tertiary} />
              </View>
              <View style={styles.tileText}>
                <Text style={styles.tileLabel}>Bộ đề Quiz đã đạt</Text>
                <Text style={styles.tileBigNumber}>{achievements?.stats?.quizzesPassed ?? 0} bộ</Text>
              </View>
            </View>
          )}

          {/* Tile 4: Total XP */}
          <View style={[styles.bentoTile, { width: tileWidth }]}>
            <View style={[styles.tileIconCircle, { backgroundColor: COLORS.surfaceContainerHigh }]}>
              <MaterialIcons name="military-tech" size={22} color={COLORS.secondaryContainer} />
            </View>
            <View style={styles.tileText}>
              <Text style={styles.tileLabel}>Tổng điểm XP</Text>
              <Text style={styles.tileBigNumber}>{userXp.toLocaleString()}</Text>
              {!!rank && <Text style={[styles.tileSubNote, { color: rank.color }]}>Hạng {rank.name}</Text>}
            </View>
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
          <Text style={styles.sectionHeading}>Cài đặt</Text>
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
                <View style={styles.settingControl}>
                <Switch
                  value={hapticFeedback}
                  accessibilityLabel="Rung phản hồi"
                  onValueChange={toggleHaptics}
                  trackColor={{ false: COLORS.surfaceContainerHigh, true: COLORS.primaryFixed }}
                  thumbColor={hapticFeedback ? COLORS.primary : '#fff'}
                />
                </View>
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
  badgeTile: { ...SURFACES.card, width:'48%', padding:SPACING.md, gap:SPACING.sm },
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
    backgroundColor: COLORS.success,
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
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.margin,
    paddingVertical: SPACING.xs,
  },
  headerTitle: {
    ...TYPOGRAPHY.screenTitle,
    color: COLORS.onSurface,
    flex: 1,
  },
  settingsBtn: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: SPACING.margin,
    paddingTop: 8,
    paddingBottom: SPACING.xxxl,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  userCard: {
    ...SURFACES.card,
    padding: SPACING.lg,
    marginBottom: SPACING.xxl,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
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
  },
  editAvatarMini: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: RADIUS.full,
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
    fontWeight: '600',
    color: COLORS.onSurfaceVariant,
    marginTop: 4,
  },
  userNameText: {
    ...TYPOGRAPHY.section,
    color: COLORS.onSurface,
    marginTop: 2,
  },
  userEmailText: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
    marginTop: 2,
  },
  xpCard: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.outlineVariant,
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  xpHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  xpLevelTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  xpFractionText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.onSurfaceVariant,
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
  xpFooterRow: { flexDirection:'row', flexWrap:'wrap', alignItems:'center', gap:SPACING.sm, justifyContent:'space-between' },
  xpNextLevelText: { ...TYPOGRAPHY.caption, color:COLORS.onSurfaceVariant, flexShrink:1 },
  xpRankText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.secondary,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  sectionHeading: {
    ...TYPOGRAPHY.section,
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
    ...SURFACES.card,
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  tileText: { flex: 1, minWidth: 0, gap: SPACING.xs },
  tileIconCircle: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBigNumber: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  tileLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.onSurfaceVariant,
  },
  tileSubNote: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  achDesc: {
    ...TYPOGRAPHY.body,
    color: COLORS.onSurfaceVariant,
    marginTop: 2,
  },
  settingsCard: {
    ...SURFACES.card,
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.xxl,
  },
  settingItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.lg,
    minHeight: 80,
  },
  settingTextCol: {
    flex: 1,
    paddingRight: SPACING.md,
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  settingControl: { minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  settingLabel: {
    ...TYPOGRAPHY.label,
    includeFontPadding: false,
    color: COLORS.onSurface,
  },
  settingSub: {
    ...TYPOGRAPHY.caption,
    includeFontPadding: false,
    color: COLORS.onSurfaceVariant,
  },
  settingDivider: {
    height: 1,
    backgroundColor: COLORS.surfaceContainerHigh,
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
