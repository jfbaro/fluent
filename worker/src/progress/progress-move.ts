/**
 * Moves an account's progress batches from D1 into its learner store (decision 0234), resumable and verified, so
 * no phone ever reads a partial copy.
 */
import type { Env } from '../env.ts';
import { HttpError } from '../http.ts';

type LegacyBatch = {
  seq: number;
  id: string;
  v: number;
  received_at: number;
  changes_count: number;
  changes: string;
};

/** The source is immutable after the first transaction. Resume from the last
 * verified page even after eviction. No phone can read a partial import. */
export async function moveProgress(storage: DurableObjectStorage, env: Env, id: string, now: number) {
  const sql = storage.sql;
  if (sql.exec('SELECT 1 FROM imported').toArray().length) return;
  const db = env.DB;
  const [, boundary, limit] = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO progress_moves(user_id,through_seq)
   SELECT ?1,COALESCE(MAX(seq),0) FROM progress_batches WHERE user_id=?1`
      )
      .bind(id),
    db.prepare('SELECT through_seq, verified_at FROM progress_moves WHERE user_id=?').bind(id),
    db.prepare('SELECT window_start,count FROM rate_limits WHERE bucket=?').bind('progress:' + id)
  ]);
  const move = boundary!.results[0] as { through_seq: number; verified_at: number | null };
  let cursor = sql.exec<{ n: number }>('SELECT COALESCE(MAX(seq),0) AS n FROM progress_batches').one().n;
  if (cursor > move.through_seq) throw new Error('Inconsistent progress boundary');
  for (let page = 0; cursor < move.through_seq; page++) {
    if (page === 20) throw new HttpError(503, 'COPY_IN_PROGRESS', 'Try again shortly.', 10);
    const rows = await db
      .prepare(
        `SELECT seq,id,v,received_at,changes_count,changes FROM progress_batches
      WHERE user_id=? AND seq>? AND seq<=? ORDER BY seq LIMIT 16`
      )
      .bind(id, cursor, move.through_seq)
      .all<LegacyBatch>();
    if (!rows.results.length) throw new Error('Missing progress source');
    storage.transactionSync(() => {
      for (const row of rows.results) {
        if (row.seq !== cursor + 1) throw new Error('Incomplete progress sequence');
        sql.exec(
          'INSERT INTO progress_batches(seq,id,v,received_at,changes_count,changes) VALUES (?,?,?,?,?,?)',
          row.seq,
          row.id,
          row.v,
          row.received_at,
          row.changes_count,
          row.changes
        );
        const saved = sql.exec<LegacyBatch>('SELECT * FROM progress_batches WHERE seq=?', row.seq).one();
        if (Object.keys(row).some((k) => row[k as keyof LegacyBatch] !== saved[k as keyof LegacyBatch]))
          throw new Error('Progress copy mismatch');
        cursor = row.seq;
      }
    });
  }
  // Do not start the rollback clock before the last page is durable.
  await storage.sync();
  if (move.verified_at === null) {
    const verified = await db
      .prepare('UPDATE progress_moves SET verified_at=? WHERE user_id=? AND through_seq=? AND verified_at IS NULL')
      .bind(now, id, cursor)
      .run();
    if (!verified.meta.changes) throw new Error('Progress source changed');
  }
  storage.transactionSync(() => {
    const quota = limit!.results[0] as { window_start: number; count: number } | undefined;
    if (quota) sql.exec('INSERT OR IGNORE INTO upload_limit VALUES(1,?,?)', quota.window_start, quota.count);
    sql.exec('INSERT INTO imported VALUES(1)');
  });
}
