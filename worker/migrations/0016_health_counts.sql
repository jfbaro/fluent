-- Admin › Health from daily totals (decision 0400). Opening Health reads one
-- small group a day instead of every phone's report, so it costs the same for a
-- dozen learners or a million. Same signed-change rules as 0014: a revised
-- report removes what it added before; a closed day keeps its totals.

-- Each phone's latest report also names its release generation, browser and
-- system, and its storage, so Health counts each phone once over a period.
-- Generation and browser follow generationOf and platformOf in health.ts.
DROP VIEW phone_labels;
CREATE VIEW phone_labels AS SELECT install_id,day,rowid AS position,json_object(
  'releases:'||coalesce(json_extract(data,'$.context.release'),'unknown'),1,
  'gestures:'||coalesce(json_extract(data,'$.context.gestures'),'unknown'),1,
  'explanations:'||coalesce(json_extract(data,'$.context.explanations'),'unknown'),1,
  'standalone:'||CASE json_extract(data,'$.context.standalone') WHEN 1 THEN 'installed' WHEN 0 THEN 'browser tab' ELSE 'unknown' END,1,
  'health:phones',1,
  'health:release:'||CASE WHEN instr(release,'·')>1 AND substr(release,1,instr(release,'·')-1) NOT GLOB '*[^0-9]*'
    THEN CAST(substr(release,1,instr(release,'·')-1) AS INTEGER) ELSE 0 END,1,
  'health:platform:'||CASE WHEN coalesce(browser,'')<>'' AND coalesce(os,'')<>'' THEN browser||' · '||os
    ELSE coalesce(platform,'unknown') END,1,
  'storage:nearlyFull',coalesce(quota>0 AND used IS NOT NULL AND used>=quota*0.9,0),
  'storage:notPersisted',coalesce(json_type(data,'$.context.persisted')='false',0),
  'storage:iphoneTab',coalesce(platform='ios' AND json_type(data,'$.context.standalone')='false',0),
  'storage:waiting:'||coalesce(waits,'none'),coalesce(waits IN ('download','sign-in','space'),0)
) AS labels FROM (
  SELECT install_id,day,rowid,data,
    json_extract(data,'$.context.release') AS release,json_extract(data,'$.context.browser') AS browser,
    json_extract(data,'$.context.os') AS os,json_extract(data,'$.context.platform') AS platform,
    json_extract(data,'$.context.quotaMb') AS quota,json_extract(data,'$.context.storageMb') AS used,
    json_extract(data,'$.context.updateWaits') AS waits
  FROM usage_days
);
-- Earlier labels lack the new names; count every phone again with the view above.
DELETE FROM admin_counts WHERE kind='phone';
INSERT INTO admin_counts(kind,day,counts)
SELECT 'phone',day,json_group_object(label,n) FROM (
  SELECT day,key AS label,sum(value) AS n FROM (
    SELECT day,labels,row_number() OVER (PARTITION BY install_id ORDER BY day DESC,position DESC) AS rank
    FROM phone_labels
  ),json_each(labels) WHERE rank=1 GROUP BY day,key HAVING sum(value)<>0
) GROUP BY day;

