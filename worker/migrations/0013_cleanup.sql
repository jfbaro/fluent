-- One anonymous summary per closed day. Raw rows may disappear in several slices.
CREATE TABLE usage_totals (
  day TEXT PRIMARY KEY,
  learners INTEGER NOT NULL,
  platforms TEXT NOT NULL,
  plans TEXT NOT NULL,
  faults TEXT NOT NULL
);
CREATE TABLE usage_returns (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  day1 TEXT,
  day7 TEXT,
  day30 TEXT,
  last_day TEXT NOT NULL,
  days INTEGER NOT NULL
);
CREATE TABLE cleanup_runs (
  day TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  lease_until INTEGER NOT NULL,
  slices INTEGER NOT NULL DEFAULT 0,
  deleted TEXT NOT NULL DEFAULT '{}',
  last_error TEXT
);
CREATE INDEX sessions_by_end ON sessions(coalesce(revoked_at,expires_at));
CREATE INDEX cleanup_runs_by_finish ON cleanup_runs(finished_at);
