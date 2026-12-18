-- Anonymous groups for Analytics Engine. Keep changes until the next snapshot.
CREATE TABLE admin_counts (
  kind TEXT NOT NULL,
  day TEXT NOT NULL,
  counts TEXT NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(kind,day)
);

CREATE INDEX admin_counts_by_change ON admin_counts(kind,day) WHERE dirty=1;
CREATE TABLE admin_snapshots (
  scope TEXT PRIMARY KEY, id TEXT NOT NULL, digest TEXT
);

-- Apply a signed change to one group. One write also covers a whole phone histogram.
CREATE VIEW count_changes(kind,day,amounts,sign) AS SELECT NULL,NULL,NULL,NULL WHERE 0;
CREATE TRIGGER apply_counts INSTEAD OF INSERT ON count_changes BEGIN
  INSERT INTO admin_counts(kind,day,counts)
  SELECT NEW.kind,NEW.day,json_group_object(k,n) FROM (
    SELECT k,sum(v) AS n FROM (
      SELECT key AS k,value AS v FROM json_each(
        (SELECT counts FROM admin_counts WHERE kind=NEW.kind AND day=NEW.day))
      UNION ALL SELECT key,NEW.sign*value FROM json_each(NEW.amounts)
    ) GROUP BY k HAVING n<>0
  ) WHERE true
  ON CONFLICT(kind,day) DO UPDATE SET counts=excluded.counts,dirty=1;
END;

INSERT INTO admin_counts(kind,day,counts)
SELECT 'overview','',json_group_object(status,n) FROM (
  SELECT status,count(*) AS n FROM users GROUP BY status
  UNION ALL SELECT 'pending',count(*) FROM submissions WHERE status='with_editor'
);
CREATE TRIGGER count_account AFTER INSERT ON users BEGIN
  INSERT INTO count_changes VALUES('overview','',json_object(NEW.status,1),1);
END;
CREATE TRIGGER uncount_account AFTER DELETE ON users BEGIN
  INSERT INTO count_changes VALUES('overview','',json_object(OLD.status,1),-1);
END;
CREATE TRIGGER recount_account AFTER UPDATE OF status ON users WHEN NEW.status<>OLD.status BEGIN
  INSERT INTO count_changes VALUES('overview','',json_object(OLD.status,-1,NEW.status,1),1);
END;
CREATE TRIGGER count_submission AFTER INSERT ON submissions WHEN NEW.status='with_editor' BEGIN
  INSERT INTO count_changes VALUES('overview','','{"pending":1}',1);
END;
CREATE TRIGGER uncount_submission AFTER DELETE ON submissions WHEN OLD.status='with_editor' BEGIN
  INSERT INTO count_changes VALUES('overview','','{"pending":1}',-1);
END;
CREATE TRIGGER recount_submission AFTER UPDATE OF status ON submissions WHEN OLD.status<>NEW.status BEGIN
  INSERT INTO count_changes VALUES('overview','','{"pending":1}',(NEW.status='with_editor')-(OLD.status='with_editor'));
END;

-- The latest study day alone answers every "at least N days later" question.
-- Recompute only the account that changed. An archived day and its remaining
-- raw rows must never both contribute. The account index bounds each lookup.
CREATE INDEX usage_days_by_user_day ON usage_days(user_id,day);
CREATE VIEW member_activity AS
SELECT u.id AS user_id,date(u.created_at/1000,'unixepoch') AS joined,
  date(coalesce(u.last_seen_at,0)/1000,'unixepoch') AS seen,
  u.role='learner' AND u.status<>'invited' AS eligible,
  u.role='learner' AND u.status='active' AS visible,
  max(coalesce(r.last_day,''),coalesce(max(d.day) FILTER (WHERE json_extract(d.data,'$.counters."session.count"')>0),'')) AS studied,
  coalesce(r.days,0)+count(DISTINCT d.day) FILTER (WHERE json_extract(d.data,'$.counters."session.count"')>0) AS days,
  coalesce(max(d.day),'') AS uploaded
