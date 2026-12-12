-- Fluent CORE database. Learning history never leaves the device (docs/decisions/0002).
-- Timestamps are Unix epoch milliseconds.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('learner', 'admin')),
  status TEXT NOT NULL CHECK (status IN ('invited', 'active', 'revoked')),
  invited_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_seen_at INTEGER
);

CREATE TABLE otp_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_mac TEXT NOT NULL,
  relay_code TEXT,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX otp_by_user ON otp_challenges (user_id, created_at);

CREATE TABLE sessions (
  token_mac TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX sessions_by_user ON sessions (user_id);

CREATE TABLE rate_limits (
  bucket TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  term TEXT NOT NULL,
  meaning TEXT NOT NULL,
  explanation_language TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('with_editor', 'accepted', 'rejected', 'withdrawn')),
  resolution_note TEXT,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  UNIQUE (user_id, client_id)
);
CREATE INDEX submissions_by_status ON submissions (status, created_at);

-- Publication generations. The highest generation is the live learner entry point.
-- A rollback inserts a new, higher generation that points at an earlier HTML object.
CREATE TABLE publications (
  generation INTEGER PRIMARY KEY,
  release_id TEXT NOT NULL,
  html_key TEXT NOT NULL,
  html_sha256 TEXT NOT NULL,
  manifest_key TEXT NOT NULL,
  published_at INTEGER NOT NULL,
  published_by TEXT NOT NULL,
  note TEXT
);

CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT
);
