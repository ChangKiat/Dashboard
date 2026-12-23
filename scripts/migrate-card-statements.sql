-- Card statements: payment due day, the bank's figures and lines, and what was checked or moved.
-- Dashboard-only, additive, safe to run again. Needs the users table (AI Agent/scripts/migrate-users.sql).

-- Day of the month a card's payment is due.
CREATE TABLE IF NOT EXISTS card_due_days (
    account_id integer PRIMARY KEY REFERENCES payment_accounts(id) ON DELETE CASCADE,
    user_id integer NOT NULL REFERENCES users(id),
    due_day integer NOT NULL CHECK (due_day BETWEEN 1 AND 31)
);

-- One row per statement the user entered something for. period is the month label used by the
-- app's statement periods (statementPeriod.ts), as YYYY-MM.
CREATE TABLE IF NOT EXISTS card_statements (
    account_id integer NOT NULL REFERENCES payment_accounts(id) ON DELETE CASCADE,
    period text NOT NULL CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    user_id integer NOT NULL REFERENCES users(id),
    bank_total numeric(12, 2),
    -- [{date, description, amount, ignored?}]; amount is negative for money coming in.
    lines jsonb NOT NULL DEFAULT '[]',
    PRIMARY KEY (account_id, period)
);

-- An expense or income ("expense:12", "income:34") that was ticked, or put on another statement
-- than the one its date falls in.
CREATE TABLE IF NOT EXISTS card_statement_entries (
    account_id integer NOT NULL REFERENCES payment_accounts(id) ON DELETE CASCADE,
    entry_key text NOT NULL CHECK (entry_key ~ '^(expense|income):\d+$'),
    user_id integer NOT NULL REFERENCES users(id),
    period text CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    checked boolean NOT NULL DEFAULT false,
    PRIMARY KEY (account_id, entry_key)
);
