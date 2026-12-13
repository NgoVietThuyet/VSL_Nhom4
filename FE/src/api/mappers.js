// Chuyển SignResponse từ Backend sang dạng dữ liệu mà các màn hình sử dụng
export function mapSign(s) {
  let steps = [];
  try {
    if (s.stepsJson) steps = JSON.parse(s.stepsJson);
  } catch (e) {
    steps = [];
  }

  return {
    id: s.signId,
    signId: s.signId,
    topicId: s.topicId,
    topicName: s.topicName || '',
    word: s.nameVi || '',
    duration: s.duration || '',
    videoThumb: s.videoThumb,
    videoUrl: s.videoUrl,
    description: s.description || '',
    type: s.contentType || '',
    steps: Array.isArray(steps) ? steps : [],
    culturalNote: s.culturalNote || '',
  };
}

// Chuyển dữ liệu bài học từ Backend sang dạng dữ liệu mà các màn hình sử dụng
export function mapLesson(l) {
  return {
    id: l.lessonId,
    lessonId: l.lessonId,
    topicId: l.topicId,
    topicName: l.topicName || '',
    title: l.title || '',
    description: l.description || '',
    objectives: l.objectives || '',
    videoUrl: l.videoUrl,
    videoThumb: l.videoThumb,
    duration: l.duration || '',
    difficulty: l.difficulty ?? 1,
    estimatedMinutes: l.estimatedMinutes,
    signsCount: l.signsCount ?? (Array.isArray(l.signs) ? l.signs.length : 0),
    masteredCount: l.masteredCount,
    progress: l.progress,
    // Chi tiết bài học: mỗi phần tử gồm { sign, status, masteryScore }
    signs: Array.isArray(l.signs)
      ? l.signs.map((item) => ({ ...mapSign(item.sign), status: item.status || 'unlearned' }))
      : [],
  };
}

// Bộ đề Quiz (danh sách)
export function mapQuizSummary(q) {
  return {
    quizId: q.quizId,
    title: q.title || '',
    description: q.description || '',
    emoji: q.emoji || '📝',
    timeLimitSec: q.timeLimitSec || null,
    passScore: q.passScore ?? null, // BE luôn trả điểm đạt của bộ đề
    questionCount: q.questionCount || 0,
    topicId: q.topicId ?? null,
    topicName: q.topicName || '',
    // Kết quả của tôi (chỉ có khi đã đăng nhập)
    myAttempts: q.myAttempts ?? 0,
    myBestScore: q.myBestScore != null ? Number(q.myBestScore) : null,
    myPassed: !!q.myPassed,
  };
}

// Câu hỏi của bộ đề -> cùng dạng với câu hỏi sinh ngẫu nhiên trong QuizScreen.
// Đáp án đúng không có sẵn: isCorrect = null cho tới khi BE kiểm tra.
export function mapQuizQuestion(q) {
  return {
    id: `db_${q.questionId}`,
    questionId: q.questionId,
    question: q.questionText || '',
    videoThumb: q.videoThumb || null,
    videoUrl: q.videoUrl || null,
    hint: '',
    options: (q.options || []).map((o) => ({
      id: o.label,
      optionId: o.optionId,
      text: o.optionText,
      isCorrect: null,
    })),
    explanation: '',
    points: q.points || 10,
  };
}
