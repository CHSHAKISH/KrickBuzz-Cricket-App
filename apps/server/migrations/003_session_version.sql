-- Tokens carry this number. Raising it cancels every token issued before.
ALTER TABLE users ADD COLUMN session_version integer NOT NULL DEFAULT 1;
