-- Progress saved in the learner's account (docs/decisions/0114-progress-is-kept-in-the-learners-account.md): each
-- account's study changes, as the batches its phones sent. A batch is stored once (its random id) and numbered per
-- account in the order it arrived; a phone reads the batches after the last number it has. `changes` is the JSON
-- array of changes the Worker checked (packages/shared/src/progress-sync.ts): ratings, undos, hidden cards, personal
-- expressions with their notes, Progress estimates and four study settings. Rows are never changed or deleted; they
-- go only with the account.
CREATE TABLE progress_batches (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  id TEXT NOT NULL,
  v INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  changes_count INTEGER NOT NULL,
  changes TEXT NOT NULL,
  PRIMARY KEY (user_id, seq)
);
CREATE UNIQUE INDEX progress_batches_by_id ON progress_batches (user_id, id);
