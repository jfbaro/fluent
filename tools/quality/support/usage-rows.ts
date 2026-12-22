/** Reads the usage reports row by row, as the Worker did before 0237. Only the tests that compare new totals with it use this. */
import { USAGE_KEEP_UNSENT_DAYS, sanitizeDay, type UsageDay } from '@fluent/shared/usage';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import type { Env } from '../../../worker/src/env.ts';
import type { Row } from '../../../worker/src/usage/usage.ts';
import type { Total } from '../../../worker/src/usage/usage-totals.ts';

const recentFrom = () => utcDay(Date.now() - (USAGE_KEEP_UNSENT_DAYS - 1) * DAY_MS);
function rawSince(env: Env, from: string) {
  return env.DB.prepare(
    `SELECT u.email,d.install_id,d.day,d.received_at,d.data
  FROM usage_days d JOIN users u ON u.id=d.user_id
  WHERE d.day>=? AND NOT EXISTS (SELECT 1 FROM usage_totals t WHERE t.day=d.day) ORDER BY d.day`
  ).bind(from);
}

/** One snapshot so a day cannot be counted twice or skipped during cleanup. */
export async function rowsSince(env: Env, from: string) {
  const [raw, archive] = await env.DB.batch([
    rawSince(env, from),
    env.DB.prepare('SELECT * FROM usage_totals WHERE day>=? ORDER BY day').bind(from)
  ]);
  return {
    rows: raw!.results as unknown as Row[],
    archive: archive!.results as unknown as Total[],
    recent: recentFrom()
  };
}

export function parse(row: Row): UsageDay | null {
  try {
    return sanitizeDay(JSON.parse(row.data));
  } catch {
    return null;
  }
}
