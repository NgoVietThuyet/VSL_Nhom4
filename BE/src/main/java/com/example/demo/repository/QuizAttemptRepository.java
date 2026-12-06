package com.example.demo.repository;

import com.example.demo.entities.QuizAttempt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, Long> {
    List<QuizAttempt> findByUser_UserIdOrderByStartedAtDesc(Long userId);
    List<QuizAttempt> findByUser_UserIdAndTopic_TopicId(Long userId, Long topicId);
    List<QuizAttempt> findTop50ByOrderByStartedAtDesc();
    List<QuizAttempt> findTop10ByOrderByStartedAtDesc();

    // Số câu đúng cao nhất của một học viên trong một bộ đề (null = chưa làm lần nào)
    @org.springframework.data.jpa.repository.Query(
            "select max(q.correctAnswers) from QuizAttempt q where q.user.userId = :userId and q.quiz.quizId = :quizId")
    Integer findBestCorrectAnswers(@org.springframework.data.repository.query.Param("userId") Long userId,
                                   @org.springframework.data.repository.query.Param("quizId") Long quizId);

    // Số bộ đề khác nhau mà học viên đã đạt (điểm >= điểm đạt của bộ đề)
    @org.springframework.data.jpa.repository.Query(
            "select count(distinct q.quiz.quizId) from QuizAttempt q where q.user.userId = :userId"
                    + " and q.quiz is not null and q.score >= q.quiz.passScore")
    long countPassedQuizzes(@org.springframework.data.repository.query.Param("userId") Long userId);

    // Kết quả của một học viên theo từng bộ đề: [quizId, số lượt, điểm cao nhất]
    @org.springframework.data.jpa.repository.Query(
            "select q.quiz.quizId, count(q), max(q.score) from QuizAttempt q"
                    + " where q.user.userId = :userId and q.quiz is not null group by q.quiz.quizId")
    List<Object[]> myStatsByQuiz(@org.springframework.data.repository.query.Param("userId") Long userId);

    // Lịch sử làm bài của một học viên (bộ đề và Quiz ngẫu nhiên), mới nhất trước
    List<QuizAttempt> findTop30ByUser_UserIdOrderByStartedAtDesc(Long userId);

    // Số lượt đạt: so với điểm đạt của chính bộ đề; Quiz ngẫu nhiên (không có bộ đề) so với điểm đạt mặc định
    @org.springframework.data.jpa.repository.Query(
            "select count(a) from QuizAttempt a left join a.quiz z where a.score is not null and ("
                    + " (z is not null and a.score >= z.passScore)"
                    + " or (z is null and a.score >= :defaultPassScore))")
    long countPassedAttempts(@org.springframework.data.repository.query.Param("defaultPassScore") java.math.BigDecimal defaultPassScore);

    // Mỗi phần tử: [quizId, số lượt, điểm trung bình]
    @org.springframework.data.jpa.repository.Query(
            "select q.quiz.quizId, count(q), avg(q.score) from QuizAttempt q where q.quiz is not null group by q.quiz.quizId")
    List<Object[]> statsByQuiz();

    long countByStartedAtBetween(java.time.LocalDateTime start, java.time.LocalDateTime end);
    long countByScoreGreaterThanEqual(java.math.BigDecimal minScore);

    @org.springframework.data.jpa.repository.Query("select avg(q.score) from QuizAttempt q")
    java.math.BigDecimal averageScore();

    // Mỗi phần tử: [userId, thời điểm làm bài] — dùng để tính chuỗi ngày học
    @org.springframework.data.jpa.repository.Query(
            "select q.user.userId, q.startedAt from QuizAttempt q where q.startedAt >= :since")
    List<Object[]> findActivityTimesSince(
            @org.springframework.data.repository.query.Param("since") java.time.LocalDateTime since);

    @org.springframework.data.jpa.repository.Query(
            "select q.startedAt from QuizAttempt q where q.user.userId = :userId and q.startedAt >= :since")
    List<java.time.LocalDateTime> findActivityTimesOfUserSince(
            @org.springframework.data.repository.query.Param("userId") Long userId,
            @org.springframework.data.repository.query.Param("since") java.time.LocalDateTime since);
}
