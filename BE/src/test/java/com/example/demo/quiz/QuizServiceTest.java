package com.example.demo.quiz;

import com.example.demo.entities.QuizAttempt;
import com.example.demo.entities.Sign;
import com.example.demo.entities.User;
import com.example.demo.mapper.QuizAttemptMapper;
import com.example.demo.quiz.QuizModels.*;
import com.example.demo.recognition.AiInferenceClient;
import com.example.demo.recognition.PracticeSession;
import com.example.demo.recognition.PracticeSessionRepository;
import com.example.demo.recognition.RecognitionResult;
import com.example.demo.repository.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

import static com.example.demo.quiz.QuizModels.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class QuizServiceTest {
    @Mock QuizSessionRepository quizzes;
    @Mock QuizAttemptRepository attempts;
    @Mock PracticeSessionRepository practice;
    @Mock SignRepository signs;
    @Mock TopicRepository topics;
    @Mock UserRepository users;
    @Mock AiInferenceClient ai;
    final ObjectMapper json = new ObjectMapper();
    QuizService service;
    QuizSession stored;

    static Sign sign(long id, String word, String thumb, String description) {
        return Sign.builder().signId(id).nameVi(word).videoThumb(thumb).description(description).isActive(true).build();
    }

    @BeforeEach void setup() {
        service = new QuizService(quizzes, attempts, practice, signs, topics, users, ai, new QuizAttemptMapper(), json);
        service.setRandom(new Random(7));
        when(users.findByEmail("student")).thenReturn(Optional.of(User.builder().userId(2L).status(true).build()));
        when(signs.findAll()).thenReturn(List.of(
                sign(1, "A", "a.jpg", "Nắm tay, ngón cái áp bên cạnh"),
                sign(2, "B", "b.jpg", "Bốn ngón duỗi thẳng"),
                sign(3, "C", null, "Các ngón cong thành chữ C"),
                sign(4, "Xin chào", "hello.jpg", null),
                sign(5, "Trùng", "x.jpg", null), sign(6, "trùng", "y.jpg", null), // same word twice
                Sign.builder().signId(7L).nameVi("Ẩn").isActive(false).videoThumb("z.jpg").build()));
        when(ai.capabilities()).thenThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE));
        when(quizzes.save(any())).thenAnswer(inv -> stored = inv.getArgument(0));
        when(quizzes.findOwnedForUpdate(any(), eq(2L))).thenAnswer(inv -> Optional.ofNullable(stored));
        when(quizzes.findByIdAndUserId(any(), eq(2L))).thenAnswer(inv -> Optional.ofNullable(stored));
        when(attempts.save(any())).thenAnswer(inv -> { QuizAttempt a = inv.getArgument(0); a.setAttemptId(99L); return a; });
    }

    QuizView create(Boolean camera) { return service.create("student", new QuizRequest(null, 20, camera)); }

    @Test void createdQuizNeverLeaksAnswerKey() {
        QuizView quiz = create(false);
        assertEquals(5, quiz.questions().size(), "inactive and duplicate-word signs are skipped");
        Set<Long> seen = new HashSet<>();
        for (QuestionView q : quiz.questions()) {
            assertNull(q.answer());
            assertTrue(q.options().size() >= 2 && q.options().size() <= 4);
            assertEquals(q.options().size(), q.options().stream().map(OptionView::id).distinct().count());
            if (!SIGN_FROM_WORD.equals(q.type())) assertNull(q.word(), "word is the answer for " + q.type());
            if (SIGN_FROM_WORD.equals(q.type())) assertTrue(q.options().stream().allMatch(o -> o.text() == null));
            if (q.description() != null) assertFalse(q.description().toLowerCase().contains("chữ c ")); // masked
        }
        assertFalse(json.valueToTree(quiz).toString().contains("correctOptionId\":\""));
        quiz.questions().forEach(q -> assertTrue(seen.add((long) q.index())));
    }

    @Test void correctAndWrongAnswersAreGradedOnServerAndScoreSaved() throws Exception {
        QuizView quiz = create(false);
        List<Question> key = Arrays.asList(json.readValue(stored.getQuestionsJson(), Question[].class));
        String right = key.get(0).correctOptionId();
        String wrong = key.get(1).options().stream().map(Option::id)
                .filter(id -> !id.equals(key.get(1).correctOptionId())).findFirst().orElseThrow();

        AnswerView first = service.answer("student", quiz.id(), 0, new AnswerRequest(right, null, null));
        assertTrue(first.correct());
        assertEquals(right, first.correctOptionId());
        assertFalse(service.answer("student", quiz.id(), 1, new AnswerRequest(wrong, null, null)).correct());
        // a second answer to the same question cannot change the result
        assertFalse(service.answer("student", quiz.id(), 1, new AnswerRequest(key.get(1).correctOptionId(), null, null)).correct());

        QuizView done = service.complete("student", quiz.id());
        assertEquals(new Summary(new BigDecimal("20.00"), 5, 1, 0), done.summary()); // 3 unanswered = wrong
        ArgumentCaptor<QuizAttempt> saved = ArgumentCaptor.forClass(QuizAttempt.class);
        verify(attempts).save(saved.capture());
        assertEquals(5, saved.getValue().getTotalQuestions());
        assertEquals(1, saved.getValue().getCorrectAnswers());

        service.complete("student", quiz.id()); // idempotent
        verify(attempts, times(1)).save(any());
        var ex = assertThrows(ResponseStatusException.class,
                () -> service.answer("student", quiz.id(), 2, new AnswerRequest("A", null, null)));
        assertEquals(409, ex.getStatusCode().value());
    }

    @Test void invalidOptionAndExpiredQuizRejected() {
        QuizView quiz = create(false);
        var bad = assertThrows(ResponseStatusException.class,
                () -> service.answer("student", quiz.id(), 0, new AnswerRequest("Z", null, null)));
        assertEquals(400, bad.getStatusCode().value());
        stored.setCreatedAt(Instant.now().minusSeconds(QuizService.ANSWER_WINDOW_SECONDS + 1));
        var gone = assertThrows(ResponseStatusException.class,
                () -> service.answer("student", quiz.id(), 0, new AnswerRequest("A", null, null)));
        assertEquals(410, gone.getStatusCode().value());
    }

    @Test void noCameraQuestionsWhileRecognitionIsDown() {
        assertTrue(create(true).questions().stream().noneMatch(q -> PERFORM.equals(q.type())));
    }

    // ---- camera questions

    QuizView cameraQuiz() {
        reset(ai);
        Map<?, ?> caps = Map.of("landmarkerReady", true, "supportedSignIds", List.of(1, 2, 3, 4, 5));
        doReturn(caps).when(ai).capabilities();
        QuizView quiz = create(true);
        assertTrue(quiz.questions().stream().anyMatch(q -> PERFORM.equals(q.type())));
        return quiz;
    }

    QuestionView perform(QuizView quiz) {
        return quiz.questions().stream().filter(q -> PERFORM.equals(q.type())).findFirst().orElseThrow();
    }

    UUID session(long target, String status, Long predicted, Boolean passed, Instant created) throws Exception {
        var s = new PracticeSession();
        s.setId(UUID.randomUUID()); s.setUserId(2L); s.setTargetSignId(target); s.setCreatedAt(created);
        s.setResultJson(json.writeValueAsString(new RecognitionResult(status, predicted, "Khác", 0.9, null, passed,
                List.of(new RecognitionResult.Feedback("BEND", "Hãy duỗi ngón trỏ", List.of(5))), List.of(), "m", "r")));
        when(practice.findByIdAndUserId(s.getId(), 2L)).thenReturn(Optional.of(s));
        return s.getId();
    }

    @Test void cameraQuestionGradedFromPracticeSession() throws Exception {
        QuizView quiz = cameraQuiz();
        QuestionView q = perform(quiz);
        assertNotNull(q.word());
        assertNull(q.videoUrl());
        UUID wrongSign = session(q.targetSignId(), "recognized", q.targetSignId() + 100, null, Instant.now());
        AnswerView a = service.answer("student", quiz.id(), q.index(), new AnswerRequest(null, wrongSign, null));
        assertFalse(a.correct());
        assertTrue(a.graded());
        assertEquals(List.of("Hãy duỗi ngón trỏ"), a.feedback());
    }

    @Test void cameraRecognizedCorrectSignPasses() throws Exception {
        QuizView quiz = cameraQuiz();
        QuestionView q = perform(quiz);
        UUID ok = session(q.targetSignId(), "recognized", q.targetSignId(), null, Instant.now());
        assertTrue(service.answer("student", quiz.id(), q.index(), new AnswerRequest(null, ok, null)).correct());
    }

    @Test void cameraNoHandAsksForRetryWithoutStoring() throws Exception {
        QuizView quiz = cameraQuiz();
        QuestionView q = perform(quiz);
        String before = stored.getAnswersJson();
        AnswerView a = service.answer("student", quiz.id(), q.index(),
                new AnswerRequest(null, session(q.targetSignId(), "no_hand", null, null, Instant.now()), null));
        assertTrue(a.retry());
        assertFalse(a.answered());
        assertEquals(before, stored.getAnswersJson());
    }

    @Test void cameraModelUnavailableIsNotScored() throws Exception {
        QuizView quiz = cameraQuiz();
        QuestionView q = perform(quiz);
        AnswerView a = service.answer("student", quiz.id(), q.index(),
                new AnswerRequest(null, session(q.targetSignId(), "model_unavailable", null, null, Instant.now()), null));
        assertNull(a.correct());
        assertFalse(a.graded());
        assertEquals(1, service.complete("student", quiz.id()).summary().ungradedQuestions());
    }

    @Test void cameraSessionMustMatchTargetAndBeFresh() throws Exception {
        QuizView quiz = cameraQuiz();
        QuestionView q = perform(quiz);
        UUID other = session(q.targetSignId() + 100, "recognized", q.targetSignId() + 100, null, Instant.now());
        assertEquals(400, assertThrows(ResponseStatusException.class, () -> service.answer("student", quiz.id(),
                q.index(), new AnswerRequest(null, other, null))).getStatusCode().value());
        UUID old = session(q.targetSignId(), "recognized", q.targetSignId(), null, Instant.now().minusSeconds(3600));
        assertEquals(400, assertThrows(ResponseStatusException.class, () -> service.answer("student", quiz.id(),
                q.index(), new AnswerRequest(null, old, null))).getStatusCode().value());
    }

    @Test void maskHidesAnswerWord() {
        assertEquals("Các ngón cong thành chữ ___", QuizService.mask("Các ngón cong thành chữ C", "c"));
        assertNull(QuizService.mask("Xin chào", "xin chào"));
    }
}
