package com.example.demo.service;

import com.example.demo.dto.request.quiz.QuizAnswerRequest;
import com.example.demo.dto.request.quiz.QuizUpsertRequest;
import com.example.demo.entities.*;
import com.example.demo.repository.*;
import com.example.demo.shared.exception.BadRequestException;
import com.example.demo.shared.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Bộ đề Quiz do admin quản lý (bảng QUIZZES / QUIZ_QUESTIONS / QUIZ_OPTIONS)
 * và luồng làm bài của học viên.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class QuizSetService {

    private static final String[] LABELS = {"A", "B", "C", "D"};
    private static final int MIN_OPTIONS = 2;
    private static final int MAX_OPTIONS = 4;

    private final QuizRepository quizRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TopicRepository topicRepository;
    private final SignRepository signRepository;
    private final UserRepository userRepository;
    private final LearnerRewardService learnerRewardService;
    private final SystemConfigService systemConfigService;

    /** Điểm đạt cho bộ đề không ghi điểm đạt riêng và cho Quiz ngẫu nhiên (Admin > Hệ thống). */
    public int defaultPassScore() {
        return systemConfigService.getInt(SystemConfigService.QUIZ_PASS_SCORE);
    }

    // ───────────────────────────── Admin ─────────────────────────────

    public List<Map<String, Object>> listForAdmin() {
        Map<Long, Object[]> stats = new HashMap<>();
        for (Object[] row : quizAttemptRepository.statsByQuiz()) {
            stats.put((Long) row[0], row);
        }
        return quizRepository.findAllOrdered().stream().map(q -> {
            Map<String, Object> m = summary(q);
            Object[] s = stats.get(q.getQuizId());
            m.put("attemptCount", s != null ? s[1] : 0L);
            m.put("averageScore", s != null && s[2] != null
                    ? BigDecimal.valueOf(((Number) s[2]).doubleValue()).setScale(1, RoundingMode.HALF_UP)
                    : null);
            return m;
        }).collect(Collectors.toList());
    }

    public Map<String, Object> getForAdmin(Long id) {
        return detail(find(id), true);
    }

    @Transactional
    public Map<String, Object> create(QuizUpsertRequest req) {
        Quiz quiz = new Quiz();
        if (req.getDisplayOrder() == null) {
            req.setDisplayOrder(quizRepository.findMaxDisplayOrder() + 1);
        }
        apply(quiz, req);
        return detail(quizRepository.save(quiz), true);
    }

    @Transactional
    public Map<String, Object> update(Long id, QuizUpsertRequest req) {
        Quiz quiz = find(id);
        apply(quiz, req);
        return detail(quizRepository.save(quiz), true);
    }

    @Transactional
    public Map<String, Object> togglePublish(Long id) {
        Quiz quiz = find(id);
        boolean next = !Boolean.TRUE.equals(quiz.getIsPublished());
        if (next && quiz.getQuestions().isEmpty()) {
            throw new BadRequestException("Bộ đề chưa có câu hỏi nào, không thể xuất bản");
        }
        quiz.setIsPublished(next);
        return summary(quizRepository.save(quiz));
    }

    @Transactional
    public void delete(Long id) {
        quizRepository.delete(find(id));
    }

    /**
     * Sinh bản nháp (chưa lưu) từ các ký hiệu: xem ký hiệu -> chọn nghĩa.
     * Admin chỉnh sửa trong form rồi mới lưu.
     */
    public Map<String, Object> generateDraft(Long topicId, int count) {
        List<Sign> all = signRepository.findAll().stream()
                .filter(s -> Boolean.TRUE.equals(s.getIsActive())).collect(Collectors.toList());
        List<Sign> pool = topicId != null
                ? all.stream().filter(s -> s.getTopic() != null && topicId.equals(s.getTopic().getTopicId())).collect(Collectors.toList())
                : new ArrayList<>(all);
        if (pool.isEmpty()) {
            throw new BadRequestException("Chủ đề chưa có ký hiệu nào để sinh câu hỏi");
        }
        List<Sign> picked = new ArrayList<>(pool);
        Collections.shuffle(picked);
        picked = picked.subList(0, Math.min(Math.max(count, 1), picked.size()));

        List<Map<String, Object>> questions = new ArrayList<>();
        for (Sign s : picked) {
            // Ưu tiên đáp án nhiễu cùng chủ đề, thiếu thì lấy chủ đề khác
            List<Sign> candidates = new ArrayList<>(pool);
            Collections.shuffle(candidates);
            List<Sign> others = new ArrayList<>(all);
            Collections.shuffle(others);
            candidates.addAll(others);

            List<String> distractors = new ArrayList<>();
            for (Sign o : candidates) {
                if (distractors.size() >= MAX_OPTIONS - 1) break;
                if (!o.getNameVi().equals(s.getNameVi()) && !distractors.contains(o.getNameVi())) {
                    distractors.add(o.getNameVi());
                }
            }
            List<Map<String, Object>> options = new ArrayList<>();
            options.add(optionDraft(s.getNameVi(), true));
            distractors.forEach(d -> options.add(optionDraft(d, false)));
            Collections.shuffle(options);

            Map<String, Object> q = new LinkedHashMap<>();
            q.put("signId", s.getSignId());
            q.put("signName", s.getNameVi());
            q.put("videoThumb", s.getVideoThumb());
            q.put("questionText", "Ký hiệu trong hình có ý nghĩa gì?");
            q.put("explanation", s.getNameVi() + (s.getDescription() != null && !s.getDescription().isBlank()
                    ? ": " + s.getDescription() : "."));
            q.put("points", 10);
            q.put("options", options);
            questions.add(q);
        }

        Topic topic = topicId != null ? topicRepository.findById(topicId).orElse(null) : null;
        Map<String, Object> draft = new LinkedHashMap<>();
        draft.put("topicId", topicId);
        draft.put("title", topic != null ? "Quiz: " + topic.getName() : "Quiz tổng hợp");
        draft.put("emoji", topic != null ? topic.getEmoji() : "🏆");
        draft.put("questions", questions);
        return draft;
    }

    /** Danh sách ký hiệu gọn để admin chọn minh họa cho câu hỏi. */
    public List<Map<String, Object>> signOptions(Long topicId) {
        return signRepository.findAll().stream()
                .filter(s -> Boolean.TRUE.equals(s.getIsActive()))
                .filter(s -> topicId == null || (s.getTopic() != null && topicId.equals(s.getTopic().getTopicId())))
                .sorted(Comparator.comparing(Sign::getNameVi))
                .map(s -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("signId", s.getSignId());
                    m.put("nameVi", s.getNameVi());
                    m.put("videoThumb", s.getVideoThumb());
                    m.put("topicName", s.getTopic() != null ? s.getTopic().getName() : null);
                    return m;
                }).collect(Collectors.toList());
    }

    // ──────────────────────────── Học viên ────────────────────────────

    /** userEmail != null: kèm kết quả của học viên (myAttempts, myBestScore, myPassed). */
    public List<Map<String, Object>> listPublished(String userEmail) {
        User user = userEmail != null ? userRepository.findByEmail(userEmail).orElse(null) : null;
        Map<Long, Object[]> mine = new HashMap<>();
        if (user != null) {
            for (Object[] row : quizAttemptRepository.myStatsByQuiz(user.getUserId())) mine.put((Long) row[0], row);
        }
        return quizRepository.findPublishedOrdered().stream()
                .filter(q -> !q.getQuestions().isEmpty())
                .map(q -> {
                    Map<String, Object> m = summary(q);
                    if (user != null) {
                        Object[] s = mine.get(q.getQuizId());
                        BigDecimal best = s != null ? (BigDecimal) s[2] : null;
                        m.put("myAttempts", s != null ? s[1] : 0L);
                        m.put("myBestScore", best != null ? best.setScale(0, RoundingMode.HALF_UP) : null);
                        m.put("myPassed", best != null && best.compareTo(BigDecimal.valueOf(q.getPassScore())) >= 0);
                    }
                    return m;
                })
                .collect(Collectors.toList());
    }

    /** Lịch sử làm bài của học viên (30 lượt gần nhất): bộ đề do admin soạn và Quiz ngẫu nhiên (quizId = null). */
    public List<Map<String, Object>> myHistory(String userEmail) {
        User user = userEmail != null ? userRepository.findByEmail(userEmail).orElse(null) : null;
        if (user == null) {
            throw new com.example.demo.shared.exception.AppException(
                    com.example.demo.shared.exception.ErrorCode.UNAUTHENTICATED);
        }
        int randomPassScore = defaultPassScore();
        return quizAttemptRepository.findTop30ByUser_UserIdOrderByStartedAtDesc(user.getUserId())
                .stream().map(a -> {
                    Quiz q = a.getQuiz();
                    int passScore = q != null ? q.getPassScore() : randomPassScore;
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("attemptId", a.getAttemptId());
                    m.put("quizId", q != null ? q.getQuizId() : null);
                    m.put("quizTitle", q != null ? q.getTitle()
                            : "Quiz ngẫu nhiên" + (a.getTopic() != null ? ": " + a.getTopic().getName() : ""));
                    m.put("quizEmoji", q != null ? q.getEmoji() : null);
                    m.put("random", q == null);
                    m.put("score", a.getScore());
                    m.put("correctAnswers", a.getCorrectAnswers());
                    m.put("totalQuestions", a.getTotalQuestions());
                    m.put("passScore", passScore);
                    m.put("passed", a.getScore() != null
                            && a.getScore().compareTo(BigDecimal.valueOf(passScore)) >= 0);
                    m.put("completedAt", a.getCompletedAt() != null ? a.getCompletedAt() : a.getStartedAt());
                    m.put("published", q != null && Boolean.TRUE.equals(q.getIsPublished()));
                    return m;
                }).collect(Collectors.toList());
    }

    public Map<String, Object> getForLearner(Long id) {
        return detail(findPublished(id), false);
    }

    /** Kiểm tra một câu ngay khi học viên chọn (không lưu); điểm chính thức chấm ở submit. */
    public Map<String, Object> checkAnswer(Long quizId, Long questionId, Long optionId) {
        Quiz quiz = findPublished(quizId);
        QuizQuestion q = quiz.getQuestions().stream()
                .filter(x -> x.getQuestionId().equals(questionId)).findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Question", "id", questionId));
        QuizOption correct = q.getOptions().stream()
                .filter(o -> Boolean.TRUE.equals(o.getIsCorrect())).findFirst().orElse(null);
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("questionId", questionId);
        r.put("selectedOptionId", optionId);
        r.put("correctOptionId", correct != null ? correct.getOptionId() : null);
        r.put("isCorrect", correct != null && correct.getOptionId().equals(optionId));
        r.put("explanation", q.getExplanation());
        return r;
    }

    @Transactional
    public Map<String, Object> submit(Long id, QuizAnswerRequest req, String userEmail) {
        Quiz quiz = findPublished(id);
        Map<Long, Long> chosen = new HashMap<>();
        if (req != null && req.getAnswers() != null) {
            for (QuizAnswerRequest.Answer a : req.getAnswers()) {
                if (a.getQuestionId() != null) chosen.put(a.getQuestionId(), a.getOptionId());
            }
        }

        int totalPoints = 0, earned = 0, correctCount = 0;
        List<Map<String, Object>> results = new ArrayList<>();
        for (QuizQuestion q : quiz.getQuestions()) {
            int pts = q.getPoints() != null ? q.getPoints() : 0;
            totalPoints += pts;
            Long selected = chosen.get(q.getQuestionId());
            QuizOption correct = q.getOptions().stream()
                    .filter(o -> Boolean.TRUE.equals(o.getIsCorrect())).findFirst().orElse(null);
            boolean ok = correct != null && correct.getOptionId().equals(selected);
            if (ok) {
                earned += pts;
                correctCount++;
            }
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("questionId", q.getQuestionId());
            r.put("selectedOptionId", selected);
            r.put("correctOptionId", correct != null ? correct.getOptionId() : null);
            r.put("isCorrect", ok);
            r.put("explanation", q.getExplanation());
            results.add(r);
        }

        BigDecimal score = totalPoints > 0
                ? BigDecimal.valueOf(earned * 100.0 / totalPoints).setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        boolean passed = score.compareTo(BigDecimal.valueOf(quiz.getPassScore())) >= 0;

        Long attemptId = null;
        Map<String, Object> reward = null;
        User user = userEmail != null ? userRepository.findByEmail(userEmail).orElse(null) : null;
        if (user != null) {
            // Chỉ thưởng XP cho số câu đúng vượt kỷ lục cũ của học viên ở bộ đề này
            Integer previousBest = quizAttemptRepository.findBestCorrectAnswers(user.getUserId(), quiz.getQuizId());
            int newlyCorrect = Math.max(0, correctCount - (previousBest != null ? previousBest : 0));
            LocalDateTime now = LocalDateTime.now();
            QuizAttempt attempt = QuizAttempt.builder()
                    .user(user)
                    .topic(quiz.getTopic())
                    .quiz(quiz)
                    .score(score)
                    .totalQuestions(quiz.getQuestions().size())
                    .correctAnswers(correctCount)
                    .startedAt(req != null && req.getStartedAt() != null ? req.getStartedAt() : now)
                    .completedAt(now)
                    .build();
            attemptId = quizAttemptRepository.save(attempt).getAttemptId();
            reward = learnerRewardService.reward(user, newlyCorrect * learnerRewardService.xpPerQuizCorrect());
        }

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("quizId", quiz.getQuizId());
        res.put("attemptId", attemptId);
        res.put("score", score);
        res.put("earnedPoints", earned);
        res.put("totalPoints", totalPoints);
        res.put("correctAnswers", correctCount);
        res.put("totalQuestions", quiz.getQuestions().size());
        res.put("passScore", quiz.getPassScore());
        res.put("passed", passed);
        res.put("saved", attemptId != null);
        res.put("reward", reward);
        res.put("results", results);
        return res;
    }

    // ───────────────────────────── Helpers ─────────────────────────────

    private Quiz find(Long id) {
        return quizRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Quiz", "id", id));
    }

    private Quiz findPublished(Long id) {
        Quiz quiz = find(id);
        if (!Boolean.TRUE.equals(quiz.getIsPublished())) {
            throw new ResourceNotFoundException("Quiz", "id", id);
        }
        return quiz;
    }

    private void apply(Quiz quiz, QuizUpsertRequest req) {
        if (req.getTitle() == null || req.getTitle().isBlank()) {
            throw new BadRequestException("Tiêu đề quiz không được để trống");
        }
        List<QuizUpsertRequest.Question> qs = req.getQuestions() != null ? req.getQuestions() : List.of();
        if (Boolean.TRUE.equals(req.getIsPublished()) && qs.isEmpty()) {
            throw new BadRequestException("Bộ đề cần ít nhất 1 câu hỏi để xuất bản");
        }
        int passScore = req.getPassScore() != null ? req.getPassScore() : defaultPassScore();
        if (passScore < 0 || passScore > 100) {
            throw new BadRequestException("Điểm đạt phải trong khoảng 0–100");
        }
        if (req.getTimeLimitSec() != null && req.getTimeLimitSec() < 0) {
            throw new BadRequestException("Thời gian làm bài không hợp lệ");
        }

        quiz.setTitle(req.getTitle().trim());
        quiz.setDescription(blankToNull(req.getDescription()));
        quiz.setEmoji(blankToNull(req.getEmoji()));
        quiz.setTimeLimitSec(req.getTimeLimitSec() != null && req.getTimeLimitSec() > 0 ? req.getTimeLimitSec() : null);
        quiz.setPassScore(passScore);
        quiz.setIsPublished(Boolean.TRUE.equals(req.getIsPublished()));
        if (req.getDisplayOrder() != null) quiz.setDisplayOrder(req.getDisplayOrder());
        quiz.setTopic(req.getTopicId() != null
                ? topicRepository.findById(req.getTopicId())
                    .orElseThrow(() -> new ResourceNotFoundException("Topic", "id", req.getTopicId()))
                : null);

        // Kiểm tra hết trước khi đụng vào danh sách câu hỏi cũ
        List<QuizQuestion> built = new ArrayList<>();
        int order = 1;
        for (QuizUpsertRequest.Question rq : qs) {
            String label = "Câu " + order;
            if (rq.getQuestionText() == null || rq.getQuestionText().isBlank()) {
                throw new BadRequestException(label + ": nội dung câu hỏi không được để trống");
            }
            List<QuizUpsertRequest.Option> opts = rq.getOptions() == null ? List.of() : rq.getOptions().stream()
                    .filter(o -> o.getOptionText() != null && !o.getOptionText().isBlank())
                    .collect(Collectors.toList());
            if (opts.size() < MIN_OPTIONS || opts.size() > MAX_OPTIONS) {
                throw new BadRequestException(label + ": cần từ " + MIN_OPTIONS + " đến " + MAX_OPTIONS + " đáp án");
            }
            long correct = opts.stream().filter(o -> Boolean.TRUE.equals(o.getIsCorrect())).count();
            if (correct != 1) {
                throw new BadRequestException(label + ": phải có đúng 1 đáp án đúng");
            }

            QuizQuestion q = QuizQuestion.builder()
                    .quiz(quiz)
                    .sign(rq.getSignId() != null
                            ? signRepository.findById(rq.getSignId())
                                .orElseThrow(() -> new ResourceNotFoundException("Sign", "id", rq.getSignId()))
                            : null)
                    .questionText(rq.getQuestionText().trim())
                    .explanation(blankToNull(rq.getExplanation()))
                    .points(rq.getPoints() != null && rq.getPoints() > 0 ? rq.getPoints() : 10)
                    .displayOrder(order++)
                    .build();
            for (int i = 0; i < opts.size(); i++) {
                q.getOptions().add(QuizOption.builder()
                        .question(q)
                        .label(LABELS[i])
                        .optionText(opts.get(i).getOptionText().trim())
                        .isCorrect(Boolean.TRUE.equals(opts.get(i).getIsCorrect()))
                        .build());
            }
            built.add(q);
        }

        // Thay toàn bộ câu hỏi (orphanRemoval xóa câu cũ)
        quiz.getQuestions().clear();
        quiz.getQuestions().addAll(built);
    }

    private Map<String, Object> summary(Quiz q) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("quizId", q.getQuizId());
        m.put("title", q.getTitle());
        m.put("description", q.getDescription());
        m.put("emoji", q.getEmoji());
        m.put("timeLimitSec", q.getTimeLimitSec());
        m.put("passScore", q.getPassScore());
        m.put("isPublished", q.getIsPublished());
        m.put("displayOrder", q.getDisplayOrder());
        m.put("questionCount", q.getQuestions().size());
        m.put("totalPoints", q.getQuestions().stream().mapToInt(x -> x.getPoints() != null ? x.getPoints() : 0).sum());
        m.put("topicId", q.getTopic() != null ? q.getTopic().getTopicId() : null);
        m.put("topicName", q.getTopic() != null ? q.getTopic().getName() : null);
        m.put("topicEmoji", q.getTopic() != null ? q.getTopic().getEmoji() : null);
        m.put("updatedAt", q.getUpdatedAt() != null ? q.getUpdatedAt() : q.getCreatedAt());
        return m;
    }

    /** withAnswers=false: bản cho học viên, ẩn đáp án đúng, giải thích và tên ký hiệu. */
    private Map<String, Object> detail(Quiz quiz, boolean withAnswers) {
        Map<String, Object> m = summary(quiz);
        List<Map<String, Object>> questions = new ArrayList<>();
        for (QuizQuestion q : quiz.getQuestions()) {
            Map<String, Object> qm = new LinkedHashMap<>();
            qm.put("questionId", q.getQuestionId());
            qm.put("questionText", q.getQuestionText());
            qm.put("points", q.getPoints());
            Sign s = q.getSign();
            qm.put("signId", s != null ? s.getSignId() : null);
            qm.put("videoThumb", s != null ? s.getVideoThumb() : null);
            qm.put("videoUrl", s != null ? s.getVideoUrl() : null);
            if (withAnswers) {
                qm.put("signName", s != null ? s.getNameVi() : null);
                qm.put("explanation", q.getExplanation());
            }
            qm.put("options", q.getOptions().stream().map(o -> {
                Map<String, Object> om = new LinkedHashMap<>();
                om.put("optionId", o.getOptionId());
                om.put("label", o.getLabel());
                om.put("optionText", o.getOptionText());
                if (withAnswers) om.put("isCorrect", o.getIsCorrect());
                return om;
            }).collect(Collectors.toList()));
            questions.add(qm);
        }
        m.put("questions", questions);
        return m;
    }

    private static Map<String, Object> optionDraft(String text, boolean correct) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("optionText", text);
        m.put("isCorrect", correct);
        return m;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
