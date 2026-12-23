-- Phones' daily reports leave this database (decision 0570). Each account's own store keeps them for 31 days and
-- works out what they change in Admin's groups; one object adds those changes up and brings them here in slices.
-- Nothing is dropped yet: the Worker before this one keeps running until the new one is deployed.

-- How far the changes brought here reach. A slice counts only when it starts where the last one ended, so one sent
-- again after a lost answer adds nothing. `applying` is 1 only inside the transaction that adds a slice.
CREATE TABLE usage_settled (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1), through INTEGER NOT NULL, applying INTEGER NOT NULL DEFAULT 0
);
INSERT INTO usage_settled(singleton,through) VALUES(1,0);

-- Accounts whose reports are in their store. Their rows here can no longer change: the copy starts from the counts
-- these rows already added.
CREATE TABLE usage_moves (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  moved_at INTEGER NOT NULL
);
CREATE TRIGGER freeze_usage BEFORE INSERT ON usage_days
WHEN EXISTS(SELECT 1 FROM usage_moves WHERE user_id=NEW.user_id) BEGIN
  SELECT RAISE(ABORT,'These reports are in the learner store');
END;
CREATE TRIGGER freeze_usage_revision BEFORE UPDATE ON usage_days
WHEN EXISTS(SELECT 1 FROM usage_moves WHERE user_id=NEW.user_id) BEGIN
  SELECT RAISE(ABORT,'These reports are in the learner store');
END;

-- Removing an old report no longer takes back what it counted: a day keeps its anonymous totals for 13 months, also
-- after an account is deleted, as days closed by the old cleanup did.
DROP TRIGGER before_usage_removal;
DROP TRIGGER remove_usage;
DROP TRIGGER remove_health;

-- So a day never needs to be closed. One the old cleanup closed goes back to the shape of the others.
DROP TRIGGER close_counts;
DROP TRIGGER expire_counts;
DROP VIEW closed_counts;
UPDATE admin_counts SET dirty=1,counts=(
  SELECT json_group_object(k,v) FROM (
    SELECT key AS k,value AS v FROM json_each(json_patch(
      json_object('learners',json_extract(counts,'$.archive.learners')),json_extract(counts,'$.archive.plans')))
    UNION ALL SELECT p.key,1 FROM json_each(counts,'$.archive.platforms') p
    UNION ALL SELECT p.key||':'||c.key,c.value
      FROM json_each(counts,'$.archive.platforms') p,json_each(p.value,'$.counters') c
    UNION ALL SELECT p.key||':'||t.key,1
      FROM json_each(counts,'$.archive.platforms') p,json_each(p.value,'$.timings') t
    UNION ALL SELECT p.key||':'||t.key||':'||b.key,b.value
      FROM json_each(counts,'$.archive.platforms') p,json_each(p.value,'$.timings') t,json_each(t.value) b
  ) WHERE v<>0
) WHERE kind='day' AND json_type(counts,'$.archive')='object';

-- A group keeps its 3,000 largest counts. A normal day has fewer than half of that; the limit keeps a storm of
-- different faults, or made-up counter names, from growing one row past what D1 can store and Admin can read.
DROP TRIGGER apply_counts;
CREATE TRIGGER apply_counts INSTEAD OF INSERT ON count_changes BEGIN
  INSERT INTO admin_counts(kind,day,counts)
  SELECT NEW.kind,NEW.day,json_group_object(k,n) FROM (
    SELECT k,sum(v) AS n FROM (
      SELECT key AS k,value AS v FROM json_each(
        (SELECT counts FROM admin_counts WHERE kind=NEW.kind AND day=NEW.day))
      UNION ALL SELECT key,NEW.sign*value FROM json_each(NEW.amounts)
    ) GROUP BY k HAVING n>0 ORDER BY n DESC,k LIMIT 3000
  ) WHERE true
  ON CONFLICT(kind,day) DO UPDATE SET counts=excluded.counts,dirty=1;
END;

-- A slice counts all its people together (usage-tally.ts), so this trigger, which counts one person at a time, stays out
-- of its transaction.
DROP TRIGGER revise_member;
CREATE TRIGGER revise_member AFTER UPDATE ON usage_members
WHEN (OLD.joined,OLD.eligible,OLD.studied,OLD.uploaded)<>(NEW.joined,NEW.eligible,NEW.studied,NEW.uploaded)
  AND NOT EXISTS(SELECT 1 FROM usage_settled WHERE applying=1) BEGIN
  INSERT INTO member_changes VALUES(OLD.joined,OLD.eligible AND (OLD.joined,OLD.eligible,OLD.studied)<>(NEW.joined,NEW.eligible,NEW.studied),
    OLD.studied,nullif(OLD.uploaded,NEW.uploaded),-1,OLD.studied<>NEW.studied);
  INSERT INTO member_changes VALUES(NEW.joined,NEW.eligible AND (OLD.joined,OLD.eligible,OLD.studied)<>(NEW.joined,NEW.eligible,NEW.studied),
    NEW.studied,nullif(NEW.uploaded,OLD.uploaded),1,NEW.studied<>OLD.studied);
END;
