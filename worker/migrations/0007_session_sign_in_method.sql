-- How each session was signed in (docs/decisions/0022): the admin accepts only sessions from Sign in with Google,
-- unless the owner has opened the break-glass window for email codes. Existing sessions came from email codes.
ALTER TABLE sessions ADD COLUMN method TEXT NOT NULL DEFAULT 'code' CHECK (method IN ('code', 'google'));
