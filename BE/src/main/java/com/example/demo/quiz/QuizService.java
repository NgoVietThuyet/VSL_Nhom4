package com.example.demo.quiz;

import com.example.demo.dto.response.quiz.QuizAttemptResponse;
import com.example.demo.entities.QuizAttempt;
import com.example.demo.entities.Sign;
import com.example.demo.entities.User;
import com.example.demo.mapper.QuizAttemptMapper;
import com.example.demo.quiz.QuizModels.*;
import com.example.demo.recognition.AiInferenceClient;
import com.example.demo.recognition.PracticeSession;
import com.example.demo.recognition.PracticeSessionRepository;
import com.example.demo.recognition.RecognitionResult;
import com.example.demo.repository.QuizAttemptRepository;
import com.example.demo.repository.SignRepository;
import com.example.demo.repository.TopicRepository;
import com.example.demo.repository.UserRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static com.example.demo.quiz.QuizModels.*;

/**
 * Server-generated, server-graded quizzes. The client never receives the answer key before answering
 * and never reports its own score. Camera questions are graded from a practice session that the
 * recognition service already evaluated.
 */
@Service
@RequiredArgsConstructor
public class QuizService {
    static final int DEFAULT_COUNT = 8, MIN_COUNT = 3, MAX_COUNT = 20;
    static final long ANSWER_WINDOW_SECONDS = 2 * 3600;
    private static final List<String> OPTION_IDS = List.of("A", "B", "C", "D");
    private static final TypeReference<List<Question>> QUESTIONS = new TypeReference<>() {};
    private static final TypeReference<Map<Integer, Answer>> ANSWERS = new TypeReference<>() {};

    private final QuizSessionRepository quizzes;
    private final QuizAttemptRepository attempts;
    private final PracticeSessionRepository practice;
    private final SignRepository signs;
    private final TopicRepository topics;
    private final UserRepository users;
    private final AiInferenceClient ai;
    private final QuizAttemptMapper attemptMapper;
    private final ObjectMapper json;
    private Random random = new Random();

    void setRandom(Random random) { this.random = random; }

    // ------------------------------------------------------------------ create

    @Transactional
    public QuizView create(String email, QuizRequest request) {
        User user = user(email);
        Long topicId = request == null ? null : request.topicId();
        int count = Math.max(MIN_COUNT, Math.min(MAX_COUNT,
                request == null || request.questionCount() == null ? DEFAULT_COUNT : request.questionCount()));
        boolean camera = request == null || !Boolean.FALSE.equals(request.includeCamera());

        if (topicId != null && !topics.existsById(topicId))
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy chủ đề");
        List<Sign> all = distinctByWord(shuffled(signs.findAll().stream().filter(QuizService::usable).toList()));
        List<Sign> pool = topicId == null ? all
                : distinctByWord(shuffled(signs.findByTopic_TopicIdAndIsActive(topicId, true).stream()
                        .filter(QuizService::usable).toList()));
        if (pool.isEmpty() || all.size() < 2)
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Chưa đủ ký hiệu để tạo bài quiz");

        Set<Long> supported = camera ? supportedSignIds() : Set.of();
        List<Sign> chosen = pool.subList(0, Math.min(count, pool.size()));
        int maxCamera = Math.max(1, chosen.size() / 3);
        List<Question> questions = new ArrayList<>();
        for (Sign sign : chosen) {
            Question question = null;
            if (maxCamera > 0 && supported.contains(sign.getSignId())) {
                question = perform(sign);
                maxCamera--;
            }
            if (question == null) question = choice(sign, pool, all);
            if (question != null) questions.add(question);
        }
        if (questions.isEmpty())
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Các ký hiệu chưa có video, hình hoặc mô tả để tạo câu hỏi");

        QuizSession quiz = new QuizSession();
        quiz.setId(UUID.randomUUID());
        quiz.setUserId(user.getUserId());
        quiz.setTopicId(topicId);
        quiz.setCreatedAt(Instant.now());
        quiz.setQuestionsJson(write(questions));
        quiz.setAnswersJson(write(Map.of()));
        quizzes.save(quiz);
        return view(quiz, questions, new HashMap<>());
    }

    private Question perform(Sign sign) {
        String word = sign.getNameVi().trim();
        return new Question(PERFORM, sign.getSignId(), word,
                "Hãy thực hiện ký hiệu \"" + word + "\" trước camera", null, null, null, List.of(), null,
                explanation(sign));
    }

