import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS, SPACING, RADIUS, SHADOWS, TOUCH } from '../constants/theme';
import { feedback } from '../utils/feedback';
import Confetti from '../components/Confetti';
import { PopIn } from '../components/Motion';
import Touchable from '../components/Touchable';
import Header from '../components/Header';
import VideoPlayer from '../components/VideoPlayer';
import {
  apiCreateQuiz,
  apiGetQuiz,
  apiAnswerQuiz,
  apiCompleteQuiz,
  getAuthToken,
} from '../api/apiClient';

// Server builds and grades the quiz. The client never sees the answer key before answering.
const TYPE_LABELS = {
  WORD_FROM_SIGN: 'Xem ký hiệu, chọn nghĩa',
  SIGN_FROM_WORD: 'Chọn hình đúng',
  WORD_FROM_DESCRIPTION: 'Đọc mô tả, đoán ký hiệu',
  PERFORM: 'Thực hành trước camera',
};

function verdict(score) {
  if (score >= 80) return { title: 'XUẤT SẮC!', sub: 'Bạn nắm rất chắc các ký hiệu này.', icon: 'emoji-events' };
  if (score >= 50) return { title: 'KHÁ TỐT!', sub: 'Ôn lại vài ký hiệu sai để đạt điểm cao hơn.', icon: 'thumb-up' };
  return { title: 'CẦN ÔN THÊM', sub: 'Xem lại video mẫu rồi thử lại nhé.', icon: 'menu-book' };
}

