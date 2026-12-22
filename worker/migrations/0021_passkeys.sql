-- Passkeys (docs/decisions/0534): the public half of each key a person made to sign in, never anything secret.
--
-- `id` is the credential ID the browser reports, in base64url. `profile` says which app the key opens: a key made in
-- the learner app never opens Admin. `sign_count` is the number the key reports each time it is used, 0 for keys that
-- keep none. `name` is the password manager that keeps it, when it says so. Deleting a person deletes their keys.
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile TEXT NOT NULL CHECK (profile IN ('learner', 'admin')),
  public_key TEXT NOT NULL,
  sign_count INTEGER NOT NULL,
  transports TEXT NOT NULL,
  name TEXT,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE INDEX passkeys_by_user_id ON passkeys (user_id, profile);
-- One row for each question a key is asked to sign, for five minutes. Its answer deletes it, so each is used once.
-- Only a fingerprint is kept. `user_id` is set when the answer creates a key: only that account can use it.
CREATE TABLE passkey_challenges (
  mac TEXT PRIMARY KEY,
  profile TEXT NOT NULL CHECK (profile IN ('learner', 'admin')),
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX passkey_challenges_by_expires_at ON passkey_challenges (expires_at);
