-- Sign in with Google (docs/decisions/0022).
--
-- One row per attempt, from the tap on "Continue with Google" until the app that started it collects the result.
-- The id is the OAuth state sent through Google. The app keeps a random handoff secret and only its HMAC is stored,
-- so the result can be collected by the app that started the attempt and by nothing else, even when Google sends the
-- person back in another browser view (an installed iPhone app opens Google in a separate sheet).
-- Rows live 10 minutes and are removed by the regular tidy-up.
CREATE TABLE google_sign_ins (
  id TEXT PRIMARY KEY,
  handoff_mac TEXT NOT NULL UNIQUE,
  code_verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  -- 'learner' or 'admin': where Google's answer sends the person back to
  return_to TEXT NOT NULL CHECK (return_to IN ('learner', 'admin')),
  -- Set once when Google's answer arrives; a repeated answer finds it set and only redirects
  answered_at INTEGER,
  -- 'signedIn', or why not: 'cancelled', 'unverified', 'signUpClosed', 'blocked', 'failed'
  outcome TEXT,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  collected_at INTEGER,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX google_sign_ins_by_expires_at ON google_sign_ins (expires_at);
