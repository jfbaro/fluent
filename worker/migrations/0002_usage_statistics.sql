-- Usage statistics: one summary per learner install per local day (docs/decisions/0011).
-- `data` is a validated UsageDay JSON document (packages/shared/src/usage.ts). It holds counts,
-- timing histograms, device context and short error messages; never a card, a note or typed text.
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

-- Index names follow <table>_by_<columns>.
DROP INDEX otp_by_user;
CREATE INDEX otp_challenges_by_user ON otp_challenges (user_id, created_at);
