/**
 * Moves an account's usage reports from D1 into its learner store (decision 0570), once and resumable. D1 has already
 * counted them, so they arrive as they are and add nothing; only what the phones send afterwards changes the totals.
 */
import type { Env } from '../env.ts';
import { HttpError } from '../http.ts';
import { holdsUsage, keepDay, startUsage, type StoredDay } from './usage-store.ts';

const PAGE = 100;
/** Pages one request copies; an account with more goes on at the next one, from the last report it kept */
const PAGES = 10;

/** Run under the store's input gate, so no upload finds half a copy. */
export async function moveUsage(storage: DurableObjectStorage, env: Env, id: string, now: number): Promise<void> {
  const sql = storage.sql;
  if (holdsUsage(sql)) return;
  const db = env.DB;
  // From this row on, D1 refuses to change the account's reports (migration 0022), so the pages below stay true.
  const [, person, uncounted] = await db.batch([
    db.prepare('INSERT OR IGNORE INTO usage_moves(user_id,moved_at) VALUES(?,?)').bind(id, now),
    db.prepare('SELECT days,studied FROM usage_members WHERE user_id=?').bind(id),
    // A phone two accounts shared was counted once in D1, for the last report it sent. From here on it counts once for
    // each account, so the one D1 left out joins the totals now.
    db
      .prepare(
        `SELECT d.day,d.data FROM usage_days d WHERE d.user_id=?1
  AND NOT EXISTS(SELECT 1 FROM usage_days o WHERE o.user_id=?1 AND o.install_id=d.install_id AND o.day>d.day)
  AND EXISTS(SELECT 1 FROM usage_days o WHERE o.install_id=d.install_id AND (o.day,o.rowid)>(d.day,d.rowid))`
      )
      .bind(id)
  ]);
  for (let page = 0; ; page++) {
    if (page === PAGES) throw new HttpError(503, 'COPY_IN_PROGRESS', 'Try again shortly.', 10);
    const last = sql
      .exec<StoredDay>('SELECT install_id,day FROM usage_days ORDER BY install_id DESC,day DESC LIMIT 1')
      .toArray()[0];
    const { results } = await db
      .prepare(
        `SELECT install_id,day,revision,received_at,data FROM usage_days
  WHERE user_id=? AND (install_id,day)>(?,?) ORDER BY install_id,day LIMIT ?`
      )
      .bind(id, last?.install_id ?? '', last?.day ?? '', PAGE)
      .all<StoredDay>();
    storage.transactionSync(() => {
      for (const report of results) keepDay(sql, report);
    });
    if (results.length < PAGE) break;
  }
  const known = person!.results[0] as { days: number; studied: string } | undefined;
  storage.transactionSync(() =>
    startUsage(sql, id, known ?? { days: 0, studied: '' }, uncounted!.results as Pick<StoredDay, 'day' | 'data'>[])
  );
}
