/**
 * The per-account SQLite Durable Object (decisions 0234, 0235 and 0570): the account's saved progress batches, its
 * checkpoint, its upload limit, the latest request to start as new (0402), its sessions and its phones' usage reports.
 * Only this Worker reaches it, and only for its own account.
 */
import { wakeInTime } from './store-alarm.ts';
import { demote, expireSessions, identify, issueSession, liveSession, removeKey, revoke } from './store-sessions.ts';
import type { Env } from '../env.ts';
import { fail, HttpError, json } from '../http.ts';
import { erasureOf, exchange, progressRequest } from '../progress/progress.ts';
import { moveProgress } from '../progress/progress-move.ts';
import { moveUsage } from '../usage/usage-move.ts';
import {
  confirmed,
  forgetOldUsage,
  keepUpload,
  learnerSummary,
  reportsSince,
  unconfirmed,
  USAGE_TABLES
} from '../usage/usage-store.ts';
import { sendChanges } from '../usage/usage-tally.ts';
import { usageRequest } from '../usage/usage-upload.ts';

/**
 * Empties the account's saved progress: its batches, checkpoint, folded ids and upload count. The legacy copy in D1
 * is never read again (decision 0234). Call inside transactionSync.
 */
function clearProgress(sql: SqlStorage): void {
  sql.exec('DELETE FROM progress_batches');
  sql.exec('DELETE FROM checkpoint');
  sql.exec('DELETE FROM checkpoint_parts');
  sql.exec('DELETE FROM folded_batches');
  sql.exec('DELETE FROM upload_limit');
  sql.exec('INSERT OR IGNORE INTO imported VALUES(1)');
}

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
    if (!sql.exec('SELECT 1 FROM versions WHERE version=2').toArray().length)
      ctx.storage.transactionSync(() => {
        sql.exec(
          'CREATE TABLE sessions(token_mac TEXT PRIMARY KEY,via TEXT,last_seen_at INTEGER,expires_at INTEGER,revoked_at INTEGER,email TEXT,role TEXT)'
        );
        sql.exec('CREATE TABLE legacy_closed(singleton INTEGER PRIMARY KEY)');
        sql.exec('INSERT INTO versions VALUES(2)');
      });
    if (!sql.exec('SELECT 1 FROM versions WHERE version=3').toArray().length)
      ctx.storage.transactionSync(() => {
        // The number and place of each batch folded into the checkpoint, to check a phone's cursor behind it (0381, 0574)
        sql.exec('CREATE TABLE folded_batches(seq INTEGER PRIMARY KEY,id TEXT)');
        sql.exec('INSERT INTO versions VALUES(3)');
      });
    if (!sql.exec('SELECT 1 FROM versions WHERE version=4').toArray().length)
      ctx.storage.transactionSync(() => {
        // The latest request to start as new, which every phone of the account applies once (0402)
        sql.exec('CREATE TABLE erasure(singleton INTEGER PRIMARY KEY,id TEXT,at INTEGER)');
        sql.exec('INSERT INTO versions VALUES(4)');
      });
    if (!sql.exec('SELECT 1 FROM versions WHERE version=5').toArray().length)
      ctx.storage.transactionSync(() => {
        // When each session signed in, and with which passkey (0534). Unknown for the ones already open
        sql.exec('ALTER TABLE sessions ADD COLUMN proved_at INTEGER');
        sql.exec('ALTER TABLE sessions ADD COLUMN key_id TEXT');
        sql.exec('INSERT INTO versions VALUES(5)');
      });
    if (!sql.exec('SELECT 1 FROM versions WHERE version=6').toArray().length)
      ctx.storage.transactionSync(() => {
        for (const table of USAGE_TABLES) sql.exec(table);
        sql.exec('INSERT INTO versions VALUES(6)');
      });
  }

  /** The store wakes on its own to forget old reports and ended sessions, and to offer the tally what it missed. */
  async alarm() {
    const now = Date.now();
    const { storage } = this.ctx;
    storage.transactionSync(() => forgetOldUsage(storage.sql, now));
    await this.reportChanges();
    await expireSessions(storage, now);
  }

  /** Sends the tally every usage change it has not confirmed. What it misses stays here for the next try. */
  private async reportChanges() {
    const { sql } = this.ctx.storage;
    const waiting = unconfirmed(sql);
    if (waiting && (await sendChanges(this.env, waiting))) confirmed(sql, waiting.through);
  }

  // A failure inside blockConcurrencyWhile would otherwise restart the instance.
  private async serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = await this.ctx.blockConcurrencyWhile(async () => {
      try {
        return { value: await fn() };
      } catch (error) {
        return { error };
      }
    });
    if ('error' in result) throw result.error;
    return result.value;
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
        storage.transactionSync(() => clearProgress(sql));
        return json({ reset: true });
      }
      if (path === '/erase') {
        // Under the input gate, so a copy from D1 or a round in progress finishes first and nothing lands between
        const erased = await this.serial(async () =>
          storage.transactionSync(() => {
            clearProgress(sql);
            const erasure = crypto.randomUUID();
            sql.exec('INSERT OR REPLACE INTO erasure VALUES(1,?,?)', erasure, now);
            return erasure;
          })
        );
        return json({ erased });
      }
      if (path === '/saved') {
        const erased = erasureOf(sql) ?? undefined;
        const saved =
          sql.exec('SELECT 1 FROM progress_batches UNION ALL SELECT 1 FROM checkpoint LIMIT 1').toArray().length > 0;
        if (saved || sql.exec('SELECT 1 FROM imported').toArray().length) return json({ saved, erased });
        const legacy = await this.env.DB.prepare('SELECT 1 FROM progress_batches WHERE user_id=? LIMIT 1')
          .bind(id)
          .first();
        return json({ saved: !!legacy, erased });
      }
      const mac = request.headers.get('mac') ?? '';
      if (path === '/open') {
        const { headers } = request;
        await this.serial(() => issueSession(storage, this.env, id, mac, headers.get('via')!, headers.get('key'), now));
        return json({ opened: true });
      }
      if (path === '/remove-key') {
        const key = { id: request.headers.get('key')!, profile: request.headers.get('profile')! };
        await this.serial(() => removeKey(storage, this.env, id, key, mac, now));
        return json({ removed: true });
      }
      if (path === '/demote') {
        await this.serial(() => demote(storage, this.env, id, now));
        return json({ demoted: true });
      }
      if (path === '/block' || path === '/logout' || path === '/logout-all') {
        await this.serial(async () => {
          if (path !== '/block') await identify(storage, this.env, id, mac, now, request.headers);
          await revoke(storage, this.env, id, mac, path, now);
        });
        return json({ ended: true });
      }
      if (path === '/usage-summary' || path === '/usage-reports') {
        await this.serial(() => moveUsage(storage, this.env, id, now));
        const from = request.headers.get('from')!;
        return json(path === '/usage-summary' ? learnerSummary(sql, from) : reportsSince(sql, from));
      }
      const session =
        path === '/copy' ? null : await this.serial(() => identify(storage, this.env, id, mac, now, request.headers));
      if (path === '/check' && session) return json(session.user, 200, session.renew ? { renew: '1' } : {});
      if (path === '/usage') {
        const upload = await usageRequest(request, id, now);
        await this.serial(() => moveUsage(storage, this.env, id, now));
        const kept = storage.transactionSync(() => liveSession(sql, mac, now) && keepUpload(sql, upload, now));
        if (!kept) return fail(401, 'SIGNED_OUT');
        await this.reportChanges();
        await wakeInTime(storage, now);
        return json(upload.answer, 200, session?.renew ? { renew: '1' } : {});
      }
      if (path !== '/sync' && path !== '/copy') return fail(404, 'NOT_FOUND');
      const body = path === '/sync' ? await progressRequest(request, id) : null;
      if (!sql.exec('SELECT 1 FROM imported').toArray().length)
        await this.serial(() => moveProgress(storage, this.env, id, now));
      if (!body) return json({ copied: true });
      return storage.transactionSync(() => {
        if (!liveSession(sql, mac, now)) return fail(401, 'SIGNED_OUT');
        const answer = exchange(sql, body, now, request.headers.get('busy') === '1');
        if (session?.renew) answer.headers.set('renew', '1');
        return answer;
      });
    } catch (err) {
      if (err instanceof HttpError) return fail(err.status, err.code, err.message, err.retryAfter);
      // Do not send private SQLite errors to the Worker log.
      return fail(503, 'STORE_UNAVAILABLE', 'Try again shortly.', 30);
    }
  }
}