-- One report's share of a day's Health totals. Keys are JSON arrays:
--   ["r",generation,...] and ["p",browser,...]: reports, launches, launch-time bins, frames, slow frames and,
--     under "kind", faults by kind (with what the older counters counted beyond them, as buildHealth did);
--   ["f",kind,name,where]: how often; ["fd",...]: phones that met it that day;
--   ["fg",kind,name,where,generation] and ["fp",kind,name,where,browser]: phones that met it there that day.
CREATE VIEW health_changes(day,data,sign) AS SELECT NULL,NULL,NULL WHERE 0;
CREATE TRIGGER count_health INSTEAD OF INSERT ON health_changes BEGIN
  INSERT INTO count_changes
  WITH context AS (
    SELECT json_extract(NEW.data,'$.context.release') AS release,json_extract(NEW.data,'$.context.browser') AS browser,
      json_extract(NEW.data,'$.context.os') AS os,json_extract(NEW.data,'$.context.platform') AS platform
  ), day AS (
    SELECT CASE WHEN instr(release,'·')>1 AND substr(release,1,instr(release,'·')-1) NOT GLOB '*[^0-9]*'
        THEN CAST(substr(release,1,instr(release,'·')-1) AS INTEGER) ELSE 0 END AS g,
      CASE WHEN coalesce(browser,'')<>'' AND coalesce(os,'')<>'' THEN browser||' · '||os
        ELSE coalesce(platform,'unknown') END AS p
    FROM context
  ), scopes(t,x) AS (
    SELECT 'r',g FROM day UNION ALL SELECT 'p',p FROM day
  ), faults AS MATERIALIZED (
    SELECT json_extract(f.value,'$.kind') AS kind,coalesce(json_extract(f.value,'$.name'),'') AS name,
      coalesce(json_extract(f.value,'$.where'),'') AS place,
      coalesce(nullif(json_extract(f.value,'$.generation'),0),day.g) AS g,day.p AS p,
      coalesce(json_extract(f.value,'$.count'),0) AS n
    FROM day,json_each(NEW.data,'$.faults') f
  ), legacy(kind,counter) AS (
    VALUES('script','error.js'),('promise','error.promise'),('boot','error.boot'),('save','error.save'),('audio','audio.failed')
  ), extra AS (
    SELECT kind,coalesce(json_extract(NEW.data,'$.counters."'||counter||'"'),0)
      -coalesce((SELECT sum(n) FROM faults WHERE faults.kind=legacy.kind),0) AS n FROM legacy
  ), measures(name,part,v) AS MATERIALIZED (
    -- Each list in the report is read once; the release and the browser then share the result.
    SELECT 'reports',NULL,1
    UNION ALL SELECT 'launches',NULL,json_extract(NEW.data,'$.counters."launch.count"')
    UNION ALL SELECT 'launchMs',b.key,b.value FROM json_each(NEW.data,'$.timings.launchMs') b
    -- FRAME_KINDS in packages/shared/src/usage.ts, read by name rather than by walking every counter
    UNION ALL SELECT CASE side.column1 WHEN 'total' THEN 'frames' ELSE 'slow' END,NULL,
      json_extract(NEW.data,'$.counters."frames.'||kind.column1||'.'||side.column1||'"')
      FROM (VALUES('swipe'),('nav'),('scroll')) kind,(VALUES('total'),('slow')) side
    UNION ALL SELECT 'kind',kind,n FROM extra WHERE n>0
  ), items(k,v) AS (
    SELECT CASE WHEN part IS NULL THEN json_array(t,x,name) ELSE json_array(t,x,name,part) END,v FROM measures,scopes
    -- D1 allows five terms in one compound SELECT: each kind of key joins a small list instead.
    UNION ALL SELECT json_array(t,CASE t WHEN 'r' THEN g ELSE p END,'kind',kind),n FROM faults,(SELECT 'r' AS t UNION ALL SELECT 'p')
    UNION ALL SELECT json_array('f',kind,name,place),n FROM faults
    UNION ALL SELECT k,1 FROM (SELECT DISTINCT CASE t WHEN 'fd' THEN json_array('fd',kind,name,place)
      WHEN 'fg' THEN json_array('fg',kind,name,place,g) ELSE json_array('fp',kind,name,place,p) END AS k
      FROM faults,(SELECT 'fd' AS t UNION ALL SELECT 'fg' UNION ALL SELECT 'fp'))
  )
  SELECT 'health',NEW.day,json_group_object(k,v),NEW.sign FROM (
    SELECT k,sum(v) AS v FROM items WHERE v IS NOT NULL GROUP BY k HAVING sum(v)<>0
  ) HAVING count(*)>0;
END;

-- A day closed by cleanup keeps its totals while its reports are removed.
CREATE TRIGGER add_health AFTER INSERT ON usage_days BEGIN
  INSERT INTO health_changes VALUES(NEW.day,NEW.data,1);
END;
CREATE TRIGGER revise_health AFTER UPDATE OF data ON usage_days BEGIN
  INSERT INTO health_changes VALUES(OLD.day,OLD.data,-1);
  INSERT INTO health_changes VALUES(NEW.day,NEW.data,1);
END;
CREATE TRIGGER remove_health AFTER DELETE ON usage_days
WHEN NOT EXISTS(SELECT 1 FROM usage_totals WHERE day=OLD.day) BEGIN
  INSERT INTO health_changes VALUES(OLD.day,OLD.data,-1);
END;

-- Open days start from the reports already kept. Days closed before this keep
-- only fault counts by release, in usage_totals, as before.
INSERT INTO health_changes SELECT day,data,1 FROM usage_days d
WHERE NOT EXISTS(SELECT 1 FROM usage_totals WHERE day=d.day);

DROP TRIGGER expire_counts;
CREATE TRIGGER expire_counts AFTER DELETE ON usage_totals BEGIN
  DELETE FROM admin_counts WHERE day=OLD.day AND kind IN ('day','phone','active','sharing','health');
END;
