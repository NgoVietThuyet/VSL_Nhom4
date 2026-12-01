-- PostgreSQL: run once on the intended local/development database. No table drops.
CREATE TABLE IF NOT EXISTS recognition_sessions (
    id UUID PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(user_id),
    target_sign_id BIGINT NOT NULL REFERENCES signs(sign_id),
    created_at TIMESTAMPTZ NOT NULL,
    evaluated_at TIMESTAMPTZ,
    client_attempt_id UUID,
    result_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_recognition_sessions_user_created
    ON recognition_sessions(user_id, created_at DESC);
