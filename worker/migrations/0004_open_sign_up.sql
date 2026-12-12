-- Open sign-up with abuse protection (docs/decisions/0014).
--
-- 1. users.status 'revoked' becomes 'blocked', and users records the country an account was created from.
--    SQLite cannot change a CHECK constraint in place, so users is rebuilt. The tables that reference it are
--    copied and dropped first, so dropping users cascades to nothing, and are restored afterwards unchanged.
-- 2. otp_challenges is keyed by an HMAC of the address, so a code can go to an address that has no account
--    yet; the account is created when the code is verified. Open challenges live 10 minutes and are not kept.
-- 3. app_settings holds the sign-up mode and the daily cap on codes to new addresses.
-- 4. security_days counts sign-in events per UTC day for the admin Overview.
PRAGMA defer_foreign_keys = on;

CREATE TABLE sessions_copy AS SELECT * FROM sessions;
CREATE TABLE submissions_copy AS SELECT * FROM submissions;
CREATE TABLE usage_days_copy AS SELECT * FROM usage_days;
DROP TABLE sessions;
DROP TABLE submissions;
DROP TABLE usage_days;
DROP TABLE otp_challenges;

CREATE TABLE users_next (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('learner', 'admin')),
  status TEXT NOT NULL CHECK (status IN ('invited', 'active', 'blocked')),
  invited_by TEXT,
  -- Two-letter country code Cloudflare reported when the account was created by signing up; null for invitations
  country TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_seen_at INTEGER
);
INSERT INTO users_next (id, email, role, status, invited_by, country, created_at, updated_at, last_seen_at)
  SELECT id, email, role, CASE status WHEN 'revoked' THEN 'blocked' ELSE status END, invited_by, NULL, created_at, updated_at, last_seen_at
    FROM users;
DROP TABLE users;
ALTER TABLE users_next RENAME TO users;
CREATE INDEX users_by_created_at ON users (created_at);

CREATE TABLE sessions (
  token_mac TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX sessions_by_user ON sessions (user_id);
INSERT INTO sessions SELECT token_mac, user_id, created_at, expires_at, last_seen_at, revoked_at FROM sessions_copy;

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
INSERT INTO submissions
  SELECT id, user_id, client_id, term, meaning, explanation_language, status, resolution_note, created_at, resolved_at, resolved_by
    FROM submissions_copy;

CREATE TABLE usage_days (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  install_id TEXT NOT NULL,
  day TEXT NOT NULL,
  revision INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user_id, install_id, day)
);
CREATE INDEX usage_days_by_day ON usage_days (day);
INSERT INTO usage_days SELECT user_id, install_id, day, revision, received_at, data FROM usage_days_copy;

DROP TABLE sessions_copy;
DROP TABLE submissions_copy;
DROP TABLE usage_days_copy;

CREATE TABLE otp_challenges (
  id TEXT PRIMARY KEY,
  -- HMAC of the normalized address: the address itself is stored only once an account exists
  email_mac TEXT NOT NULL,
  -- Null when the address has no account yet; the account is created when this code is verified
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  code_mac TEXT NOT NULL,
  relay_code TEXT,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX otp_challenges_by_email ON otp_challenges (email_mac, created_at);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);
INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES
  ('signUp', 'open', 0, 'migration'),
  ('signUpDailyCap', '200', 0, 'migration');

CREATE TABLE security_days (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, event)
);

PRAGMA defer_foreign_keys = off;
