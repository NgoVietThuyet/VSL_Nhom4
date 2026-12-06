package com.example.demo;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.ResultSet;

import static org.junit.jupiter.api.Assertions.*;

/** Runs the real migrations on a throwaway Postgres that already has the legacy schema (like Neon). */
class MigrationTest {

    private static final String LEGACY_SCHEMA = """
            CREATE TABLE users (user_id BIGINT PRIMARY KEY);
            CREATE TABLE topics (topic_id BIGINT PRIMARY KEY);
            CREATE TABLE signs (sign_id BIGINT PRIMARY KEY, name_vi VARCHAR(200), is_active BOOLEAN DEFAULT TRUE);
            CREATE TABLE quiz_attempts (attempt_id BIGINT PRIMARY KEY);
            """;

    private static Flyway flyway(DataSource ds) {
        // Same settings as application.yml
        return Flyway.configure().dataSource(ds).locations("classpath:db/migration")
                .baselineOnMigrate(true).baselineVersion("1").load();
    }

    private static boolean tableExists(Connection c, String table) throws Exception {
        try (ResultSet rs = c.getMetaData().getTables(null, "public", table, null)) { return rs.next(); }
    }

    @Test
    void migrationsCreateNewTablesOnExistingDatabaseAndAreIdempotent() throws Exception {
        try (EmbeddedPostgres pg = EmbeddedPostgres.start()) {
            DataSource ds = pg.getPostgresDatabase();
            try (Connection c = ds.getConnection()) { c.createStatement().execute(LEGACY_SCHEMA); }

            assertEquals(4, flyway(ds).migrate().migrationsExecuted);
            try (Connection c = ds.getConnection()) {
                assertTrue(tableExists(c, "recognition_sessions"));
                assertTrue(tableExists(c, "quiz_sessions"));
                assertTrue(tableExists(c, "quizzes"));
                assertTrue(tableExists(c, "quiz_questions"));
                assertTrue(tableExists(c, "quiz_options"));
                assertTrue(tableExists(c, "system_configs"));
            }
            assertEquals(0, flyway(ds).migrate().migrationsExecuted, "second boot must not re-run anything");
        }
    }

    @Test
    void tablesCreatedEarlierByHandAreNotAnError() throws Exception {
        try (EmbeddedPostgres pg = EmbeddedPostgres.start()) {
            DataSource ds = pg.getPostgresDatabase();
            try (Connection c = ds.getConnection()) {
                c.createStatement().execute(LEGACY_SCHEMA);
                // e.g. someone already ran DDL_AUTO=update or psql before Flyway existed
                c.createStatement().execute("CREATE TABLE quiz_sessions (id UUID PRIMARY KEY, user_id BIGINT NOT NULL,"
                        + " topic_id BIGINT, created_at TIMESTAMPTZ NOT NULL, completed_at TIMESTAMPTZ,"
                        + " questions_json TEXT NOT NULL, answers_json TEXT NOT NULL, attempt_id BIGINT)");
            }
            assertEquals(4, flyway(ds).migrate().migrationsExecuted);
        }
    }
}
