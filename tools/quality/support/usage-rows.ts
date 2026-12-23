/**
 * Usage reports for the tests of Admin's totals. `putReport` keeps one in the person's own store, as an upload does
 * (decision 0570), and a copy in a table only the tests have. The references read that table row by row, as the Worker
 * did before 0237 and 0400, so what they work out never depends on the code they check.
 */
import { USAGE_KEEP_UNSENT_DAYS, sanitizeDay, type UsageDay } from '@fluent/shared/usage';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import type { Env } from '../../../worker/src/env.ts';
import { wakeInTime } from '../../../worker/src/learner-store/store-alarm.ts';
import { moveUsage } from '../../../worker/src/usage/usage-move.ts';
import { confirmed, keepUpload, unconfirmed } from '../../../worker/src/usage/usage-store.ts';
import { sendChanges } from '../../../worker/src/usage/usage-tally.ts';

export interface Row {
  user_id: string;
  /** Null once the account is deleted: its days still count, the person does not */
  email: string | null;
  install_id: string;
  day: string;
  received_at: number;
  data: string;
}

/** The copy the references read. A higher revision of a day replaces it, as everywhere. */
export async function copyReport(
  env: Env,
  user: string,
  install: string,
  data: UsageDay,
  revision: number,
  at: number
) {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS every_report(user_id TEXT,install_id TEXT,day TEXT,revision INTEGER,received_at INTEGER,
    data TEXT,PRIMARY KEY(user_id,install_id,day))`
  ).run();
  await env.DB.prepare(
    `INSERT INTO every_report VALUES(?,?,?,?,?,?) ON CONFLICT DO UPDATE SET revision=excluded.revision,
    received_at=excluded.received_at,data=excluded.data WHERE excluded.revision>revision`
  )
    .bind(user, install, data.day, revision, at, JSON.stringify(data))
    .run();
}

export async function putReport(
  env: Env,
  user: string,
  install: string,
  data: UsageDay,
  revision = 1,
  at = Date.now()
) {
  await copyReport(env, user, install, data, revision, at);
  // The stores of learner-store.mjs show their storage
  const { storage } = (env.LEARNERS as unknown as { get(id: string): { storage: DurableObjectStorage } }).get(user);
  const { sql } = storage;
  await moveUsage(storage, env, user, at);
  // The day's limit of uploads has a test of its own
  sql.exec('UPDATE usage_state SET uploads=0');
  storage.transactionSync(() => keepUpload(sql, { installId: install, days: [{ day: data.day, revision, data }] }, at));
  const waiting = unconfirmed(sql);
  if (waiting && (await sendChanges(env, waiting))) confirmed(sql, waiting.through);
  await wakeInTime(storage, at);
}

export const recentFrom = () => utcDay(Date.now() - (USAGE_KEEP_UNSENT_DAYS - 1) * DAY_MS);

/** Every report since a day, with who sent it while the account exists, oldest first */
export async function rowsSince(env: Env, from: string): Promise<Row[]> {
  const { results } = await env.DB.prepare(
    `SELECT r.user_id,u.email,r.install_id,r.day,r.received_at,r.data FROM every_report r
    LEFT JOIN users u ON u.id=r.user_id WHERE r.day>=? ORDER BY r.day,r.rowid`
  )
    .bind(from)
    .all<Row>();
  return results;
}

export function parse(row: Row): UsageDay | null {
  try {
    return sanitizeDay(JSON.parse(row.data));
  } catch {
    return null;
  }
}
