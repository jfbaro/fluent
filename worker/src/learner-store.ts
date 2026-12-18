import type { Env } from './env.ts';
import { fail, HttpError, json } from './http.ts';
import { exchange, progressRequest } from './progress.ts';
import { moveProgress } from './progress-move.ts';

/** One private SQLite database for each account. Only the Worker holds the binding. */
export class LearnerStore implements DurableObject {
  constructor(
    private ctx: DurableObjectState,
    private env: Env
  ) {
    const sql = ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS versions(version INTEGER PRIMARY KEY)');
    if (!sql.exec('SELECT 1 FROM versions WHERE version=1').toArray().length)
      ctx.storage.transactionSync(() => {
        sql.exec(
          'CREATE TABLE progress_batches(seq INTEGER PRIMARY KEY,id TEXT UNIQUE,v INTEGER,received_at INTEGER,changes_count INTEGER,changes TEXT)'
        );
        sql.exec('CREATE TABLE checkpoint(singleton INTEGER PRIMARY KEY,seq INTEGER,id TEXT,next_at INTEGER)');
        sql.exec('CREATE TABLE checkpoint_parts(name TEXT PRIMARY KEY, changes TEXT)');
        sql.exec('CREATE TABLE upload_limit(singleton INTEGER PRIMARY KEY,window_start INTEGER,count INTEGER)');
        sql.exec('CREATE TABLE imported(done INTEGER PRIMARY KEY)');
        sql.exec('INSERT INTO versions VALUES(1)');
      });
  }
  async fetch(request: Request): Promise<Response> {
    try {
      const id = request.headers.get('account')!;
      const now = Number(request.headers.get('time'));
      const path = new URL(request.url).pathname;
      const storage = this.ctx.storage,
        sql = storage.sql;
      if (path === '/remove') {
        await this.ctx.blockConcurrencyWhile(() => storage.deleteAll());
        return json({ removed: true });
      }
      if (path === '/reset') {
        storage.transactionSync(() => {
          sql.exec('DELETE FROM progress_batches');
          sql.exec('DELETE FROM checkpoint');
          sql.exec('DELETE FROM checkpoint_parts');
          sql.exec('DELETE FROM upload_limit');
          sql.exec('INSERT OR IGNORE INTO imported VALUES(1)');
        });
        return json({ reset: true });
      }
      if (path === '/saved') {
        const saved =
          sql.exec('SELECT 1 FROM progress_batches UNION ALL SELECT 1 FROM checkpoint LIMIT 1').toArray().length > 0;
        if (saved || sql.exec('SELECT 1 FROM imported').toArray().length) return json({ saved });
        const legacy = await this.env.DB.prepare('SELECT 1 FROM progress_batches WHERE user_id=? LIMIT 1')
          .bind(id)
          .first();
        return json({ saved: !!legacy });
      }
      if (path !== '/sync' && path !== '/copy') return fail(404, 'NOT_FOUND');
      const body = path === '/sync' ? await progressRequest(request, id) : null;
      if (!sql.exec('SELECT 1 FROM imported').toArray().length) {
        const failed = await this.ctx.blockConcurrencyWhile(async () => {
          try {
            await moveProgress(storage, this.env, id, now);
            return false;
          } catch {
            return true;
          }
        });
        if (failed) return fail(503, 'COPY_IN_PROGRESS', 'Try again shortly.', 10);
      }
      return body ? storage.transactionSync(() => exchange(sql, body, now)) : json({ copied: true });
    } catch (err) {
      if (err instanceof HttpError) return fail(err.status, err.code, err.message, err.retryAfter);
      // Do not send private SQLite errors to the Worker log.
      return fail(503, 'STORE_UNAVAILABLE', 'Try again shortly.', 30);
    }
  }
}
