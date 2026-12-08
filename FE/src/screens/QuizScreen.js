import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS, SPACING, RADIUS, SHADOWS, TOUCH } from '../constants/theme';
import { feedback } from '../utils/feedback';
import Confetti from '../components/Confetti';
import { PopIn, Shake } from '../components/Motion';
import Header from '../components/Header';
import {
  apiGetQuizzes,
  apiGetQuiz,
  apiCheckQuizAnswer,
  apiSubmitQuiz,
  apiGetQuizHistoryMine,
  apiCreateQuiz,
  apiAnswerQuiz,
  apiCompleteQuiz,
} from '../api/apiClient';
import VideoPlayer from '../components/VideoPlayer';
import { notify, confirmAction } from '../utils/notify';
import { mapQuizSummary, mapQuizQuestion } from '../api/mappers';
import Touchable from '../components/Touchable';

const QUESTION_COUNT = 5;

// Tỉ lệ đúng -> lời khen. Xếp từ cao xuống thấp, mục cuối (min = 0) là mặc định.
const RESULT_TIERS = [
  { min: 0.8, title: 'XUẤT SẮC!', sub: 'Bạn nhớ rất tốt các ký hiệu VSL.', icon: 'emoji-events', celebrate: true },
  { min: 0.5, title: 'LÀM TỐT LẮM!', sub: 'Thêm một chút luyện tập là bạn thuộc hết.', icon: 'thumb-up', celebrate: true },
  { min: 0, title: 'CỐ GẮNG LÊN!', sub: 'Xem lại các ký hiệu rồi thử lại nhé.', icon: 'self-improvement', celebrate: false },
];
const getTier = (ratio) => RESULT_TIERS.find((t) => ratio >= t.min) || RESULT_TIERS[RESULT_TIERS.length - 1];

