-- Dashboard scheduler preferences, one set per account. Existing schedules are preserved by default.
-- Needs the users table (AI Agent/scripts/migrate-users.sql). A table made by an earlier version of
-- this file has one set for everyone: AI Agent/scripts/migrate-per-user-jobs.sql converts it.
CREATE TABLE IF NOT EXISTS scheduler_settings (
    user_id integer NOT NULL REFERENCES users(id),
    name text NOT NULL CHECK (name IN ('fixed-bills', 'interest', 'nightly-check-in')),
    enabled boolean NOT NULL,
    at_minutes integer NOT NULL CHECK (at_minutes BETWEEN 0 AND 1439),
    PRIMARY KEY (user_id, name)
);