FROM users u LEFT JOIN usage_returns r ON r.user_id=u.id
LEFT JOIN usage_days d ON d.user_id=u.id AND NOT EXISTS(SELECT 1 FROM usage_totals WHERE day=d.day)
GROUP BY u.id
-- Preserve sign-up order when last activity and the number of days tie.
ORDER BY u.rowid;

CREATE TABLE usage_members (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  joined TEXT NOT NULL, seen TEXT NOT NULL, eligible INTEGER NOT NULL, visible INTEGER NOT NULL,
  studied TEXT NOT NULL, days INTEGER NOT NULL, uploaded TEXT NOT NULL,
  last_active TEXT GENERATED ALWAYS AS (max(joined,seen,studied)) VIRTUAL
);
-- Seed each group once before enabling incremental changes.
INSERT INTO usage_members SELECT * FROM member_activity;
INSERT INTO admin_counts(kind,day,counts)
SELECT 'signup',joined,json_object('signedUp',count(*),'reporting',sum(studied<>''),
  '1',sum(studied>=date(joined,'+1 day')),
  '7',sum(studied>=date(joined,'+7 days')),
  '30',sum(studied>=date(joined,'+30 days')))
FROM usage_members WHERE eligible GROUP BY joined;
INSERT INTO admin_counts(kind,day,counts)
SELECT 'active',studied,json_object('n',count(*)) FROM usage_members WHERE studied<>'' GROUP BY studied;
INSERT INTO admin_counts(kind,day,counts)
SELECT 'sharing',uploaded,json_object('n',count(*)) FROM usage_members WHERE uploaded<>'' GROUP BY uploaded;
CREATE INDEX usage_members_by_activity ON usage_members(last_active DESC,days DESC) WHERE visible=1;

CREATE VIEW member_changes(joined,eligible,studied,uploaded,sign,active) AS SELECT NULL,NULL,NULL,NULL,NULL,NULL WHERE 0;
CREATE TRIGGER count_member INSTEAD OF INSERT ON member_changes BEGIN
  INSERT INTO count_changes SELECT 'signup',NEW.joined,json_object(
    'signedUp',1,'reporting',NEW.studied<>'',
    '1',NEW.studied>=date(NEW.joined,'+1 day'),
    '7',NEW.studied>=date(NEW.joined,'+7 days'),
    '30',NEW.studied>=date(NEW.joined,'+30 days')),NEW.sign WHERE NEW.eligible;
  INSERT INTO count_changes SELECT 'active',NEW.studied,'{"n":1}',NEW.sign WHERE NEW.active AND NEW.studied<>''
    AND (NEW.sign=1 OR EXISTS(SELECT 1 FROM admin_counts WHERE kind='active' AND day=NEW.studied));
  INSERT INTO count_changes SELECT 'sharing',NEW.uploaded,'{"n":1}',NEW.sign WHERE NEW.uploaded<>'';
END;
CREATE TRIGGER include_member AFTER INSERT ON usage_members BEGIN
  INSERT INTO member_changes VALUES(NEW.joined,NEW.eligible,NEW.studied,NEW.uploaded,1,1);
END;
CREATE TRIGGER exclude_member AFTER DELETE ON usage_members BEGIN
  INSERT INTO member_changes VALUES(OLD.joined,OLD.eligible,OLD.studied,OLD.uploaded,-1,1);
END;
CREATE TRIGGER revise_member AFTER UPDATE ON usage_members
WHEN (OLD.joined,OLD.eligible,OLD.studied,OLD.uploaded)<>(NEW.joined,NEW.eligible,NEW.studied,NEW.uploaded) BEGIN
  INSERT INTO member_changes VALUES(OLD.joined,OLD.eligible AND (OLD.joined,OLD.eligible,OLD.studied)<>(NEW.joined,NEW.eligible,NEW.studied),
    OLD.studied,nullif(OLD.uploaded,NEW.uploaded),-1,OLD.studied<>NEW.studied);
  INSERT INTO member_changes VALUES(NEW.joined,NEW.eligible AND (OLD.joined,OLD.eligible,OLD.studied)<>(NEW.joined,NEW.eligible,NEW.studied),
    NEW.studied,nullif(NEW.uploaded,OLD.uploaded),1,NEW.studied<>OLD.studied);
