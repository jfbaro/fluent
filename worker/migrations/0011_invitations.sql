-- Invitation balances include pending codes. A pending code reserves one until it ends or is used.
ALTER TABLE users ADD COLUMN invitation_balance INTEGER NOT NULL DEFAULT 3 CHECK (invitation_balance >= 0);
ALTER TABLE users ADD COLUMN invitation_day INTEGER;
ALTER TABLE users ADD COLUMN invitation_bits TEXT NOT NULL DEFAULT '0';
ALTER TABLE users ADD COLUMN invitation_earned_at INTEGER;
INSERT INTO app_settings (key, value, updated_at, updated_by)
VALUES ('invitationRules','{"initial":3,"days":40,"window":60,"award":1,"cap":3}',0,NULL);

CREATE TRIGGER invitation_start AFTER INSERT ON users WHEN NEW.role='learner' BEGIN
  UPDATE users SET invitation_balance=(SELECT json_extract(value,'$.initial') FROM app_settings WHERE key='invitationRules')
  WHERE id=NEW.id;
END;

CREATE TABLE invitations (
  id TEXT PRIMARY KEY,
  code_mac TEXT NOT NULL UNIQUE,
  inviter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  by_admin INTEGER NOT NULL DEFAULT 0,
  note TEXT CHECK (length(note) <= 60),
  language TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  seats INTEGER NOT NULL DEFAULT 1 CHECK (seats BETWEEN 1 AND 50),
  seats_taken INTEGER NOT NULL DEFAULT 0 CHECK (seats_taken BETWEEN 0 AND seats),
  cancelled_at INTEGER,
  CHECK (by_admin OR (seats=1 AND note IS NULL))
);
CREATE INDEX invitations_by_inviter ON invitations(inviter_id, created_at DESC, id DESC);
CREATE INDEX invitations_reserved ON invitations(inviter_id, expires_at)
  WHERE by_admin=0 AND seats_taken=0 AND cancelled_at IS NULL;
CREATE INDEX invitations_by_end ON invitations(expires_at) WHERE seats_taken < seats AND cancelled_at IS NULL;
CREATE INDEX invitations_by_cancel ON invitations(cancelled_at) WHERE seats_taken=0;
CREATE INDEX users_by_inviter ON users(invited_by) WHERE invited_by IS NOT NULL;
CREATE TRIGGER forget_inviter BEFORE DELETE ON users BEGIN
  UPDATE users SET invited_by=NULL WHERE invited_by=OLD.id;
END;

CREATE TABLE invitation_uses (
  invitation_id TEXT NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  used_at INTEGER NOT NULL,
  network_mac TEXT,
  PRIMARY KEY (invitation_id,user_id)
);
CREATE INDEX invitation_uses_by_time ON invitation_uses(used_at);
CREATE INDEX invitation_uses_by_network ON invitation_uses(invitation_id,network_mac,used_at);
ALTER TABLE otp_challenges ADD COLUMN invitation_id TEXT;
ALTER TABLE google_sign_ins ADD COLUMN invitation_id TEXT;
CREATE INDEX invitation_hash_cleanup ON invitation_uses(used_at) WHERE network_mac IS NOT NULL;
CREATE INDEX invitation_expiry_cleanup ON invitations(expires_at) WHERE seats_taken=0;
