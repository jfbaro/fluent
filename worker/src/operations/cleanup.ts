/**
 * The daily cleanup (decisions 0140 and 0236): closes usage days, then deletes what has outlived its retention, in
 * small slices under a lease, and reports how the last run went.
 */
import { DAY_MS, monthsBefore, utcDay } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { closeDay } from '../usage/usage-totals.ts';

const MAX_DAYS = 4;
const LEASE_MS = 60_000;
const STOP_MS = 5_000;

/** One transaction per slice. The separate lease can be lost without losing any work. */
export async function cleanup(env: Env, now = Date.now()) {
  const start = Date.now(),
    db = env.DB,
    day = utcDay(now);
  if (new Date(now).getUTCHours() < 6) return;
  const until = now + LEASE_MS;
  const lease = await db
    .prepare(
      `INSERT INTO cleanup_runs(day,started_at,lease_until) VALUES(?1,?2,?3)
 ON CONFLICT(day) DO UPDATE SET lease_until=?3 WHERE finished_at IS NULL AND lease_until<=?2
 RETURNING day`
    )
    .bind(day, now, until)
    .first();
  if (!lease) return;
  try {
    const cutoff = utcDay(now - 31 * DAY_MS);
    const days = await db
      .prepare('SELECT DISTINCT day FROM usage_days WHERE day<? ORDER BY day LIMIT ?')
      .bind(cutoff, MAX_DAYS)
      .all<{ day: string }>();
    if (Date.now() - start >= STOP_MS) throw Error('Slice budget');
    // A full page may mean more work. A full delete also clears the finish time.
    // If another run took the lease before this batch, the NOT NULL check on
    // slices aborts the transaction before it can delete anything without a log.
    const work: D1PreparedStatement[] = [
      db
        .prepare(
          `UPDATE cleanup_runs SET slices=CASE WHEN lease_until=?3 THEN slices+1 END,
 finished_at=?1,last_error=NULL WHERE day=?2`
        )
        .bind(days.results.length === MAX_DAYS ? null : now, day, until)
    ];
    for (const old of days.results) work.push(...closeDay(db, old.day));
    // All SQL is static. Pair each delete with changes() in the same D1 batch.
    const remove = (table: string, statement: D1PreparedStatement) => {
      work.push(
        statement,
        db
          .prepare(
            `UPDATE cleanup_runs SET
 deleted=json_set(deleted,?1,coalesce(json_extract(deleted,?1),0)+changes()),
 finished_at=CASE WHEN changes()>=500 THEN NULL ELSE finished_at END WHERE day=?2 AND lease_until=?3`
          )
          .bind('$.' + table, day, until)
      );
    };
    remove(
      'usage_days',
      db
        .prepare(
          `DELETE FROM usage_days WHERE rowid IN
 (SELECT d.rowid FROM usage_days d JOIN usage_totals t ON d.day=t.day WHERE d.day<? ORDER BY d.day LIMIT 500)`
        )
        .bind(cutoff)
    );
    remove(
      'issue_attempts',
      db
        .prepare(
          'DELETE FROM issue_attempts WHERE rowid IN (SELECT rowid FROM issue_attempts WHERE attempted_at<? LIMIT 500)'
        )
        .bind(monthsBefore(now, 3))
    );
    remove(
      'sessions',
      db
        .prepare(
          'DELETE FROM sessions WHERE rowid IN (SELECT rowid FROM sessions WHERE coalesce(revoked_at,expires_at)<? LIMIT 500)'
        )
        .bind(now - 30 * DAY_MS)
    );
    remove(
      'rate_limits',
      db
        .prepare(
          'DELETE FROM rate_limits WHERE rowid IN (SELECT rowid FROM rate_limits WHERE window_start<? LIMIT 500)'
        )
        .bind(now - 3 * DAY_MS)
    );
    remove(
      'otp_challenges',
      db
        .prepare(
          'DELETE FROM otp_challenges WHERE rowid IN (SELECT rowid FROM otp_challenges WHERE expires_at<?1 AND (expires_at>=0 OR created_at<?1) LIMIT 500)'
        )
        .bind(now - DAY_MS)
    );
    remove(
      'google_sign_ins',
      db
        .prepare(
          'DELETE FROM google_sign_ins WHERE rowid IN (SELECT rowid FROM google_sign_ins WHERE expires_at<? LIMIT 500)'
        )
        .bind(now - DAY_MS)
    );
    const ninety = now - 90 * DAY_MS;
    remove(
      'invitations',
      db
        .prepare(
          'DELETE FROM invitations WHERE rowid IN (SELECT rowid FROM invitations WHERE seats_taken=0 AND (expires_at<?1 OR cancelled_at<?1) LIMIT 500)'
        )
        .bind(ninety)
    );
    remove(
      'security_days',
      db
        .prepare('DELETE FROM security_days WHERE rowid IN (SELECT rowid FROM security_days WHERE day<? LIMIT 500)')
        .bind(utcDay(ninety))
    );
    remove(
      'usage_totals',
      db
        .prepare(
          `DELETE FROM usage_totals WHERE rowid IN (SELECT t.rowid FROM usage_totals t WHERE day<? AND NOT EXISTS (SELECT 1 FROM usage_days d WHERE d.day=t.day) LIMIT 500)`
        )
        .bind(utcDay(monthsBefore(now, 13)))
    );
    remove(
      'cleanup_runs',
      db
        .prepare('DELETE FROM cleanup_runs WHERE rowid IN (SELECT rowid FROM cleanup_runs WHERE day<? LIMIT 500)')
        .bind(utcDay(ninety))
    );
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
