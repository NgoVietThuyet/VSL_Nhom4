package com.example.demo.repository;

import com.example.demo.entities.Quiz;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface QuizRepository extends JpaRepository<Quiz, Long> {

    @Query("select q from Quiz q order by coalesce(q.displayOrder, 999999), q.quizId")
    List<Quiz> findAllOrdered();

    @Query("select q from Quiz q where q.isPublished = true order by coalesce(q.displayOrder, 999999), q.quizId")
    List<Quiz> findPublishedOrdered();

    @Query("select coalesce(max(q.displayOrder), 0) from Quiz q")
    Integer findMaxDisplayOrder();

    long countByIsPublished(Boolean isPublished);
}