// Giờ địa phương dạng ISO không múi giờ, khớp LocalDateTime phía BE
function localIso(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

const formatDateTime = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const formatTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// Câu hỏi của Quiz ngẫu nhiên (POST /quizzes): máy chủ tạo đề, giữ đáp án và chấm từng câu.
// Câu "Hình nào là ký hiệu của ..." có đáp án dạng ảnh (videoThumb) và chưa có chữ cho tới khi trả lời.
function mapSessionQuestion(q) {
  return {
    id: `s_${q.index}`,
    index: q.index,
    question: q.description ? `${q.prompt}\n"${q.description}"` : q.prompt,
    videoThumb: q.videoThumb || null,
    videoUrl: q.videoUrl || null,
    hint: '',
    options: (q.options || []).map((o) => ({
      id: o.id,
      text: o.text || '',
      image: o.videoThumb || null,
      isCorrect: null,
    })),
    explanation: '',
    points: null, // Quiz ngẫu nhiên chấm theo số câu đúng, không có điểm từng câu
  };
}

export default function QuizScreen({ navigation, route }) {
  // Mở từ màn Chủ đề: chỉ hiện bộ đề của chủ đề đó (bấm "Xem tất cả" để bỏ lọc)
  const routeTopicId = route?.params?.topicId ?? null;
  const routeTopicName = route?.params?.topicName || '';
  const [topicFilter, setTopicFilter] = useState(routeTopicId);
  const autoStartedRef = useRef(false);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // 'list' = chọn bộ đề, 'play' = đang làm, 'done' = kết quả, 'history' = lịch sử
  const [mode, setMode] = useState('list');
  const [quizzes, setQuizzes] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState('');

  const [activeQuiz, setActiveQuiz] = useState(null); // null = quiz ngẫu nhiên
  const [questions, setQuestions] = useState([]);
  const [randomQuizId, setRandomQuizId] = useState(null); // phiên Quiz ngẫu nhiên trên máy chủ
  const [starting, setStarting] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [checking, setChecking] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [result, setResult] = useState(null);
  const [timeLeft, setTimeLeft] = useState(null);
  const [celebrating, setCelebrating] = useState(false);

  // Câu trả lời: questionKey -> { optionId, isCorrect, points }. Dùng ref để bộ đếm giờ đọc được bản mới nhất.
  const answersRef = useRef({});
  const startedAtRef = useRef(null);
  const finishedRef = useRef(false);

  const loadQuizzes = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const data = await apiGetQuizzes();
      setQuizzes(Array.isArray(data) ? data.map(mapQuizSummary) : []);
      setListError('');
    } catch (err) {
      console.warn('Lỗi tải danh sách Quiz:', err.message);
      setListError('Không tải được danh sách bộ đề. Bạn vẫn có thể làm quiz ngẫu nhiên.');
    } finally {
      setListLoading(false);
      setRefreshing(false);
    }
  }, []);

  const visibleQuizzes = topicFilter != null ? quizzes.filter((q) => q.topicId === topicFilter) : quizzes;

  useEffect(() => {
    if (autoStartedRef.current || routeTopicId == null || listLoading || mode !== 'list') return;
    autoStartedRef.current = true;
    const ofTopic = quizzes.filter((q) => q.topicId === routeTopicId);
    if (ofTopic.length === 1) startQuiz(ofTopic[0]);
  }, [listLoading, quizzes, routeTopicId, mode]);

  const openHistory = async () => {
    setMode('history');
    setHistoryLoading(true);
    try {
      setHistory(await apiGetQuizHistoryMine());
    } catch (err) {
      notify('Không tải được lịch sử', err.message);
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  // Mỗi lần mở màn hình Quiz ở chế độ danh sách -> lấy bộ đề mới nhất admin vừa xuất bản
  useFocusEffect(
    useCallback(() => {
      if (mode === 'list') loadQuizzes();
    }, [mode, loadQuizzes])
  );

  const resetPlayState = () => {
    setCurrentIndex(0);
    setSelectedOption(null);
    setIsSubmitted(false);
    setChecking(false);
    setFinishing(false);
    setResult(null);
    setCelebrating(false);
    answersRef.current = {};
    finishedRef.current = false;
    startedAtRef.current = localIso();
  };

  const startQuiz = async (summary) => {
    if (starting) return;
    setStarting(true);
    try {
      const data = await apiGetQuiz(summary.quizId);
      const qs = (data?.questions || []).map(mapQuizQuestion);
      if (!qs.length) {
        notify('Bộ đề trống', 'Bộ đề này chưa có câu hỏi.');
        return;
      }
      resetPlayState();
      setActiveQuiz(mapQuizSummary(data));
      setQuestions(qs);
      setTimeLeft(data.timeLimitSec || null);
      setMode('play');
    } catch (err) {
      notify('Không mở được bộ đề', err.message);
    } finally {
      setStarting(false);
    }
  };

  const startRandom = async () => {
    if (starting) return;
    setStarting(true);
    try {
      // Máy chủ tạo đề từ ký hiệu thật (lọc theo chủ đề đang xem nếu có), chấm và lưu kết quả
      const data = await apiCreateQuiz({
        topicId: topicFilter,
        questionCount: QUESTION_COUNT,
        includeCamera: false,
      });
      const qs = (data?.questions || []).map(mapSessionQuestion);
      if (!data?.id || !qs.length) {
        notify('Chưa đủ dữ liệu', 'Chưa có đủ ký hiệu để tạo bài Quiz.');
        return;
      }
      resetPlayState();
      setActiveQuiz(null);
      setRandomQuizId(data.id);
      setQuestions(qs);
      setTimeLeft(null);
      setMode('play');
    } catch (err) {
      notify('Không tạo được Quiz', err.message);
    } finally {
      setStarting(false);
    }
  };

  const showResult = (res) => {
    setResult(res);
    setMode('done');
    if (getTier(res.total ? res.correct / res.total : 0).celebrate) {
      setCelebrating(true);
      feedback.success();
    }
  };

  // Kết thúc bài: cả bộ đề DB và Quiz ngẫu nhiên đều do BE chấm và lưu; bảng dưới chỉ dùng khi không gửi được
  const finish = useCallback(async () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const entries = Object.values(answersRef.current);
    const correct = entries.filter((a) => a.isCorrect).length;
    const hasPoints = questions.every((q) => typeof q.points === 'number');
    const earned = hasPoints
      ? entries.filter((a) => a.isCorrect).reduce((s, a) => s + (a.points || 0), 0)
      : correct;
    const totalPoints = hasPoints ? questions.reduce((s, q) => s + q.points, 0) : questions.length;
    const local = {
      correct,
      total: questions.length,
      earned,
      totalPoints,
      score: totalPoints ? Math.round((earned * 100) / totalPoints) : 0,
      passScore: activeQuiz?.passScore ?? null,
      saved: false,
    };

    setFinishing(true);

    if (!activeQuiz) {
      try {
        const res = await apiCompleteQuiz(randomQuizId);
        const s = res?.summary || {};
        const score = Math.round(Number(s.score) || 0);
        showResult({
          correct: s.correctAnswers ?? correct,
          total: s.gradedQuestions ?? questions.length,
          earned: score,
          totalPoints: 100,
          score,
          passScore: null,
          saved: true,
        });
      } catch (err) {
        console.warn('Lỗi nộp Quiz ngẫu nhiên:', err.message);
        showResult({ ...local, submitError: true });
      } finally {
        setFinishing(false);
      }
      return;
    }

    try {
      const answers = questions.map((q) => ({
        questionId: q.questionId,
        optionId: answersRef.current[q.id]?.optionId ?? null,
      }));
      const res = await apiSubmitQuiz(activeQuiz.quizId, answers, startedAtRef.current);
      showResult({
        correct: res.correctAnswers,
        total: res.totalQuestions,
        earned: res.earnedPoints,
        totalPoints: res.totalPoints,
        score: Math.round(Number(res.score) || 0),
        passScore: res.passScore,
        passed: res.passed,
        saved: res.saved,
        reward: res.reward || null,
      });
    } catch (err) {
      console.warn('Lỗi nộp bài Quiz:', err.message);
      showResult({ ...local, submitError: true });
    } finally {
      setFinishing(false);
    }
  }, [activeQuiz, questions, randomQuizId]);

  // Đếm ngược thời gian làm bài (chỉ bộ đề có giới hạn)
  useEffect(() => {
    if (mode !== 'play' || timeLeft == null) return undefined;
    if (timeLeft <= 0) {
      notify('Hết giờ', 'Bài làm của bạn đã được nộp.');
      finish();
      return undefined;
    }
    const t = setTimeout(() => setTimeLeft((s) => (s == null ? s : s - 1)), 1000);
    return () => clearTimeout(t);
  }, [mode, timeLeft, finish]);

  const currentQ = questions[currentIndex];

  const handleSelect = async (option) => {
    if (isSubmitted || checking) return;
    setSelectedOption(option);

    // Hỏi BE đáp án đúng của câu này: bộ đề DB kiểm tra theo optionId; Quiz ngẫu nhiên ghi câu trả lời vào phiên
    setChecking(true);
    try {
      let isCorrect;
      let correctOf;
      let explanation;
      let answerId;
      if (activeQuiz) {
        const r = await apiCheckQuizAnswer(activeQuiz.quizId, currentQ.questionId, option.optionId);
        isCorrect = r.isCorrect === true;
        correctOf = (o) => o.optionId === r.correctOptionId;
        explanation = r.explanation;
        answerId = option.optionId;
      } else {
        const r = await apiAnswerQuiz(randomQuizId, currentQ.index, { optionId: option.id });
        isCorrect = r.correct === true;
        correctOf = (o) => o.id === r.correctOptionId;
        explanation = r.explanation;
        answerId = option.id;
      }
      const revealed = {
        ...currentQ,
        explanation: explanation || '',
        options: currentQ.options.map((o) => ({ ...o, isCorrect: correctOf(o) })),
      };
      setQuestions((prev) => prev.map((q, i) => (i === currentIndex ? revealed : q)));
      setSelectedOption({ ...option, isCorrect });
      setIsSubmitted(true);
      answersRef.current[currentQ.id] = { optionId: answerId, isCorrect, points: currentQ.points };
      isCorrect ? feedback.success() : feedback.error();
    } catch (err) {
      setSelectedOption(null);
      notify('Không kiểm tra được đáp án', err.message);
    } finally {
      setChecking(false);
    }
  };

  const handleNext = () => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1);
      setSelectedOption(null);
      setIsSubmitted(false);
    } else {
      finish();
    }
  };

  const handleRestart = () => {
    if (activeQuiz) {
      startQuiz(activeQuiz);
    } else {
      startRandom();
    }
  };

  const backToList = () => {
    finishedRef.current = true; // dừng bộ đếm giờ
    setMode('list');
    setTimeLeft(null);
    setCelebrating(false);
  };

  const confirmLeave = () => {
    if (!Object.keys(answersRef.current).length) {
      backToList();
      return;
    }
    confirmAction('Thoát bài Quiz?', 'Kết quả bài đang làm sẽ không được lưu.', 'Thoát', backToList);
  };

  // ───────────────────────── Danh sách bộ đề ─────────────────────────
  if (mode === 'list') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <Header title="Quiz" showBack={navigation.canGoBack()} onBack={() => navigation.goBack()} />
        <ScrollView
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadQuizzes(true)} />}
        >
          <View style={styles.listHeadRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.listHeading}>Chọn bộ đề</Text>
              <Text style={styles.listSub}>Các bộ đề do giáo viên soạn, cập nhật liên tục.</Text>
            </View>
            <Touchable style={styles.historyBtn} onPress={openHistory} accessibilityLabel="Lịch sử làm bài">
              <MaterialIcons name="history" size={18} color={COLORS.primary} />
              <Text style={styles.historyBtnText}>Lịch sử</Text>
            </Touchable>
          </View>

          {topicFilter != null && (
            <View style={styles.filterRow}>
              <View style={styles.filterChip}>
                <MaterialIcons name="folder-open" size={14} color={COLORS.onPrimary} />
                <Text style={styles.filterChipText} numberOfLines={1}>
                  {routeTopicName || visibleQuizzes[0]?.topicName || 'Chủ đề đã chọn'}
                </Text>
              </View>
              <Touchable onPress={() => setTopicFilter(null)}>
                <Text style={styles.filterClear}>Xem tất cả</Text>
              </Touchable>
            </View>
          )}

          <Touchable style={[styles.quizCard, styles.randomCard]} onPress={startRandom} disabled={starting}>
            <View style={[styles.quizEmojiBox, styles.randomEmojiBox]}>
              <MaterialIcons name="shuffle" size={26} color={COLORS.onPrimary} />
            </View>
            <View style={styles.quizCardBody}>
              <Text style={[styles.quizCardTitle, { color: COLORS.onPrimary }]}>Quiz ngẫu nhiên</Text>
              <Text style={[styles.quizCardMeta, { color: COLORS.onPrimaryContainer }]}>
                {QUESTION_COUNT} câu · đề mới mỗi lần, lưu vào lịch sử
              </Text>
            </View>
            <MaterialIcons name="play-circle-filled" size={30} color={COLORS.onPrimary} />
          </Touchable>

          {listLoading ? (
            <ActivityIndicator style={{ marginTop: SPACING.xl }} size="large" color={COLORS.primary} />
          ) : (
            <>
              {!!listError && <Text style={styles.listError}>{listError}</Text>}
              {!listError && visibleQuizzes.length === 0 && (
                <Text style={styles.emptyText}>
                  {topicFilter != null
                    ? 'Chủ đề này chưa có bộ đề. Bạn có thể làm Quiz ngẫu nhiên hoặc xem tất cả bộ đề.'
                    : 'Chưa có bộ đề nào được xuất bản.'}
                </Text>
              )}
              {visibleQuizzes.map((q) => (
                <Touchable key={q.quizId} style={styles.quizCard} onPress={() => startQuiz(q)} disabled={starting}>
                  <View style={styles.quizEmojiBox}>
                    <Text style={styles.quizEmoji}>{q.emoji}</Text>
                  </View>
                  <View style={styles.quizCardBody}>
                    <Text style={styles.quizCardTitle} numberOfLines={1}>{q.title}</Text>
                    {!!q.description && (
                      <Text style={styles.quizCardDesc} numberOfLines={2}>{q.description}</Text>
                    )}
                    <View style={styles.quizMetaRow}>
                      <View style={styles.metaChip}>
                        <MaterialIcons name="help-outline" size={13} color={COLORS.onSurfaceVariant} />
                        <Text style={styles.metaChipText}>{q.questionCount} câu</Text>
                      </View>
                      <View style={styles.metaChip}>
                        <MaterialIcons name="timer" size={13} color={COLORS.onSurfaceVariant} />
                        <Text style={styles.metaChipText}>
                          {q.timeLimitSec ? `${Math.round(q.timeLimitSec / 60)} phút` : 'Không giới hạn'}
                        </Text>
                      </View>
                      <View style={styles.metaChip}>
                        <MaterialIcons name="flag" size={13} color={COLORS.onSurfaceVariant} />
                        <Text style={styles.metaChipText}>Đạt ≥ {q.passScore}%</Text>
                      </View>
                      {q.myBestScore != null && (
                        <View style={[styles.metaChip, q.myPassed ? styles.bestChipPass : styles.bestChipTry]}>
                          <MaterialIcons
                            name={q.myPassed ? 'verified' : 'trending-up'}
                            size={13}
                            color={q.myPassed ? COLORS.onTertiaryFixed : COLORS.onSecondaryFixed}
                          />
                          <Text style={[styles.metaChipText, { color: q.myPassed ? COLORS.onTertiaryFixed : COLORS.onSecondaryFixed }]}>
                            Cao nhất {q.myBestScore}%{q.myPassed ? ' · Đã đạt' : ''}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                  <MaterialIcons name="chevron-right" size={24} color={COLORS.outline} />
                </Touchable>
              ))}
            </>
          )}
        </ScrollView>
        {starting && (
          <View style={styles.overlay}>
            <ActivityIndicator size="large" color={COLORS.primary} />
          </View>
        )}
      </SafeAreaView>
    );
  }

  // ───────────────────────── Lịch sử làm bài ─────────────────────────
  if (mode === 'history') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <Header title="Lịch sử làm bài" showBack={true} onBack={() => setMode('list')} />
        <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
          {historyLoading && <ActivityIndicator style={{ marginTop: SPACING.xl }} size="large" color={COLORS.primary} />}
          {!historyLoading && history.length === 0 && (
            <Text style={styles.emptyText}>Bạn chưa làm bài Quiz nào. Kết quả các lần làm bài sẽ hiện ở đây.</Text>
          )}
          {history.map((h) => {
            const score = Math.round(Number(h.score) || 0);
            const isRandom = !!h.random;
            const quiz = isRandom ? null : quizzes.find((q) => q.quizId === h.quizId);
            return (
              <Touchable
                key={h.attemptId}
                style={styles.historyCard}
                onPress={() => (isRandom ? startRandom() : quiz && startQuiz(quiz))}
                disabled={(!isRandom && !quiz) || starting}
              >
                <View style={styles.quizEmojiBox}>
                  {isRandom ? (
                    <MaterialIcons name="shuffle" size={24} color={COLORS.primary} />
                  ) : (
                    <Text style={styles.quizEmoji}>{h.quizEmoji || '📝'}</Text>
                  )}
                </View>
                <View style={styles.quizCardBody}>
                  <Text style={styles.quizCardTitle} numberOfLines={1}>{h.quizTitle}</Text>
                  <Text style={styles.quizCardDesc}>
                    {h.correctAnswers}/{h.totalQuestions} câu đúng · {formatDateTime(h.completedAt)}
                  </Text>
                  {!isRandom && !quiz && <Text style={styles.historyNote}>Bộ đề đã bị ẩn</Text>}
                </View>
                <View style={[styles.scoreBadge, h.passed ? styles.scorePass : styles.scoreFail]}>
                  <Text style={[styles.scoreText, { color: h.passed ? COLORS.onTertiaryFixed : COLORS.error }]}>{score}%</Text>
                  <Text style={[styles.scoreSub, { color: h.passed ? COLORS.onTertiaryFixed : COLORS.error }]}>
                    {h.passed ? 'Đạt' : 'Chưa đạt'}
                  </Text>
                </View>
              </Touchable>
            );
          })}
        </ScrollView>
        {starting && (
          <View style={styles.overlay}>
            <ActivityIndicator size="large" color={COLORS.primary} />
          </View>
        )}
      </SafeAreaView>
    );
  }

  // ───────────────────────── Kết quả ─────────────────────────
  if (mode === 'done' && result) {
    const tier = getTier(result.total ? result.correct / result.total : 0);
    const passed = result.passed ?? result.score >= result.passScore;
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <Header title="Kết Quả Bài Quiz" showBack={true} onBack={backToList} />
        <ScrollView contentContainerStyle={styles.completedContainer}>
          <PopIn style={styles.trophyCircle}>
            <MaterialIcons name={tier.icon} size={64} color={COLORS.secondaryContainer} />
          </PopIn>
          <Text style={styles.completeTitle}>{tier.title}</Text>
          <Text style={styles.completeSub}>
            {activeQuiz ? activeQuiz.title : 'Quiz ngẫu nhiên'} · {tier.sub}
          </Text>

          <View style={styles.resultCard}>
            <View style={styles.resultCol}>
              <Text style={styles.resultBig}>{result.earned} / {result.totalPoints}</Text>
              <Text style={styles.resultLabel}>Tổng điểm đạt</Text>
            </View>
            <View style={styles.resultDivider} />
            <View style={styles.resultCol}>
              <Text style={[styles.resultBig, { color: COLORS.secondaryContainer }]}>
                {result.correct} / {result.total}
              </Text>
              <Text style={styles.resultLabel}>Số câu đúng</Text>
            </View>
          </View>

          {activeQuiz && (
            <View style={[styles.passPill, passed ? styles.passPillOk : styles.passPillFail]}>
              <MaterialIcons
                name={passed ? 'verified' : 'replay'}
                size={16}
                color={passed ? COLORS.onTertiaryFixed : COLORS.error}
              />
              <Text style={[styles.passPillText, { color: passed ? COLORS.onTertiaryFixed : COLORS.error }]}>
                {result.score}% · {passed ? 'Đạt yêu cầu' : `Cần ≥ ${result.passScore}% để đạt`}
              </Text>
            </View>
          )}
          {activeQuiz && result.reward && (
            <Text style={styles.rewardLine}>
              {result.reward.xpGained > 0
                ? `+${result.reward.xpGained} XP${result.reward.leveledUp ? ` · Lên cấp ${result.reward.level}!` : ''}`
                : 'Chưa vượt kỷ lục cũ của bạn ở bộ đề này nên không cộng thêm XP.'}
            </Text>
          )}
          <Text style={styles.savedNote}>
            {result.submitError
              ? 'Không gửi được kết quả lên máy chủ, điểm chỉ hiển thị trên máy.'
              : result.saved
                ? activeQuiz
                  ? 'Kết quả đã được lưu vào lịch sử học tập.'
                  : 'Kết quả đã được lưu vào lịch sử học tập. Quiz ngẫu nhiên không cộng XP.'
                : 'Đăng nhập để lưu kết quả vào lịch sử học tập.'}
          </Text>

          <Touchable style={styles.primaryActionButton} onPress={handleRestart}>
            <Text style={styles.primaryActionText}>Làm lại bài kiểm tra</Text>
          </Touchable>

          <Touchable style={styles.secondaryActionButton} onPress={backToList}>
            <Text style={styles.secondaryActionText}>Chọn bộ đề khác</Text>
          </Touchable>
        </ScrollView>
        <Confetti active={celebrating} onDone={() => setCelebrating(false)} />
      </SafeAreaView>
    );
  }

  if (!currentQ) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <Header title="Quiz" showBack={true} onBack={backToList} />
        <View style={styles.emptyState}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </SafeAreaView>
    );
  }

  // ───────────────────────── Làm bài ─────────────────────────
  const lowTime = timeLeft != null && timeLeft <= 30;
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <Header
        title={`Câu ${currentIndex + 1}/${questions.length}`}
        showBack={true}
        onBack={confirmLeave}
        rightComponent={
          timeLeft != null ? (
            <View style={[styles.timerBadge, lowTime && styles.timerBadgeLow]}>
              <MaterialIcons name="timer" size={14} color={lowTime ? '#fff' : COLORS.onSecondaryFixed} />
              <Text style={[styles.timerText, lowTime && { color: '#fff' }]}>{formatTime(timeLeft)}</Text>
            </View>
          ) : null
        }
      />

      {/* Progress Bar */}
      <View style={styles.topProgressTrack}>
        <View
          style={[
            styles.topProgressFill,
            { width: `${((currentIndex + 1) / questions.length) * 100}%` },
          ]}
        />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!!activeQuiz && (
          <Text style={styles.quizNameLine} numberOfLines={1}>{activeQuiz.emoji} {activeQuiz.title}</Text>
        )}

        {/* Ảnh ký hiệu: chỉ hiện khi câu hỏi có ký hiệu minh họa, hoặc ở quiz ngẫu nhiên */}
        {currentQ.videoUrl ? (
          <View style={styles.quizVideo}>
            <VideoPlayer key={currentQ.id} uri={currentQ.videoUrl} poster={currentQ.videoThumb} height={200} />
          </View>
        ) : !!currentQ.videoThumb && (
          <View style={styles.videoPlayerBox}>
            {currentQ.videoThumb ? (
              <Image source={{ uri: currentQ.videoThumb }} style={styles.videoImg} />
            ) : (
              <View style={[styles.videoImg, styles.videoPlaceholder]}>
                <MaterialIcons name="sign-language" size={56} color={COLORS.outline} />
              </View>
            )}
          </View>
        )}

        {/* Question Title */}
        <View style={styles.questionCard}>
          <Text style={styles.questionText}>{currentQ.question}</Text>
          {!!currentQ.hint && isSubmitted === false && (
            <Text style={styles.hintText}>💡 {currentQ.hint}</Text>
          )}
        </View>

        {/* Interactive Choices */}
        <View style={styles.choicesCol}>
          {currentQ.options.map((option) => {
            const isSelected = selectedOption?.id === option.id;
            const isCorrectOption = option.isCorrect === true;

            let cardStyle = styles.choiceCardDefault;
            let badgeStyle = styles.choiceBadgeDefault;
            let textStyle = styles.choiceTextDefault;

            if (isSubmitted) {
              if (isCorrectOption) {
                cardStyle = styles.choiceCardCorrect;
                badgeStyle = styles.choiceBadgeCorrect;
                textStyle = styles.choiceTextCorrect;
              } else if (isSelected && !isCorrectOption) {
                cardStyle = styles.choiceCardWrong;
                badgeStyle = styles.choiceBadgeWrong;
                textStyle = styles.choiceTextWrong;
              }
            }

            return (
              <Shake key={option.id} trigger={isSubmitted && isSelected && !isCorrectOption}>
              <Touchable
                style={[styles.choiceCard, cardStyle]}
                onPress={() => handleSelect(option)}
                haptic={false}
                disabled={checking || (isSubmitted && !isCorrectOption && !isSelected)}
              >
                <View style={[styles.choiceLeftRow, { flex: 1 }]}>
                  <View style={[styles.choiceBadge, badgeStyle]}>
                    <Text style={styles.choiceBadgeText}>{option.id}</Text>
                  </View>
                  {!!option.image && (
                    <Image source={{ uri: option.image }} style={styles.choiceImage} accessibilityLabel={`Đáp án ${option.id}`} />
                  )}
                  {!!option.text && (
                    <Text style={[styles.choiceText, textStyle, { flex: 1 }]}>{option.text}</Text>
                  )}
                </View>

                {isSubmitted && isCorrectOption && (
                  <PopIn style={styles.correctBanner}>
                    <MaterialIcons name="check-circle" size={16} color={COLORS.onTertiary} />
                    <Text style={styles.correctBannerText}>ĐÚNG! 🎉</Text>
                  </PopIn>
                )}

                {isSubmitted && isSelected && !isCorrectOption && (
                  <View style={styles.wrongBanner}>
                    <MaterialIcons name="cancel" size={16} color={COLORS.error} />
                  </View>
                )}

                {!isSubmitted && (checking && isSelected ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <MaterialIcons
                    name="radio-button-unchecked"
                    size={20}
                    color={COLORS.outlineVariant}
                  />
                ))}
              </Touchable>
              </Shake>
            );
          })}
        </View>

        {/* Explanation Card upon submission */}
        {isSubmitted && (
          <PopIn style={styles.feedbackBanner} popKey={currentIndex}>
            <View style={styles.feedbackBannerHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <MaterialIcons
                  name={selectedOption?.isCorrect ? 'thumb-up' : 'info'}
                  size={20}
                  color={selectedOption?.isCorrect ? COLORS.tertiaryContainer : COLORS.secondary}
                />
                <Text style={styles.feedbackHeading}>
                  {selectedOption?.isCorrect
                    ? typeof currentQ.points === 'number'
                      ? `Tuyệt vời! +${currentQ.points} điểm`
                      : 'Chính xác! 🎉'
                    : 'Giải thích đáp án'}
                </Text>
              </View>
            </View>
            {!!currentQ.explanation && (
              <Text style={styles.feedbackExplanation}>{currentQ.explanation}</Text>
            )}
          </PopIn>
        )}
      </ScrollView>

      {/* Bottom Sticky Action Bar */}
      {isSubmitted && (
        <View style={styles.bottomBar}>
          <Touchable style={styles.continueButton} onPress={handleNext} haptic="light" disabled={finishing}>
            {finishing ? (
              <ActivityIndicator color={COLORS.onPrimary} />
            ) : (
              <>
                <Text style={styles.continueButtonText}>
                  {currentIndex + 1 < questions.length ? 'Tiếp tục câu sau' : 'Nộp bài & xem kết quả'}
                </Text>
                <MaterialIcons name="arrow-forward" size={20} color={COLORS.onPrimary} />
              </>
            )}
          </Touchable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  listHeadRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  historyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: RADIUS.full,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
  },
  historyBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.primaryContainer,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.onPrimary,
    flexShrink: 1,
  },
  filterClear: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  bestChipPass: {
    backgroundColor: COLORS.tertiaryFixed,
  },
  bestChipTry: {
    backgroundColor: COLORS.secondaryFixed,
  },
  historyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: 14,
    borderRadius: RADIUS.xl,
    backgroundColor: COLORS.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    ...SHADOWS.sm,
  },
  historyNote: {
    fontSize: 11,
    color: COLORS.outline,
  },
  scoreBadge: {
    minWidth: 64,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
  },
  scorePass: {
    backgroundColor: COLORS.tertiaryFixed,
  },
  scoreFail: {
    backgroundColor: COLORS.errorContainer,
  },
  scoreText: {
    fontSize: 16,
    fontWeight: '800',
  },
  scoreSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  quizVideo: {
    marginBottom: SPACING.md,
  },
  listContent: {
    paddingHorizontal: SPACING.margin,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xl * 2,
    gap: SPACING.sm,
  },
  listHeading: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.onSurface,
  },
  listSub: {
    fontSize: 13,
    color: COLORS.onSurfaceVariant,
    marginBottom: SPACING.sm,
  },
  listError: {
    fontSize: 13,
    color: COLORS.error,
    textAlign: 'center',
    marginTop: SPACING.md,
  },
  quizCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: 14,
    borderRadius: RADIUS.xl,
    backgroundColor: COLORS.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    ...SHADOWS.sm,
  },
  randomCard: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
    marginBottom: SPACING.sm,
  },
  quizEmojiBox: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  randomEmojiBox: {
    backgroundColor: COLORS.primaryContainer,
  },
  quizEmoji: {
    fontSize: 24,
  },
  quizCardBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  quizCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  quizCardDesc: {
    fontSize: 13,
    color: COLORS.onSurfaceVariant,
    lineHeight: 18,
  },
  quizCardMeta: {
    fontSize: 12,
  },
  quizMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceContainer,
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.onSurfaceVariant,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quizNameLine: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.onSurfaceVariant,
    marginBottom: SPACING.sm,
  },
  timerBadgeLow: {
    backgroundColor: COLORS.error,
  },
  passPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    marginTop: -SPACING.md,
  },
  passPillOk: {
    backgroundColor: COLORS.tertiaryFixed,
  },
  passPillFail: {
    backgroundColor: COLORS.errorContainer,
  },
  passPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  rewardLine: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.tertiaryContainer,
    textAlign: 'center',
    marginTop: SPACING.sm,
  },
  savedNote: {
    fontSize: 12,
    color: COLORS.onSurfaceVariant,
    textAlign: 'center',
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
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
  choiceImage: {
    width: 96,
    height: 72,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceContainerHigh,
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
