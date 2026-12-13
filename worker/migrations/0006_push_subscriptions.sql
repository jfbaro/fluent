-- Study reminders by Web Push (docs/decisions/0024).
-- One row per phone that turned reminders on: its push address, how often, and when the next one is due (UTC
-- epoch ms). Nothing about cards, ratings or progress. Deleted with the account, when the learner turns
-- reminders off, and when the push service says the address no longer exists.
CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly')),
  next_at INTEGER NOT NULL,
  -- Failed sends in a row; the row is removed after a few
  failures INTEGER NOT NULL DEFAULT 0,
  last_sent_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX push_subscriptions_by_next_at ON push_subscriptions (next_at);
CREATE INDEX push_subscriptions_by_user_id ON push_subscriptions (user_id);