    private Question choice(Sign sign, List<Sign> pool, List<Sign> all) {
        List<Sign> others = distractors(sign, pool, all, false);
        List<Sign> othersWithThumb = distractors(sign, pool, all, true);
        String masked = mask(sign.getDescription(), sign.getNameVi());
        List<String> types = new ArrayList<>();
        if (!others.isEmpty() && (notBlank(sign.getVideoUrl()) || notBlank(sign.getVideoThumb())))
            types.add(WORD_FROM_SIGN);
        if (!othersWithThumb.isEmpty() && notBlank(sign.getVideoThumb())) types.add(SIGN_FROM_WORD);
        if (!others.isEmpty() && notBlank(masked)) types.add(WORD_FROM_DESCRIPTION);
        if (types.isEmpty()) return null;

        String type = types.get(random.nextInt(types.size()));
        List<Sign> optionSigns = new ArrayList<>(SIGN_FROM_WORD.equals(type) ? othersWithThumb : others);
        optionSigns.add(sign);
        Collections.shuffle(optionSigns, random);
        List<Option> options = new ArrayList<>();
        String correct = null;
        for (int i = 0; i < optionSigns.size(); i++) {
            Sign s = optionSigns.get(i);
            options.add(new Option(OPTION_IDS.get(i), s.getSignId(), s.getNameVi().trim(),
                    SIGN_FROM_WORD.equals(type) ? s.getVideoThumb() : null));
            if (s == sign) correct = OPTION_IDS.get(i);
        }
        String word = sign.getNameVi().trim();
        String prompt = switch (type) {
            case WORD_FROM_SIGN -> "Ký hiệu trong video/hình có nghĩa là gì?";
            case SIGN_FROM_WORD -> "Hình nào là ký hiệu của \"" + word + "\"?";
            default -> "Mô tả sau là cách thực hiện ký hiệu nào?";
        };
        return new Question(type, sign.getSignId(), word, prompt, sign.getVideoUrl(), sign.getVideoThumb(),
                WORD_FROM_DESCRIPTION.equals(type) ? masked : null, options, correct, explanation(sign));
    }

    /** Up to three distractors with different words: same topic first, then the rest of the catalogue. */
    private static List<Sign> distractors(Sign sign, List<Sign> pool, List<Sign> all, boolean needThumb) {
        String word = key(sign);
        List<Sign> out = new ArrayList<>();
        Set<String> seen = new HashSet<>(Set.of(word));
        for (List<Sign> source : List.of(pool, all)) {
            for (Sign s : source) {
                if (out.size() == OPTION_IDS.size() - 1) return out;
                if ((!needThumb || notBlank(s.getVideoThumb())) && seen.add(key(s))) out.add(s);
            }
        }
        return out;
    }

    private Set<Long> supportedSignIds() {
        try {
            Map<?, ?> caps = ai.capabilities();
            if (caps == null || !Boolean.TRUE.equals(caps.get("landmarkerReady"))
                    || !(caps.get("supportedSignIds") instanceof Collection<?> ids)) return Set.of();
            Set<Long> out = new HashSet<>();
            for (Object id : ids) if (id instanceof Number n) out.add(n.longValue());
            return out;
        } catch (RuntimeException unavailable) {
            return Set.of(); // no camera questions while recognition is down
        }
    }

    // ------------------------------------------------------------------ answer

    @Transactional
    public AnswerView answer(String email, UUID id, int index, AnswerRequest request) {
        Long uid = user(email).getUserId();
        QuizSession quiz = quizzes.findOwnedForUpdate(id, uid)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bài quiz"));
        List<Question> questions = read(quiz.getQuestionsJson(), QUESTIONS);
        Map<Integer, Answer> answers = new HashMap<>(read(quiz.getAnswersJson(), ANSWERS));
        if (index < 0 || index >= questions.size())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không có câu hỏi này");
        Question question = questions.get(index);
        if (answers.containsKey(index)) return answerView(question, answers.get(index)); // first answer wins
        if (quiz.getCompletedAt() != null)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Bài quiz đã được nộp");
        if (quiz.getCreatedAt().isBefore(Instant.now().minusSeconds(ANSWER_WINDOW_SECONDS)))
            throw new ResponseStatusException(HttpStatus.GONE, "Bài quiz đã hết hạn, hãy tạo bài mới");

        boolean skip = request != null && Boolean.TRUE.equals(request.skip());
        Answer answer;
        if (PERFORM.equals(question.type())) {
            if (skip) {
                answer = supportedSignIds().contains(question.signId())
                        ? new Answer(null, null, false, "Bạn đã bỏ qua câu này. " + question.explanation(), List.of())
                        : new Answer(null, null, null,
                                "Hệ thống nhận diện chưa sẵn sàng nên câu này không tính điểm.", List.of());
            } else {
                if (request == null || request.practiceSessionId() == null)
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thiếu phiên luyện camera");
                answer = gradePerform(uid, quiz, answers, question, request.practiceSessionId());
                if (answer == null) return retryView(question);
            }
        } else if (skip) {
            answer = new Answer(null, null, false, question.explanation(), List.of());
        } else {
            String option = request == null ? null : request.optionId();
            if (question.options().stream().noneMatch(o -> o.id().equals(option)))
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Lựa chọn không hợp lệ");
            answer = new Answer(option, null, option.equals(question.correctOptionId()), question.explanation(), List.of());
        }
        answers.put(index, answer);
        quiz.setAnswersJson(write(answers));
        quizzes.save(quiz);
        return answerView(question, answer);
    }

