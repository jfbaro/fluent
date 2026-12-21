-- Fault reports (decision 0481): what one fault looked like, for Admin › Health, kept 7 days. A phone sends the first
-- of each fault of a UTC day; the server keeps at most 20 of one fault a day, plus any sent with Report an issue.
-- `report` holds the cleaned message, the places in Fluent's own scripts, the last actions and the phone's context.
-- Deleting a person deletes their reports.
CREATE TABLE fault_reports (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  happened_at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  place TEXT NOT NULL,
  generation INTEGER NOT NULL,
  reported INTEGER NOT NULL DEFAULT 0,
  report TEXT NOT NULL
);
CREATE UNIQUE INDEX fault_reports_by_user_id_day_fault ON fault_reports(user_id, day, kind, name, place, generation);
CREATE INDEX fault_reports_by_fault_day ON fault_reports(kind, name, place, day);
CREATE INDEX fault_reports_by_received_at ON fault_reports(received_at);
