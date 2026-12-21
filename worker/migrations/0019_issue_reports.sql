-- Private issue reports (decision 0491): a table of their own, kept 13 months and read in pages along received_at,
-- however many there are. Taps on Report an issue stay in issue_attempts for three months. The messages already sent
-- move here unchanged, under the same key without its prefix. Deleting a person deletes their reports.
CREATE TABLE issue_reports (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  received_at INTEGER NOT NULL,
  message TEXT NOT NULL
);
CREATE INDEX issue_reports_by_received_at ON issue_reports (received_at);
INSERT INTO issue_reports (id, user_id, received_at, message)
  SELECT substr(id, 8), user_id, attempted_at, json_extract(details, '$.message')
  FROM issue_attempts WHERE id GLOB 'report:*' AND user_id IS NOT NULL AND json_extract(details, '$.message') IS NOT NULL;
DELETE FROM issue_attempts WHERE id GLOB 'report:*';