    /** Returns null when the photo could not be judged (no hand / poor quality): the user retakes it. */
    private Answer gradePerform(Long uid, QuizSession quiz, Map<Integer, Answer> answers, Question question,
                                UUID sessionId) {
        PracticeSession session = practice.findByIdAndUserId(sessionId, uid)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phiên luyện"));
        if (!question.signId().equals(session.getTargetSignId()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Phiên luyện không đúng ký hiệu của câu hỏi");
        if (session.getCreatedAt().isBefore(quiz.getCreatedAt()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Phiên luyện được tạo trước bài quiz");
        if (answers.values().stream().anyMatch(a -> sessionId.equals(a.practiceSessionId())))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Phiên luyện đã được dùng cho câu khác");
        if (session.getResultJson() == null)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Phiên luyện chưa có kết quả");

        RecognitionResult result = read(session.getResultJson(), new TypeReference<>() {});
        List<String> feedback = result.feedback() == null ? List.of() : result.feedback().stream()
                .map(RecognitionResult.Feedback::message).filter(Objects::nonNull).limit(3).toList();
        String word = question.word();
        return switch (result.status()) {
            case "no_hand", "poor_quality" -> null;
            case "recognized" -> {
                boolean sameSign = question.signId().equals(result.predictedSignId());
                boolean correct = sameSign && !Boolean.FALSE.equals(result.passed());
                String text = correct ? "Chính xác! Hệ thống nhận ra ký hiệu \"" + word + "\"."
                        : sameSign ? "Đúng ký hiệu \"" + word + "\" nhưng tư thế tay chưa chuẩn."
                        : "Hệ thống nhận ra \"" + Objects.requireNonNullElse(result.predictedLabel(), "ký hiệu khác")
                          + "\" thay vì \"" + word + "\".";
                yield new Answer(null, sessionId, correct, text, feedback);
            }
            case "unknown" -> new Answer(null, sessionId, false,
                    "Hệ thống chưa nhận ra ký hiệu \"" + word + "\". " + question.explanation(), feedback);
            default -> new Answer(null, sessionId, null, // model/landmarker unavailable, unsupported
                    "Hệ thống chưa chấm được ký hiệu này nên câu này không tính điểm.", feedback);
        };
    }

    // ------------------------------------------------------------------ complete / read

    @Transactional
    public QuizView complete(String email, UUID id) {
        User user = user(email);
        QuizSession quiz = quizzes.findOwnedForUpdate(id, user.getUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bài quiz"));
        List<Question> questions = read(quiz.getQuestionsJson(), QUESTIONS);
        Map<Integer, Answer> answers = read(quiz.getAnswersJson(), ANSWERS);
        if (quiz.getCompletedAt() == null) {
            Summary summary = summarize(questions, answers);
            Instant now = Instant.now();
            QuizAttempt attempt = QuizAttempt.builder()
                    .user(user)
                    .topic(quiz.getTopicId() == null ? null : topics.findById(quiz.getTopicId()).orElse(null))
                    .score(summary.score())
                    .totalQuestions(summary.gradedQuestions())
                    .correctAnswers(summary.correctAnswers())
                    .startedAt(LocalDateTime.ofInstant(quiz.getCreatedAt(), ZoneId.systemDefault()))
                    .completedAt(LocalDateTime.ofInstant(now, ZoneId.systemDefault()))
                    .build();
            quiz.setAttemptId(attempts.save(attempt).getAttemptId());
            quiz.setCompletedAt(now);
            quizzes.save(quiz);
        }
        return view(quiz, questions, answers);
    }

    @Transactional(readOnly = true)
    public QuizView get(String email, UUID id) {
        QuizSession quiz = quizzes.findByIdAndUserId(id, user(email).getUserId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bài quiz"));
        return view(quiz, read(quiz.getQuestionsJson(), QUESTIONS), read(quiz.getAnswersJson(), ANSWERS));
    }

    @Transactional(readOnly = true)
    public List<QuizAttemptResponse> history(String email) {
        return attempts.findByUser_UserIdOrderByStartedAtDesc(user(email).getUserId()).stream()
                .limit(20).map(attemptMapper::toQuizAttemptResponse).toList();
    }

    /** Unanswered questions count as wrong; ungraded camera questions are excluded. */
    static Summary summarize(List<Question> questions, Map<Integer, Answer> answers) {
        int graded = 0, correct = 0, ungraded = 0;
        for (int i = 0; i < questions.size(); i++) {
            Answer a = answers.get(i);
            if (a != null && a.correct() == null) { ungraded++; continue; }
            graded++;
            if (a != null && a.correct()) correct++;
        }
        BigDecimal score = graded == 0 ? BigDecimal.ZERO
                : BigDecimal.valueOf(correct * 100L).divide(BigDecimal.valueOf(graded), 2, RoundingMode.HALF_UP);
        return new Summary(score, graded, correct, ungraded);
    }

    // ------------------------------------------------------------------ views

    private QuizView view(QuizSession quiz, List<Question> questions, Map<Integer, Answer> answers) {
        List<QuestionView> views = new ArrayList<>();
        for (int i = 0; i < questions.size(); i++) views.add(questionView(i, questions.get(i), answers.get(i)));
        return new QuizView(quiz.getId(), quiz.getTopicId(), quiz.getCreatedAt().toString(),
                quiz.getCompletedAt() == null ? null : quiz.getCompletedAt().toString(), views,
                quiz.getCompletedAt() == null ? null : summarize(questions, answers));
    }

    private static QuestionView questionView(int index, Question q, Answer a) {
        boolean answered = a != null;
        boolean wordVisible = answered || SIGN_FROM_WORD.equals(q.type()) || PERFORM.equals(q.type());
        boolean mediaVisible = answered || WORD_FROM_SIGN.equals(q.type());
        // Picture options carry no caption until answered, otherwise the answer is printed under the picture.
        List<OptionView> options = q.options().stream().map(o -> new OptionView(o.id(),
                SIGN_FROM_WORD.equals(q.type()) && !answered ? null : o.text(), o.videoThumb())).toList();
        return new QuestionView(index, q.type(), q.prompt(), wordVisible ? q.word() : null,
                mediaVisible ? q.videoUrl() : null, mediaVisible ? q.videoThumb() : null, q.description(),
                PERFORM.equals(q.type()) ? q.signId() : null, options, answered ? answerView(q, a) : null);
    }

    private static AnswerView answerView(Question q, Answer a) {
        return new AnswerView(true, a.correct(), a.correct() != null, false, a.optionId(), q.correctOptionId(),
                a.explanation(), a.feedback());
    }

    private static AnswerView retryView(Question q) {
        return new AnswerView(false, null, false, true, null, null,
                "Chưa thấy rõ bàn tay. Hãy chụp lại ký hiệu \"" + q.word() + "\".", List.of());
    }

    // ------------------------------------------------------------------ helpers

    private User user(String email) {
        return users.findByEmail(email).filter(u -> !Boolean.FALSE.equals(u.getStatus()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    private static boolean usable(Sign s) {
        return Boolean.TRUE.equals(s.getIsActive()) && notBlank(s.getNameVi());
    }

    private static String explanation(Sign sign) {
        String text = "Đáp án đúng: \"" + sign.getNameVi().trim() + "\".";
        return notBlank(sign.getDescription()) ? text + " " + sign.getDescription().trim() : text;
    }

    /** Hide the answer word inside a description, case-insensitively. Blank if nothing useful is left. */
    static String mask(String description, String word) {
        if (!notBlank(description) || !notBlank(word)) return null;
        // Whole words only: a one-letter answer such as "C" must not blank out letters inside other words.
        String masked = Pattern.compile("(?<![\\p{L}\\p{N}])" + Pattern.quote(word.trim()) + "(?![\\p{L}\\p{N}])",
                        Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE)
                .matcher(description.trim()).replaceAll(Matcher.quoteReplacement("___"));
        return masked.replace("___", "").isBlank() ? null : masked;
    }

    private static String key(Sign s) { return s.getNameVi().trim().toLowerCase(Locale.ROOT); }

    private static boolean notBlank(String s) { return s != null && !s.isBlank(); }

    private List<Sign> shuffled(List<Sign> list) {
        List<Sign> copy = new ArrayList<>(list);
        Collections.shuffle(copy, random);
        return copy;
    }

    private static List<Sign> distinctByWord(List<Sign> list) {
        Map<String, Sign> unique = new LinkedHashMap<>();
        for (Sign s : list) unique.putIfAbsent(key(s), s);
        return new ArrayList<>(unique.values());
    }

    private String write(Object value) {
        try { return json.writeValueAsString(value); }
        catch (JsonProcessingException ex) { throw new IllegalStateException("Không lưu được bài quiz", ex); }
    }

    private <T> T read(String value, TypeReference<T> type) {
        try { return json.readValue(value, type); }
        catch (JsonProcessingException ex) { throw new IllegalStateException("Không đọc được bài quiz", ex); }
    }
}
