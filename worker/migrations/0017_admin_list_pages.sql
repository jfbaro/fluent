-- Admin lists in pages (decision 0401). Each page walks an index in its own
-- order and stops after one page, so it reads the same few rows at any size.

-- People, newest first; the id settles accounts created in the same millisecond.
CREATE INDEX users_by_created_at_id ON users(created_at,id);
DROP INDEX users_by_created_at;
CREATE INDEX users_blocked_by_created_at_id ON users(created_at,id) WHERE status='blocked';

-- Shared expressions, the waiting ones oldest first.
CREATE INDEX submissions_by_status_created_at_id ON submissions(status,created_at,id);
DROP INDEX submissions_by_status;
CREATE INDEX submissions_by_created_at_id ON submissions(created_at,id);

-- Learners who shared statistics, the most recent report first.
CREATE INDEX usage_members_by_upload ON usage_members(uploaded,user_id) WHERE uploaded<>'';
