-- PostgreSQL: run once on the intended local/development database. No table drops.
-- Server-side quiz state. questions_json holds the answer key and is never sent to clients as-is.
CREATE TABLE IF NOT EXISTS quiz_sessions (
    id UUID PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    topic_id BIGINT REFERENCES topics(topic_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL,
    completed_at TIMESTAMPTZ,
    questions_json TEXT NOT NULL,
    answers_json TEXT NOT NULL,
    attempt_id BIGINT REFERENCES quiz_attempts(attempt_id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_user_created
    ON quiz_sessions(user_id, created_at DESC);