END;

CREATE TRIGGER new_member AFTER INSERT ON users BEGIN
  INSERT INTO usage_members SELECT * FROM member_activity WHERE user_id=NEW.id;
END;
CREATE TRIGGER change_member AFTER UPDATE OF created_at,last_seen_at,status,role ON users BEGIN
  UPDATE usage_members SET joined=date(NEW.created_at/1000,'unixepoch'),seen=date(coalesce(NEW.last_seen_at,0)/1000,'unixepoch'),
    eligible=NEW.role='learner' AND NEW.status<>'invited', visible=NEW.role='learner' AND NEW.status='active'
  WHERE user_id=NEW.id AND (NEW.status<>OLD.status OR NEW.role<>OLD.role OR NEW.created_at<>OLD.created_at
    OR date(coalesce(NEW.last_seen_at,0)/1000,'unixepoch')<>seen);
END;

-- Daily contributions use the same platform, timing bins and plan bands as 0236.
CREATE VIEW day_changes(day,data,learners,sign) AS SELECT NULL,NULL,NULL,NULL WHERE 0;
CREATE TRIGGER count_day INSTEAD OF INSERT ON day_changes BEGIN
  INSERT INTO count_changes
  WITH context AS (
    SELECT coalesce(json_extract(NEW.data,'$.context.platform'),'other') AS platform,
      coalesce(json_extract(NEW.data,'$.context.planDone'),0) AS done,json_extract(NEW.data,'$.context.planTotal') AS goal
  )
  SELECT 'day',NEW.day,json_group_object(k,v),NEW.sign FROM (
    SELECT key AS k,value AS v FROM context,json_each(json_object('learners',NEW.learners,platform,1))
    UNION ALL SELECT platform||':'||c.key,c.value FROM context,json_each(NEW.data,'$.counters') c
    UNION ALL SELECT platform||':'||t.key||':'||b.key,b.value
      FROM context,json_each(NEW.data,'$.timings') t,json_each(t.value) b
    UNION ALL SELECT platform||':'||t.key,1 FROM context,json_each(NEW.data,'$.timings') t
    UNION ALL SELECT CASE WHEN json_extract(NEW.data,'$.counters."study.done"')>0 OR done>=goal THEN 'finished'
      WHEN 4*done>=3*goal THEN 'most' WHEN 2*done>=goal THEN 'half' WHEN done>0 THEN 'some' ELSE 'none' END,1
      FROM context WHERE goal>0
  );
END;

-- The latest day of a phone determines its settings in every window containing it.
CREATE INDEX usage_days_by_install_day ON usage_days(install_id,day);
CREATE VIEW phone_labels AS SELECT install_id,day,rowid AS position,json_object(
  'releases:'||coalesce(json_extract(data,'$.context.release'),'unknown'),1,
  'gestures:'||coalesce(json_extract(data,'$.context.gestures'),'unknown'),1,
  'explanations:'||coalesce(json_extract(data,'$.context.explanations'),'unknown'),1,
  'standalone:'||CASE json_extract(data,'$.context.standalone') WHEN 1 THEN 'installed' WHEN 0 THEN 'browser tab' ELSE 'unknown' END,1
) AS labels FROM usage_days;
CREATE VIEW phone_changes(install_id,sign) AS SELECT NULL,NULL WHERE 0;
CREATE TRIGGER count_phone INSTEAD OF INSERT ON phone_changes BEGIN
  INSERT INTO count_changes SELECT 'phone',day,labels,NEW.sign FROM phone_labels
  WHERE install_id=NEW.install_id ORDER BY day DESC,position DESC LIMIT 1;
END;

-- Seed from existing open days only. Closed days already have immutable summaries.
INSERT INTO day_changes SELECT day,data,row_number() OVER (PARTITION BY user_id,day ORDER BY rowid)=1,1
FROM usage_days d WHERE NOT EXISTS(SELECT 1 FROM usage_totals WHERE day=d.day);
INSERT INTO admin_counts(kind,day,counts)
SELECT 'phone',day,json_group_object(label,n) FROM (
  SELECT day,key AS label,count(*) AS n FROM (
    SELECT day,labels,row_number() OVER (PARTITION BY install_id ORDER BY day DESC,position DESC) AS rank
    FROM phone_labels
  ),json_each(labels) WHERE rank=1 GROUP BY day,key
) GROUP BY day;

