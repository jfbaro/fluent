import type { PlanReach } from '@fluent/shared/api';
import type { FaultKind, Platform, UsageDay } from '@fluent/shared/usage';

// Close an entire day inside D1, without loading individual phones into the cron.
// Closing the same day again after partial deletion must leave both tables alone.
export function closeDay(db: D1Database, day: string) {
  return [
    db
      .prepare(
        `INSERT INTO usage_returns(user_id,day1,day7,day30,last_day,days)
 SELECT u.id,
 CASE WHEN d.day >= date(u.created_at/1000,'unixepoch','+1 day') THEN d.day END,
 CASE WHEN d.day >= date(u.created_at/1000,'unixepoch','+7 days') THEN d.day END,
 CASE WHEN d.day >= date(u.created_at/1000,'unixepoch','+30 days') THEN d.day END,
 d.day,1 FROM usage_days d JOIN users u ON u.id=d.user_id
 WHERE d.day=?1 AND json_extract(d.data,'$.counters."session.count"')>0
 AND NOT EXISTS (SELECT 1 FROM usage_totals WHERE day=?1)
 GROUP BY u.id
 ON CONFLICT(user_id) DO UPDATE SET
 day1=coalesce(day1,excluded.day1), day7=coalesce(day7,excluded.day7),
 day30=coalesce(day30,excluded.day30),last_day=max(last_day,excluded.last_day),days=days+1`
      )
      .bind(day),
    db
      .prepare(
        `INSERT OR IGNORE INTO usage_totals(day,learners,platforms,plans,faults)
 WITH source AS (
 SELECT user_id, data, coalesce(json_extract(data,'$.context.platform'),'other') AS platform,
 json_extract(data,'$.context.planDone') AS done,json_extract(data,'$.context.planTotal') AS goal
 FROM usage_days WHERE day=?1 AND NOT EXISTS(SELECT 1 FROM usage_totals WHERE day=?1)
 ),
 counts AS (SELECT platform,c.key AS k,sum(c.value) AS n FROM source,json_each(data,'$.counters') c GROUP BY platform,c.key),
 buckets AS (SELECT platform,t.key AS k,b.key AS i,sum(b.value) AS n FROM source,json_each(data,'$.timings') t,json_each(t.value) b GROUP BY platform,t.key,b.key),
 timings AS (SELECT platform,k,json_group_array(n) AS bins FROM (SELECT * FROM buckets ORDER BY platform,k,i) GROUP BY platform,k),
 summaries AS (SELECT p.platform,
 (SELECT json_group_object(k,n) FROM counts c WHERE c.platform=p.platform) AS counters,
 (SELECT json_group_object(k,json(bins)) FROM timings t WHERE t.platform=p.platform) AS timings
 FROM (SELECT DISTINCT platform FROM source) p),
 reach AS (SELECT CASE WHEN json_extract(data,'$.counters."study.done"')>0 OR done>=goal THEN 'finished'
 WHEN 4*done>=3*goal THEN 'most' WHEN 2*done>=goal THEN 'half' WHEN done>0 THEN 'some' ELSE 'none' END AS band,
 count(*) AS n FROM source WHERE goal>0 GROUP BY band),
 faults AS (SELECT coalesce(nullif(json_extract(f.value,'$.generation'),0),cast(json_extract(data,'$.context.release') AS INTEGER),0) AS generation,
 json_extract(f.value,'$.kind') AS kind,sum(json_extract(f.value,'$.count')) AS n
 FROM source,json_each(data,'$.faults') f GROUP BY generation,kind)
 SELECT ?1,count(DISTINCT user_id),
 (SELECT json_group_object(platform,json_object('counters',json(counters),'timings',json(timings))) FROM summaries),
 (SELECT json_group_object(band,n) FROM reach),
 (SELECT json_group_array(json_object('generation',generation,'kind',kind,'count',n)) FROM faults)
 FROM source HAVING count(*)>0`
      )
      .bind(day)
  ];
}
export type Total = { day: string; learners: number; platforms: string; plans: string; faults: string };
export type PastFault = { generation: number; kind: FaultKind; count: number };
export const platformsOf = (row: Total) => Object.entries(JSON.parse(row.platforms)) as [Platform, UsageDay][];
export const plansOf = (row: Total) => Object.entries(JSON.parse(row.plans)) as [PlanReach, number][];