export default function QuizScreen({ navigation, route }) {
  const topicId = route?.params?.topicId ?? null;
  const topicName = route?.params?.topicName;
  const [quiz, setQuiz] = useState(null);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [celebrating, setCelebrating] = useState(false);
  const quizRef = useRef(null);
  quizRef.current = quiz;

  const start = useCallback(async () => {
    if (!getAuthToken()) {
      setError('Hãy đăng nhập để làm quiz và lưu kết quả.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const created = await apiCreateQuiz({ topicId });
      setQuiz(created);
      setIndex(0);
    } catch (e) {
      setError(e.message || 'Không tạo được bài quiz.');
    } finally {
      setLoading(false);
    }
  }, [topicId]);

  // First focus creates a quiz; coming back from the camera reloads the server state.
  useFocusEffect(
    useCallback(() => {
      const current = quizRef.current;
      if (!current || (current.topicId ?? null) !== topicId) {
        start();
      } else if (!current.completedAt) {
        apiGetQuiz(current.id).then(setQuiz).catch(() => {});
      }
    }, [start, topicId])
  );

  const updateAnswer = (i, answer) => {
    setQuiz((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => (q.index === i ? { ...q, answer } : q)),
    }));
  };

  const submit = async (body) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const answer = await apiAnswerQuiz(quiz.id, index, body);
      if (answer.answered) {
        if (answer.graded) (answer.correct ? feedback.success : feedback.error)();
        // reload so revealed word/media of the answered question are shown
        setQuiz(await apiGetQuiz(quiz.id));
      } else {
        updateAnswer(index, null);
        setError(answer.explanation);
      }
    } catch (e) {
      setError(e.message || 'Không gửi được câu trả lời.');
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    if (index + 1 < quiz.questions.length) {
      setIndex(index + 1);
      setError('');
      return;
    }
    setBusy(true);
    try {
      const done = await apiCompleteQuiz(quiz.id);
      setQuiz(done);
      if (Number(done?.summary?.score) >= 50) {
        setCelebrating(true);
        feedback.success();
      }
    } catch (e) {
      setError(e.message || 'Không nộp được bài.');
    } finally {
      setBusy(false);
    }
  };

  const openCamera = (q) => {
    navigation.navigate('AICamera', {
      sign: { signId: q.targetSignId, word: q.word },
      quiz: { id: quiz.id, index: q.index },
    });
  };

  const title = topicName ? `Quiz: ${topicName}` : 'Quiz';

  if (loading || !quiz) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <Header title={title} showBack={navigation.canGoBack()} onBack={() => navigation.goBack()} />
        <View style={styles.emptyState}>
          {loading ? (
            <ActivityIndicator size="large" color={COLORS.primary} />
          ) : (
            <>
              <Text style={styles.emptyText}>{error || 'Chưa có đủ dữ liệu ký hiệu để tạo bài Quiz.'}</Text>
              <Touchable style={[styles.primaryActionButton, { marginTop: SPACING.lg }]}
                onPress={getAuthToken() ? start : () => navigation.navigate('Login')}>
                <Text style={styles.primaryActionText}>{getAuthToken() ? 'Thử lại' : 'Đăng nhập'}</Text>
              </Touchable>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (quiz.completedAt && quiz.summary) {
    const s = quiz.summary;
    const score = Number(s.score);
    const v = verdict(score);
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <Header title="Kết Quả Bài Quiz" showBack={navigation.canGoBack()} onBack={() => navigation.goBack()} />
        <ScrollView contentContainerStyle={styles.completedContainer}>
          <PopIn style={styles.trophyCircle}>
            <MaterialIcons name={v.icon} size={64} color={COLORS.secondaryContainer} />
          </PopIn>
          <Text style={styles.completeTitle}>{v.title}</Text>
          <Text style={styles.completeSub}>{v.sub}</Text>

          <View style={styles.resultCard}>
            <View style={styles.resultCol}>
              <Text style={styles.resultBig}>{Math.round(score)}%</Text>
              <Text style={styles.resultLabel}>Điểm</Text>
            </View>
            <View style={styles.resultDivider} />
            <View style={styles.resultCol}>
              <Text style={[styles.resultBig, { color: COLORS.secondaryContainer }]}>
                {s.correctAnswers} / {s.gradedQuestions}
              </Text>
              <Text style={styles.resultLabel}>Số câu đúng</Text>
            </View>
          </View>
          {s.ungradedQuestions > 0 && (
            <Text style={styles.hintText}>
              {s.ungradedQuestions} câu camera không tính điểm vì hệ thống nhận diện chưa chấm được.
            </Text>
          )}

          <View style={styles.reviewList}>
            {quiz.questions.map((q) => (
              <View key={q.index} style={styles.reviewRow}>
                <MaterialIcons
                  name={q.answer?.graded === false ? 'remove-circle-outline' : q.answer?.correct ? 'check-circle' : 'cancel'}
                  size={18}
                  color={q.answer?.graded === false ? COLORS.outline : q.answer?.correct ? COLORS.tertiaryContainer : COLORS.error}
                />
                <Text style={styles.reviewText}>
                  Câu {q.index + 1}: {q.word || '—'} · {TYPE_LABELS[q.type]}
                </Text>
              </View>
            ))}
          </View>

          <Touchable style={styles.primaryActionButton} onPress={start}>
            <Text style={styles.primaryActionText}>Làm bài mới</Text>
          </Touchable>
          <Touchable style={styles.secondaryActionButton} onPress={() => navigation.navigate('MainTabs', { screen: 'Home' })}>
            <Text style={styles.secondaryActionText}>Về trang chủ</Text>
          </Touchable>
        </ScrollView>
        <Confetti active={celebrating} onDone={() => setCelebrating(false)} />
      </SafeAreaView>
    );
  }

  const q = quiz.questions[index];
  const answer = q.answer;
  const isSubmitted = !!answer;
  const pictureOptions = q.type === 'SIGN_FROM_WORD';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <Header
        title={`${title} · Câu ${index + 1}/${quiz.questions.length}`}
        showBack={navigation.canGoBack()}
        onBack={() => navigation.goBack()}
      />

      <View style={styles.topProgressTrack}>
        <View style={[styles.topProgressFill, { width: `${((index + 1) / quiz.questions.length) * 100}%` }]} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.typeBadge}>{TYPE_LABELS[q.type]}</Text>

        {(q.videoUrl || q.videoThumb) && (
          <View style={styles.videoPlayerBox}>
            {q.videoUrl ? (
              <VideoPlayer key={`v${q.index}`} uri={q.videoUrl} poster={q.videoThumb} height={200} />
            ) : (
              <Image source={{ uri: q.videoThumb }} style={styles.videoImg} />
            )}
          </View>
        )}

        <View style={styles.questionCard}>
          <Text style={styles.questionText}>{q.prompt}</Text>
          {!!q.description && <Text style={styles.descriptionText}>“{q.description}”</Text>}
        </View>

        {q.type === 'PERFORM' ? (
          !isSubmitted && (
            <View style={styles.choicesCol}>
              <Touchable style={styles.continueButton} onPress={() => openCamera(q)} disabled={busy}>
                <MaterialIcons name="videocam" size={20} color={COLORS.onPrimary} />
                <Text style={styles.continueButtonText}>Mở camera và thực hiện</Text>
              </Touchable>
              <Touchable style={styles.secondaryActionButton} onPress={() => submit({ skip: true })} disabled={busy}>
                <Text style={styles.secondaryActionText}>Bỏ qua câu này</Text>
              </Touchable>
            </View>
          )
        ) : (
          <View style={pictureOptions ? styles.pictureGrid : styles.choicesCol}>
            {q.options.map((option) => {
              const isSelected = answer?.selectedOptionId === option.id;
              const isCorrectOption = answer?.correctOptionId === option.id;
              let cardStyle = styles.choiceCardDefault;
              let badgeStyle = styles.choiceBadgeDefault;
              let textStyle = styles.choiceTextDefault;
              if (isSubmitted && isCorrectOption) {
                cardStyle = styles.choiceCardCorrect; badgeStyle = styles.choiceBadgeCorrect; textStyle = styles.choiceTextCorrect;
              } else if (isSubmitted && isSelected) {
                cardStyle = styles.choiceCardWrong; badgeStyle = styles.choiceBadgeWrong; textStyle = styles.choiceTextWrong;
              }
              return (
                <Touchable
                  key={option.id}
                  style={[pictureOptions ? styles.pictureCard : styles.choiceCard, cardStyle]}
                  onPress={() => !isSubmitted && submit({ optionId: option.id })}
                  activeOpacity={isSubmitted ? 1 : 0.85}
                  disabled={busy}
                >
                  {pictureOptions ? (
                    <>
                      <Image source={{ uri: option.videoThumb }} style={styles.pictureImg} />
                      <View style={styles.choiceLeftRow}>
                        <View style={[styles.choiceBadge, badgeStyle]}>
                          <Text style={styles.choiceBadgeText}>{option.id}</Text>
                        </View>
                        {!!option.text && <Text style={[styles.choiceText, textStyle]}>{option.text}</Text>}
                      </View>
                    </>
                  ) : (
                    <>
                      <View style={styles.choiceLeftRow}>
                        <View style={[styles.choiceBadge, badgeStyle]}>
                          <Text style={styles.choiceBadgeText}>{option.id}</Text>
                        </View>
                        <Text style={[styles.choiceText, textStyle]}>{option.text}</Text>
                      </View>
                      {isSubmitted && isCorrectOption && (
                        <MaterialIcons name="check-circle" size={20} color={COLORS.tertiaryContainer} />
                      )}
                      {isSubmitted && isSelected && !isCorrectOption && (
                        <MaterialIcons name="cancel" size={20} color={COLORS.error} />
                      )}
                      {!isSubmitted && (
                        <MaterialIcons name="radio-button-unchecked" size={20} color={COLORS.outlineVariant} />
                      )}
                    </>
                  )}
                </Touchable>
              );
            })}
          </View>
        )}

        {busy && <ActivityIndicator style={{ marginTop: SPACING.md }} color={COLORS.primary} />}
        {!!error && <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>}

        {isSubmitted && (
          <View style={styles.feedbackBanner}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <MaterialIcons
                name={!answer.graded ? 'info' : answer.correct ? 'thumb-up' : 'lightbulb'}
                size={20}
                color={answer.correct ? COLORS.tertiaryContainer : COLORS.secondary}
              />
              <Text style={styles.feedbackHeading}>
                {!answer.graded ? 'Không tính điểm' : answer.correct ? 'Chính xác! 🎉' : 'Chưa đúng'}
              </Text>
            </View>
            <Text style={styles.feedbackExplanation}>{answer.explanation}</Text>
            {answer.feedback?.map((f, i) => (
              <Text key={i} style={styles.feedbackExplanation}>• {f}</Text>
            ))}
          </View>
        )}
      </ScrollView>

      {isSubmitted && (
        <View style={styles.bottomBar}>
          <Touchable style={styles.continueButton} onPress={next} activeOpacity={0.85} disabled={busy}>
            <Text style={styles.continueButtonText}>
              {index + 1 < quiz.questions.length ? 'Tiếp tục câu sau' : 'Nộp bài và xem kết quả'}
            </Text>
            <MaterialIcons name="arrow-forward" size={20} color={COLORS.onPrimary} />
          </Touchable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  typeBadge: {
    alignSelf: 'flex-start',
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
    backgroundColor: COLORS.surfaceContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    marginBottom: SPACING.sm,
    overflow: 'hidden',
  },
  descriptionText: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
    fontStyle: 'italic',
    marginTop: 8,
    lineHeight: 20,
  },
  pictureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: SPACING.sm,
  },
  pictureCard: {
    width: '48%',
    padding: 8,
    borderRadius: RADIUS.xl,
    gap: 8,
    ...SHADOWS.sm,
  },
  pictureImg: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceContainerHigh,
  },
  errorText: {
    color: COLORS.error,
    marginTop: SPACING.md,
    fontSize: 13,
  },
  reviewList: {
    width: '100%',
    gap: 6,
    marginBottom: SPACING.lg,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reviewText: {
    fontSize: 13,
    color: COLORS.onSurface,
    flexShrink: 1,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.margin,
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
    textAlign: 'center',
  },
  videoPlaceholder: {
    backgroundColor: COLORS.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  timerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.secondaryFixed,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  timerText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.onSecondaryFixed,
  },
  topProgressTrack: {
    height: 4,
    backgroundColor: COLORS.surfaceContainerHigh,
    width: '100%',
  },
  topProgressFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
  },
  scrollContent: {
    paddingHorizontal: SPACING.margin,
    paddingTop: SPACING.md,
    paddingBottom: 90,
  },
  videoPlayerBox: {
    width: '100%',
    height: 200,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    backgroundColor: COLORS.inverseSurface,
    position: 'relative',
    marginBottom: SPACING.md,
    ...SHADOWS.md,
  },
  videoImg: {
    width: '100%',
    height: '100%',
  },
  speedPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  greenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.tertiaryFixed,
  },
  speedPillText: {
    fontSize: 12,
    color: '#fff',
    fontWeight: '600',
  },
  replayButton: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.md,
    ...SHADOWS.sm,
  },
  replayText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  questionCard: {
    backgroundColor: COLORS.surfaceContainerLowest,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    ...SHADOWS.sm,
  },
  questionText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.onSurface,
    lineHeight: 22,
  },
  hintText: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
    marginTop: 6,
  },
  choicesCol: {
    gap: SPACING.sm,
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TOUCH.min + 12,
    padding: 14,
    borderRadius: RADIUS.xl,
    borderWidth: 1.5,
    borderColor: COLORS.cardBorder,
    ...SHADOWS.sm,
  },
  choiceCardDefault: {
    backgroundColor: COLORS.surfaceContainerLowest,
  },
  choiceCardCorrect: {
    backgroundColor: COLORS.tertiaryFixed,
    borderWidth: 1.5,
    borderColor: COLORS.tertiaryContainer,
  },
  choiceCardWrong: {
    backgroundColor: COLORS.errorContainer,
    borderWidth: 1.5,
    borderColor: COLORS.error,
  },
  choiceLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  choiceBadge: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceBadgeDefault: {
    backgroundColor: COLORS.surfaceContainer,
  },
  choiceBadgeCorrect: {
    backgroundColor: COLORS.tertiaryContainer,
  },
  choiceBadgeWrong: {
    backgroundColor: COLORS.error,
  },
  choiceBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  choiceText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.onSurface,
  },
  choiceTextDefault: {
    color: COLORS.onSurface,
  },
  choiceTextCorrect: {
    color: COLORS.onTertiaryFixed,
    fontWeight: '800',
  },
  choiceTextWrong: {
    color: COLORS.error,
  },
  correctBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.tertiaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  correctBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.onTertiary,
  },
  wrongBanner: {
    padding: 4,
  },
  feedbackBanner: {
    backgroundColor: COLORS.surfaceContainerLow,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    marginTop: SPACING.md,
    gap: 6,
  },
  feedbackBannerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  feedbackHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  feedbackExplanation: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
    lineHeight: 21,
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
  continueButton: {
    height: 52,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...SHADOWS.md,
  },
  continueButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.onPrimary,
  },
  completedContainer: {
    flexGrow: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trophyCircle: {
    width: 100,
    height: 100,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.secondaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
    ...SHADOWS.md,
  },
  completeTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.onSurface,
  },
  completeSub: {
    fontSize: 14,
    color: COLORS.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 6,
  },
  resultCard: {
    flexDirection: 'row',
    width: '100%',
    backgroundColor: COLORS.surfaceContainerLowest,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    marginVertical: SPACING.xl,
    ...SHADOWS.sm,
  },
  resultCol: {
    flex: 1,
    alignItems: 'center',
  },
  resultBig: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.primary,
  },
  resultLabel: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
    marginTop: 2,
  },
  resultDivider: {
    width: 1,
    height: '100%',
    backgroundColor: COLORS.surfaceContainerHigh,
  },
  primaryActionButton: {
    width: '100%',
    height: 50,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
    ...SHADOWS.md,
  },
  primaryActionText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.onPrimary,
  },
  secondaryActionButton: {
    width: '100%',
    height: 48,
    borderRadius: RADIUS.lg,
    borderWidth: 2,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
