-- A report can carry the app and device it came from and one screenshot (decision 0523). The picture is kept as base64
-- text in a table of its own for 60 days, so the 13-month list of reports stays small and is read as before.
ALTER TABLE issue_reports ADD COLUMN details TEXT;
ALTER TABLE issue_reports ADD COLUMN has_picture INTEGER NOT NULL DEFAULT 0;
CREATE TABLE issue_report_pictures (
  report_id TEXT PRIMARY KEY REFERENCES issue_reports(id) ON DELETE CASCADE,
  received_at INTEGER NOT NULL,
  jpeg TEXT NOT NULL
);
CREATE INDEX issue_report_pictures_by_received_at ON issue_report_pictures (received_at);
