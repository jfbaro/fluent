/**
 * The daily cleanup (decisions 0140 and 0573): deletes what has outlived its retention, in small slices under a lease,
 * and reports how the last run went.
 */
import { FAULT_REPORT_DAYS } from '@fluent/shared/fault-reports';
import { ISSUE_PICTURE_DAYS, ISSUE_REPORT_MONTHS } from '@fluent/shared/api';
import { DAY_MS, monthsBefore, utcDay } from '@fluent/shared/time';
import type { Env } from '../env.ts';

const LEASE_MS = 60_000;
/** Rows of one table a slice deletes. The tables every sign-in and upload adds to have small rows and take more. */
const ROWS = 500;
const SMALL_ROWS = 5_000;

/**
 * One transaction per slice. The separate lease can be lost without losing any work. `force` (Clean up now in Admin ›
 * Health, decision 0481) runs before 06:00 UTC too, and reopens a day whose run has finished.
 */
export async function cleanup(env: Env, now = Date.now(), force = false) {
  const db = env.DB,
    day = utcDay(now);
  if (!force && new Date(now).getUTCHours() < 6) return;
  const until = now + LEASE_MS;
  const lease = await db
    .prepare(
      `INSERT INTO cleanup_runs(day,started_at,lease_until) VALUES(?1,?2,?3)
 ON CONFLICT(day) DO UPDATE SET lease_until=?3,finished_at=CASE WHEN ?4 THEN NULL ELSE finished_at END
 WHERE (finished_at IS NULL OR ?4) AND lease_until<=?2
 RETURNING day`
    )
    .bind(day, now, until, force ? 1 : 0)
    .first();
  if (!lease) return;
  try {
    // A full delete may mean more work, so it clears the finish time again.
    // If another run took the lease before this batch, the NOT NULL check on
    // slices aborts the transaction before it can delete anything without a log.
    const work: D1PreparedStatement[] = [
      db
        .prepare(
          `UPDATE cleanup_runs SET slices=CASE WHEN lease_until=?3 THEN slices+1 END,
 finished_at=?1,last_error=NULL WHERE day=?2`
        )
        .bind(now, day, until)
    ];
    // Every table and condition is written here; only the moment each kept row must be newer than is bound. The count of
    // rows deleted joins the log in the same transaction.
    const older = (table: string, condition: string, limit: number, than: number | string) =>
      db
        .prepare(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE ${condition} LIMIT ${limit})`)
        .bind(than);
    const remove = (table: string, condition: string, than: number | string, limit = ROWS) =>
      work.push(
        older(table, condition, limit, than),
        db
          .prepare(
            `UPDATE cleanup_runs SET
 deleted=json_set(deleted,?1,coalesce(json_extract(deleted,?1),0)+changes()),
 finished_at=CASE WHEN changes()>=?4 THEN NULL ELSE finished_at END WHERE day=?2 AND lease_until=?3`
          )
          .bind('$.' + table, day, until, limit)
      );
    const yesterday = now - DAY_MS;
    const ninety = now - 90 * DAY_MS;
    // Reports from before 0570 of people whose phones have not come back since; the others are in their own stores
    remove('usage_days', 'day<?', utcDay(now - 31 * DAY_MS));
    // Sign-up days stay: they are what Coming back is counted from
    remove(
      'admin_counts',
      "day<? AND kind IN ('day','health','phone','active','sharing')",
      utcDay(monthsBefore(now, 13))
    );
    remove('fault_reports', 'received_at<?', now - FAULT_REPORT_DAYS * DAY_MS);
    remove('issue_attempts', 'attempted_at<?', monthsBefore(now, 3));
    remove('issue_reports', 'received_at<?', monthsBefore(now, ISSUE_REPORT_MONTHS));
    remove('issue_report_pictures', 'received_at<?', now - ISSUE_PICTURE_DAYS * DAY_MS);
    remove('sessions', 'coalesce(revoked_at,expires_at)<?', now - 30 * DAY_MS);
    remove('rate_limits', 'window_start<?', now - 3 * DAY_MS, SMALL_ROWS);
    remove('otp_challenges', 'expires_at<?1 AND (expires_at>=0 OR created_at<?1)', yesterday, SMALL_ROWS);
    remove('google_sign_ins', 'expires_at<?', yesterday, SMALL_ROWS);
    // Passkey questions nobody answered (0534). Not counted, so the batch stays within its 40 statements
    work.push(older('passkey_challenges', 'expires_at<?', SMALL_ROWS, yesterday));
    remove('invitations', 'seats_taken=0 AND (expires_at<?1 OR cancelled_at<?1)', ninety);
    remove('security_days', 'day<?', utcDay(ninety));
    remove('cleanup_runs', 'day<?', utcDay(ninety));
    work.push(
      db
        .prepare(
          'UPDATE cleanup_runs SET lease_until=0 WHERE day=? AND lease_until=? RETURNING slices,finished_at,deleted'
        )
        .bind(day, until)
    );
    const results = await db.batch(work);
    const result = results.at(-1)?.results[0];
    console.log('cleanup', day, result);
    return result;
  } catch {
    console.error('cleanup', day, 'slice failed');
    await db
      .prepare("UPDATE cleanup_runs SET lease_until=0,last_error='Slice failed' WHERE day=? AND lease_until=?")
      .bind(day, until)
      .run();
  }
}

/** Slices Clean up now runs in one request; the daily run finishes the rest */
const NOW_SLICES = 5;

/**
 * Clean up now (decision 0481): the owner's button in Admin › Health runs the cleanup at once, a few slices, the same work the daily run does. When the daily run holds the lease, it waits for that one.
 */
export async function cleanUpNow(env: Env): Promise<{ slices: number; finished: boolean; busy: boolean }> {
  let slices = 0;
  while (slices < NOW_SLICES) {
    const result = (await cleanup(env, Date.now(), true)) as { finished_at?: number | null } | undefined;
    if (!result) return { slices, finished: false, busy: slices === 0 };
    slices++;
    if (result.finished_at) return { slices, finished: true, busy: false };
  }
  return { slices, finished: false, busy: false };
}

export async function cleanupStatus(env: Env, now = Date.now()) {
  const last = await env.DB.prepare(
    'SELECT finished_at,deleted FROM cleanup_runs WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1'
  ).first<{ finished_at: number; deleted: string }>();
  return {
    finishedAt: last?.finished_at ?? null,
    deleted: JSON.parse(last?.deleted ?? '{}') as Record<string, number>,
    overdue: !last || last.finished_at < now - 2 * DAY_MS
  };
}
