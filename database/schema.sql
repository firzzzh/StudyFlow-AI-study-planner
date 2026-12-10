-- StudyFlow AI database schema (SQLite)
-- The Flask app creates this schema automatically on first run via
-- SQLAlchemy. This file documents the structure and can be used to set the
-- database up manually:
--     sqlite3 database/studyflow.db < database/schema.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id                  INTEGER PRIMARY KEY,
    name                VARCHAR(120) NOT NULL,
    email               VARCHAR(255) NOT NULL UNIQUE,
    password_hash       VARCHAR(255) NOT NULL,
    daily_target_hours  FLOAT NOT NULL DEFAULT 4.0,
    created_at          DATETIME NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_users_email ON users (email);

CREATE TABLE IF NOT EXISTS subjects (
    id            INTEGER PRIMARY KEY,
    user_id       INTEGER NOT NULL,
    name          VARCHAR(120) NOT NULL,
    exam_date     DATE NOT NULL,
    target_grade  VARCHAR(20) NOT NULL DEFAULT 'A',
    color         VARCHAR(20) NOT NULL DEFAULT '#6366F1',
    created_at    DATETIME NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_subjects_user_id ON subjects (user_id);

CREATE TABLE IF NOT EXISTS topics (
    id              INTEGER PRIMARY KEY,
    subject_id      INTEGER NOT NULL,
    title           VARCHAR(160) NOT NULL,
    estimated_hours FLOAT NOT NULL DEFAULT 1.0,
    difficulty      VARCHAR(10) NOT NULL DEFAULT 'Medium',
    status          VARCHAR(20) NOT NULL DEFAULT 'Pending',
    focus_minutes   INTEGER NOT NULL DEFAULT 0,
    completed_at    DATETIME,
    created_at      DATETIME NOT NULL,
    FOREIGN KEY (subject_id) REFERENCES subjects (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_topics_subject_id ON topics (subject_id);

CREATE TABLE IF NOT EXISTS study_sessions (
    id           INTEGER PRIMARY KEY,
    user_id      INTEGER NOT NULL,
    topic_id     INTEGER NOT NULL,
    minutes      INTEGER NOT NULL DEFAULT 25,
    session_type VARCHAR(20) NOT NULL DEFAULT 'focus',
    studied_at   DATETIME NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (topic_id) REFERENCES topics (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_sessions_user_studied_at
    ON study_sessions (user_id, studied_at);

CREATE TABLE IF NOT EXISTS revision_reminders (
    id            INTEGER PRIMARY KEY,
    topic_id      INTEGER NOT NULL,
    due_date      DATE NOT NULL,
    interval_days INTEGER NOT NULL,
    completed     BOOLEAN NOT NULL DEFAULT 0,
    completed_at  DATETIME,
    created_at    DATETIME NOT NULL,
    FOREIGN KEY (topic_id) REFERENCES topics (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_revisions_due_date
    ON revision_reminders (due_date, completed);

CREATE TABLE IF NOT EXISTS scheduled_tasks (
    id              INTEGER PRIMARY KEY,
    user_id         INTEGER NOT NULL,
    topic_id        INTEGER NOT NULL,
    scheduled_date  DATE NOT NULL,
    planned_minutes INTEGER NOT NULL DEFAULT 30,
    done            BOOLEAN NOT NULL DEFAULT 0,
    created_at      DATETIME NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (topic_id) REFERENCES topics (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ix_tasks_user_date ON scheduled_tasks (user_id, scheduled_date);
