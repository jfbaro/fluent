-- One random key per tap for safe retries. Anonymous rows have the UTC day only (0150).
CREATE TABLE issue_attempts (
  id TEXT PRIMARY KEY,
  attempted_at INTEGER NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  details TEXT,
  CHECK ((user_id IS NULL) = (details IS NULL))
);
CREATE INDEX issue_attempts_by_attempted_at ON issue_attempts (attempted_at);
