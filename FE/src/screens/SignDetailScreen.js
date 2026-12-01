import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS, SPACING, RADIUS, SHADOWS, TOUCH } from '../constants/theme';
import Header from '../components/Header';
import VideoPlayer from '../components/VideoPlayer';
import { apiGetSignDetail, apiGetSignProgress, apiUpdateSignProgress, getAuthToken } from '../api/apiClient';
import { mapSign } from '../api/mappers';
import Touchable from '../components/Touchable';
import { FEATURES } from '../constants/features';
import { feedback } from '../utils/feedback';
import { notify } from '../utils/notify';
import { PopIn } from '../components/Motion';

// Trạng thái học -> nhãn hiển thị
const STATUS_INFO = {
  unlearned: { label: 'Chưa học', icon: 'radio-button-unchecked', color: COLORS.onSurfaceVariant, bg: COLORS.surfaceContainer },
  review: { label: 'Cần ôn lại', icon: 'replay', color: COLORS.onSecondaryFixed, bg: COLORS.secondaryFixed },
  mastered: { label: 'Đã thuộc', icon: 'check-circle', color: COLORS.onTertiaryFixed, bg: COLORS.tertiaryFixed },
};

export default function SignDetailScreen({ route, navigation }) {
  const [sign, setSign] = useState(route.params?.sign || null);

  const [status, setStatus] = useState(route.params?.sign?.status || 'unlearned');
  const [saving, setSaving] = useState(null); // trạng thái đang gửi
  const [reward, setReward] = useState(null);
  const rewardTimer = useRef(null);

  const signId = route.params?.sign?.signId;
  const queue = route.params?.queue || [];
  const queueIndex = queue.findIndex((s) => s.signId === signId);
  const nextSign = queueIndex >= 0 ? queue[queueIndex + 1] : null;

  // Trạng thái học của tôi: tải lại mỗi lần mở màn hình (khách luôn là 'unlearned')
  useFocusEffect(
    useCallback(() => {
      if (!signId || !getAuthToken()) return;
      apiGetSignProgress(signId)
        .then((p) => p?.status && setStatus(p.status))
        .catch((err) => console.warn('Lỗi tải tiến độ ký hiệu:', err.message));
    }, [signId])
  );

  useEffect(() => () => clearTimeout(rewardTimer.current), []);

  const updateStatus = async (next) => {
    if (saving) return;
    if (!getAuthToken()) {
      notify('Cần đăng nhập', 'Đăng nhập để lưu tiến độ học và nhận XP.');
      return;
    }
    const previous = status;
    setStatus(next); // cập nhật ngay cho mượt, lỗi thì trả lại
    setSaving(next);
    try {
      const res = await apiUpdateSignProgress(signId, next);
      setStatus(res?.status || next);
      if (next === 'mastered') feedback.success();
      if (res?.xpGained > 0 || res?.leveledUp) {
        clearTimeout(rewardTimer.current);
        setReward(res);
        rewardTimer.current = setTimeout(() => setReward(null), 3500);
      }
    } catch (err) {
      setStatus(previous);
      notify('Không lưu được tiến độ', err.message);
    } finally {
      setSaving(null);
    }
  };

  // Bookmark = lưu vào danh sách "Cần ôn" (hiện ở trang chủ)
  const toggleReview = () => updateStatus(status === 'review' ? 'unlearned' : 'review');

  const goNext = () => {
    if (nextSign) navigation.replace('SignDetail', { sign: nextSign, queue });
  };

  // Luôn tải chi tiết đầy đủ từ Backend (dữ liệu truyền qua route có thể thiếu các bước, ghi chú...)
  useEffect(() => {
    if (!signId) return;
    apiGetSignDetail(signId)
      .then((data) => {
        if (data) setSign(mapSign(data));
      })
      .catch((err) => console.warn('Lỗi tải chi tiết ký hiệu:', err.message));
  }, [signId]);

  if (!sign) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <Header title="Ký hiệu" showBack={true} onBack={() => navigation.goBack()} />
        <Text style={styles.emptyText}>Không tìm thấy ký hiệu.</Text>
      </SafeAreaView>
    );
  }

  const statusInfo = STATUS_INFO[status] || STATUS_INFO.unlearned;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <Header
        title={sign.word}
        showBack={true}
        onBack={() => navigation.goBack()}
        rightComponent={
          <Touchable
            style={styles.headerIconBtn}
            onPress={toggleReview}
            disabled={!!saving}
            accessibilityLabel={status === 'review' ? 'Bỏ khỏi danh sách cần ôn' : 'Lưu vào danh sách cần ôn'}
          >
            <MaterialIcons
              name={status === 'review' ? 'bookmark' : 'bookmark-border'}
              size={24}
              color={status === 'review' ? COLORS.primary : COLORS.onSurface}
            />
          </Touchable>
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Video ký hiệu (upload từ trang Admin) */}
        <VideoPlayer uri={sign.videoUrl} poster={sign.videoThumb} />

        {/* Word Info Banner */}
        <View style={styles.wordInfoCard}>
          <View style={styles.tagRow}>
            {!!sign.topicName && (
              <View style={styles.tagPrimary}>
                <MaterialIcons name="folder-open" size={14} color={COLORS.onPrimary} />
                <Text style={styles.tagPrimaryText}>Chủ đề: {sign.topicName}</Text>
              </View>
            )}
            {!!sign.type && (
              <View style={styles.tagSecondary}>
                <Text style={styles.tagSecondaryText}>
                  {sign.type === 'phrases' ? 'Câu giao tiếp' : 'Ký hiệu đơn lẻ'}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.titleAudioRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.signWordLarge}>{(sign.word || '').toUpperCase()}</Text>
            </View>
            <View style={[styles.statusPill, { backgroundColor: statusInfo.bg }]}>
              <MaterialIcons name={statusInfo.icon} size={14} color={statusInfo.color} />
              <Text style={[styles.statusPillText, { color: statusInfo.color }]}>{statusInfo.label}</Text>
            </View>
          </View>
        </View>

        {/* Step-by-step breakdown */}
        {sign.steps?.length > 0 && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionTitleRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <MaterialIcons name="directions-walk" size={22} color={COLORS.primary} />
                <Text style={styles.sectionTitle}>Hướng dẫn từng bước</Text>
              </View>
              <Text style={styles.stepCountText}>{sign.steps.length} bước cốt lõi</Text>
            </View>

            <View style={styles.stepsCol}>
              {sign.steps.map((stepItem, idx) => (
                <View key={stepItem.step ?? idx} style={styles.stepItemRow}>
                  <View style={styles.stepNumberBadge}>
                    <Text style={styles.stepNumberText}>{stepItem.step ?? idx + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.stepTitle}>{stepItem.title}</Text>
                    <Text style={styles.stepDetail}>{stepItem.detail}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Cultural & Linguistic Note */}
        {!!sign.culturalNote && (
          <View style={styles.culturalCard}>
            <View style={styles.culturalTitleRow}>
              <MaterialIcons name="lightbulb" size={20} color={COLORS.secondary} />
              <Text style={styles.culturalTitle}>Mẹo văn hóa & Ngữ pháp VSL</Text>
            </View>
            <Text style={styles.culturalText}>{sign.culturalNote}</Text>
          </View>
        )}
      </ScrollView>

      {/* Thưởng XP vừa nhận */}
      {reward && (
        <PopIn style={styles.rewardToast} popKey={reward.totalXp}>
          <MaterialIcons name={reward.leveledUp ? 'military-tech' : 'bolt'} size={18} color={COLORS.onPrimary} />
          <Text style={styles.rewardText}>
            {reward.xpGained > 0 ? `+${reward.xpGained} XP` : ''}
            {reward.leveledUp ? `${reward.xpGained > 0 ? ' · ' : ''}Lên cấp ${reward.level}!` : ''}
          </Text>
        </PopIn>
      )}

      {/* Bottom Sticky Action Bar */}
      <View style={styles.bottomBar}>
        <View style={styles.actionRow}>
          <Touchable
            style={[styles.reviewButton, status === 'review' && styles.reviewButtonActive]}
            onPress={() => updateStatus('review')}
            disabled={!!saving || status === 'review'}
            haptic="light"
          >
            {saving === 'review' ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <MaterialIcons name="replay" size={20} color={COLORS.primary} />
            )}
            <Text style={styles.reviewText}>{status === 'review' ? 'Đang ôn' : 'Cần ôn'}</Text>
          </Touchable>

          {status === 'mastered' && nextSign ? (
            <Touchable style={styles.masterButton} onPress={goNext} haptic="light">
              <Text style={styles.masterText} numberOfLines={1}>Tiếp: {nextSign.word}</Text>
              <MaterialIcons name="arrow-forward" size={20} color={COLORS.onPrimary} />
            </Touchable>
          ) : (
            <Touchable
              style={[styles.masterButton, status === 'mastered' && styles.masterButtonDone]}
              onPress={() => updateStatus('mastered')}
              disabled={!!saving || status === 'mastered'}
              haptic="light"
            >
              {saving === 'mastered' ? (
                <ActivityIndicator size="small" color={COLORS.onPrimary} />
              ) : (
                <MaterialIcons name="check-circle" size={20} color={COLORS.onPrimary} />
              )}
              <Text style={styles.masterText}>{status === 'mastered' ? 'Đã thuộc' : 'Đã thuộc ký hiệu này'}</Text>
            </Touchable>
          )}

          {FEATURES.aiCamera && (
            <Touchable
              style={styles.cameraButton}
              onPress={() => navigation.navigate('AICamera', { sign })}
              accessibilityLabel="Luyện tập với AI Camera"
              haptic="light"
            >
              <MaterialIcons name="photo-camera-front" size={22} color={COLORS.primary} />
            </Touchable>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  emptyText: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
    textAlign: 'center',
    marginTop: SPACING.lg,
  },
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  scrollContent: {
    paddingHorizontal: SPACING.margin,
    paddingTop: SPACING.sm,
    paddingBottom: 90,
  },
  headerIconBtn: {
    width: TOUCH.min,
    height: TOUCH.min,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordInfoCard: {
    backgroundColor: COLORS.surfaceContainerLowest,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    ...SHADOWS.sm,
  },
  tagRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  tagPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  tagPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.onPrimary,
  },
  tagSecondary: {
    backgroundColor: COLORS.surfaceContainerHigh,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  tagSecondaryText: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
  },
  titleAudioRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  signWordLarge: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.onSurface,
    letterSpacing: 0.5,
  },
  sectionCard: {
    backgroundColor: COLORS.surfaceContainerLowest,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    ...SHADOWS.sm,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  stepCountText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  stepsCol: {
    gap: SPACING.md,
  },
  stepItemRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    backgroundColor: COLORS.surfaceContainerLow,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  stepNumberBadge: {
    width: 28,
    height: 28,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  stepNumberText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.onPrimary,
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  stepDetail: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
    lineHeight: 20,
    marginTop: 2,
  },
  culturalCard: {
    backgroundColor: COLORS.secondaryFixed,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: 6,
  },
  culturalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  culturalTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.onSecondaryFixed,
  },
  culturalText: {
    fontSize: 14,
    color: COLORS.onSecondaryFixed,
    lineHeight: 20,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.margin,
    paddingVertical: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.surfaceContainerHigh,
    ...SHADOWS.lg,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  reviewButton: {
    height: 52,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 2,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surfaceContainerLowest,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  reviewButtonActive: {
    backgroundColor: COLORS.secondaryFixed,
    borderColor: COLORS.secondaryFixed,
  },
  reviewText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primary,
  },
  masterButton: {
    flex: 1,
    height: 52,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...SHADOWS.md,
  },
  masterButtonDone: {
    backgroundColor: COLORS.tertiaryContainer,
  },
  masterText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.onPrimary,
    flexShrink: 1,
  },
  cameraButton: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.lg,
    borderWidth: 2,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rewardToast: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 100,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.tertiaryContainer,
    ...SHADOWS.md,
  },
  rewardText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.onPrimary,
  },
});