CREATE VIEW refresh_members(user_id) AS SELECT NULL WHERE 0;
CREATE TRIGGER update_activity INSTEAD OF INSERT ON refresh_members BEGIN
  INSERT INTO usage_members SELECT * FROM member_activity WHERE user_id=NEW.user_id
  ON CONFLICT(user_id) DO UPDATE SET studied=excluded.studied,days=excluded.days,uploaded=excluded.uploaded
  WHERE (studied,days,uploaded)<>(excluded.studied,excluded.days,excluded.uploaded);
END;

CREATE TRIGGER before_usage BEFORE INSERT ON usage_days
WHEN NOT EXISTS(SELECT 1 FROM usage_days WHERE user_id=NEW.user_id AND install_id=NEW.install_id AND day=NEW.day) BEGIN
  INSERT INTO phone_changes VALUES(NEW.install_id,-1);
END;
CREATE TRIGGER add_usage AFTER INSERT ON usage_days BEGIN
  INSERT INTO day_changes SELECT NEW.day,NEW.data,NOT EXISTS(
    SELECT 1 FROM usage_days WHERE user_id=NEW.user_id AND day=NEW.day AND rowid<>NEW.rowid),1;
  INSERT INTO phone_changes VALUES(NEW.install_id,1);
  INSERT INTO refresh_members VALUES(NEW.user_id);
END;
CREATE TRIGGER before_revision BEFORE UPDATE OF data ON usage_days BEGIN
  INSERT INTO phone_changes VALUES(OLD.install_id,-1);
  INSERT INTO day_changes VALUES(OLD.day,OLD.data,0,-1);
END;
CREATE TRIGGER revise_usage AFTER UPDATE OF data ON usage_days BEGIN
  INSERT INTO day_changes VALUES(NEW.day,NEW.data,0,1);
  INSERT INTO phone_changes VALUES(NEW.install_id,1);
  INSERT INTO refresh_members VALUES(NEW.user_id);
END;
CREATE TRIGGER before_usage_removal BEFORE DELETE ON usage_days BEGIN
  INSERT INTO phone_changes VALUES(OLD.install_id,-1);
END;
CREATE TRIGGER remove_usage AFTER DELETE ON usage_days BEGIN
  INSERT INTO phone_changes VALUES(OLD.install_id,1);
  INSERT INTO day_changes SELECT OLD.day,OLD.data,NOT EXISTS(
    SELECT 1 FROM usage_days WHERE user_id=OLD.user_id AND day=OLD.day),-1
    WHERE NOT EXISTS(SELECT 1 FROM usage_totals WHERE day=OLD.day);
  INSERT INTO refresh_members SELECT OLD.user_id WHERE NOT EXISTS(SELECT 1 FROM usage_totals WHERE day=OLD.day);
  UPDATE usage_members SET uploaded='' WHERE user_id=OLD.user_id AND uploaded=OLD.day
    AND EXISTS(SELECT 1 FROM usage_totals WHERE day=OLD.day);
END;

-- An immutable total takes over once, even while old phone rows are being removed.
CREATE VIEW closed_counts AS
SELECT 'day' AS kind, day, json_object('archive',json_object('learners',learners,
  'platforms',json(platforms),'plans',json(plans))) AS counts FROM usage_totals;
INSERT INTO admin_counts(kind,day,counts) SELECT * FROM closed_counts;
CREATE TRIGGER close_counts AFTER INSERT ON usage_totals BEGIN
  INSERT INTO admin_counts(kind,day,counts) SELECT * FROM closed_counts WHERE day=NEW.day
  ON CONFLICT(kind,day) DO UPDATE SET counts=excluded.counts,dirty=1;
END;
CREATE TRIGGER expire_counts AFTER DELETE ON usage_totals BEGIN
  DELETE FROM admin_counts WHERE day=OLD.day AND kind IN ('day','phone','active','sharing');
END;
