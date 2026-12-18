-- A move freezes only this account. An older Worker must never acknowledge a late
-- write that the new store cannot see. Keep the old rows until copying is verified.
CREATE TABLE progress_moves (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  through_seq INTEGER NOT NULL,
  verified_at INTEGER
);
CREATE INDEX progress_moves_by_verified_at ON progress_moves(verified_at) WHERE through_seq>0;
CREATE TRIGGER freeze_progress BEFORE INSERT ON progress_batches
WHEN EXISTS (SELECT 1 FROM progress_moves WHERE user_id=NEW.user_id)
BEGIN
  SELECT RAISE(ABORT,'Progress moved');
END;

-- A deleted account can no longer sign in. Its private store must also go.
CREATE TABLE store_removals (user_id TEXT PRIMARY KEY);
CREATE TRIGGER remove_learner_store AFTER DELETE ON users
BEGIN
  INSERT OR IGNORE INTO store_removals(user_id) VALUES(OLD.id);
END;
