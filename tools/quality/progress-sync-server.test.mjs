// The progress sync endpoint on the real D1 schema (decision 0114): every migration runs on SQLite, and a small
// stand-in gives the Worker D1's prepare, bind, first, all and batch, with a batch run as one transaction.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSession } from '../../worker/src/auth.ts';
import { syncProgress } from '../../worker/src/progress.ts';
import { PROGRESS_LIMITS, parseChange } from '../../packages/shared/src/progress-sync.ts';

const NOW = Date.UTC(2026, 11, 14, 12);

function d1(db) {
  const counts = { queries: 0 };
  const run = (sql, args) => {
    counts.queries++;
    const statement = db.prepare(sql);
    if (/^\s*select/i.test(sql) || /returning/i.test(sql)) return { results: statement.all(...args), meta: {} };
    const info = statement.run(...args);
    return { results: [], meta: { changes: Number(info.changes) } };
  };
  const bound = (sql, args = []) => ({
    bind: (...values) => bound(sql, values),
    first: async () => run(sql, args).results[0] ?? null,
    all: async () => run(sql, args),
    run: async () => run(sql, args),
    now: () => run(sql, args)
  });
  return {
    counts,
    prepare: (sql) => bound(sql),
    batch: async (statements) => {
      db.exec('BEGIN');
      try {
        const results = statements.map((s) => s.now());
        db.exec('COMMIT');
        return results;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    }
  };
}

let db;
let env;

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const migrations = new URL('../../worker/migrations/', import.meta.url);
  for (const name of readdirSync(migrations)
    .filter((f) => f.endsWith('.sql'))
    .sort())
    db.exec(readFileSync(new URL(name, migrations), 'utf8'));
  for (const id of ['ana', 'bob'])
    db.exec(
      `INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES ('${id}','${id}@example.com','learner','active',0,0)`
    );
  env = { SESSION_PEPPER: 'fixture'.repeat(6), OTP_DELIVERY: 'dev-log', DB: d1(db) };
});

afterEach(() => db.close());

async function cookieOf(userId) {
  const setCookie = await openSession(env, userId, NOW, 'code');
  return setCookie.split(';')[0];
}

async function sync(user, body, { cookie, now = NOW } = {}) {
  const request = new Request('http://fluent.test/api/v1/progress/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie ?? (await cookieOf(user)) },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  try {
    const res = await syncProgress(request, env, now);
    return { status: res.status, body: await res.json() };
  } catch (err) {
    if (typeof err?.status === 'number') return { status: err.status, body: { error: err.code } };
    throw err;
  }
}

const memory = (at) => ({
  s: 2.3065,
  d: 2.11810397,
  due: at + 2 * 86_400_000,
  last: at,
  st: 2,
  ss: 'review',
  reps: 1,
  lapses: 0,
  sd: 2,
  ls: 0
});
const review = (card, at, prev = null) => ({
  k: 'review',
  card,
  at,
  day: '2026-12-14',
  grade: 3,
  ms: 1800,
  early: false,
  prev,
  after: memory(at)
});
const batch = (id, changes) => ({ id: id.padEnd(16, '0'), changes });
const rows = () =>
  db.prepare('SELECT user_id, seq, id, changes_count FROM progress_batches ORDER BY user_id, seq').all();

describe('progress sync on the server', () => {
  it('numbers each sent batch per account and hands it to the account’s other phones', async () => {
    const first = await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      push: [batch('phone-a-1', [review('c1', NOW - 1000)])]
    });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      stored: [{ id: 'phone-a-1'.padEnd(16, '0'), seq: 1 }],
      pull: [],
      cursor: 1,
      cursorId: 'phone-a-1'.padEnd(16, '0'),
      more: false
    });
    const other = await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [] });
    expect(other.body.pull).toEqual([
      { id: 'phone-a-1'.padEnd(16, '0'), seq: 1, v: 1, changes: [review('c1', NOW - 1000)] }
    ]);
    expect(other.body.cursor).toBe(1);
    // Another account sees nothing of it, and numbers its own batches from 1
    const bob = await sync('bob', {
      accountId: 'bob',
      cursor: 0,
      cursorId: null,
      push: [batch('bob-1', [review('c9', NOW)])]
    });
    expect(bob.body.pull).toEqual([]);
    expect(bob.body.stored[0].seq).toBe(1);
  });

  it('stores a batch sent twice once, and confirms it with the same number (an answer lost on the way)', async () => {
    const sent = batch('retry', [review('c1', NOW - 5000)]);
    const once = await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [sent] });
    const again = await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [sent] });
    expect(again.body.stored).toEqual(once.body.stored);
    expect(again.body.pull).toEqual([]);
    expect(rows()).toHaveLength(1);
  });

  it('keeps arrival order across phones and skips a phone’s own batches when it reads', async () => {
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('a1', [review('c1', NOW - 3000)])] });
    const b = await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      push: [batch('b1', [review('c2', NOW - 2000)]), batch('b2', [review('c3', NOW - 1000)])]
    });
    expect(b.body.stored.map((s) => s.seq)).toEqual([2, 3]);
    expect(b.body.pull.map((p) => p.id)).toEqual(['a1'.padEnd(16, '0')]);
    expect(b.body.cursor).toBe(3);
    expect(b.body.cursorId).toBe('b2'.padEnd(16, '0'));
  });

  it('answers in pages, oldest first, and says when more batches wait', async () => {
    const many = Array.from({ length: PROGRESS_LIMITS.pullBatches + 5 }, (_, i) =>
      batch(`bulk-${String(i).padStart(4, '0')}`, [review(`c${i}`, NOW - 10_000 + i)])
    );
    for (let i = 0; i < many.length; i += PROGRESS_LIMITS.pushBatches)
      await sync('ana', {
        accountId: 'ana',
        cursor: 0,
        cursorId: null,
        push: many.slice(i, i + PROGRESS_LIMITS.pushBatches)
      });
    const page1 = await sync('bob', { accountId: 'bob', cursor: 0, cursorId: null, push: [] });
    expect(page1.body.pull).toEqual([]); // another account
    const first = await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [] });
    expect(first.body.pull).toHaveLength(PROGRESS_LIMITS.pullBatches);
    expect(first.body.more).toBe(true);
    const second = await sync('ana', {
      accountId: 'ana',
      cursor: first.body.cursor,
      cursorId: first.body.cursorId,
      push: []
    });
    expect(second.body.pull.map((p) => p.seq)).toEqual([101, 102, 103, 104, 105]);
    expect(second.body.more).toBe(false);
  });

  it('refuses progress for another account, a signed-out phone and any change out of range, storing nothing', async () => {
    const wrong = await sync('ana', {
      accountId: 'bob',
      cursor: 0,
      cursorId: null,
      push: [batch('x1', [review('c1', NOW)])]
    });
    expect(wrong).toMatchObject({ status: 409, body: { error: 'ACCOUNT_MISMATCH' } });
    const signedOut = await sync(
      'ana',
      { accountId: 'ana', cursor: 0, cursorId: null, push: [] },
      { cookie: 'fluent_session=' + 'f'.repeat(64) }
    );
    expect(signedOut).toMatchObject({ status: 401, body: { error: 'SIGNED_OUT' } });
    for (const bad of [
      { ...review('c1', NOW), grade: 7 },
      { ...review('c1', NOW), at: 5 },
      { ...review('c1', NOW), after: { ...memory(NOW), s: Number.NaN } },
      {
        k: 'personal',
        id: 'u-1',
        at: NOW,
        item: { term: 'x', meaning: '', note: 'n'.repeat(5000), private: true, status: 'private', createdAt: NOW }
      },
      { k: 'setting', key: 'appearance', at: NOW, value: 'night' },
      { k: 'drop-table', at: NOW }
    ]) {
      const res = await sync('ana', {
        accountId: 'ana',
        cursor: 0,
        cursorId: null,
        push: [batch('bad', [review('c2', NOW), bad])]
      });
      expect(res).toMatchObject({ status: 400, body: { error: 'INVALID_BATCH' } });
    }
    expect(rows()).toHaveLength(0);
  });

  it('stores only the fields each change has, so nothing else the phone sends reaches the database', async () => {
    const extra = { ...review('c1', NOW), email: 'ana@example.com', after: { ...memory(NOW), cardId: 'c1' } };
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('clean', [extra])] });
    const stored = JSON.parse(db.prepare('SELECT changes FROM progress_batches').get().changes);
    expect(stored).toEqual([review('c1', NOW)]);
    expect(stored[0]).toEqual(parseChange(stored[0]));
  });

  it('tells a phone to send everything again when the batch under its cursor is gone or different (a restore)', async () => {
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('a1', [review('c1', NOW - 3000)])] });
    db.exec('DELETE FROM progress_batches'); // the database went back to before the batch
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('b1', [review('c2', NOW - 2000)])] });
    // seq 1 exists again, but it is another batch: the phone that read a1 as 1 must not trust its cursor
    const stale = await sync('ana', {
      accountId: 'ana',
      cursor: 1,
      cursorId: 'a1'.padEnd(16, '0'),
      push: [batch('a2', [review('c3', NOW - 1000)])]
    });
    expect(stale.body).toEqual({ stored: [], pull: [], cursor: 0, cursorId: null, more: false, reset: true });
    expect(rows().map((r) => r.id)).toEqual(['b1'.padEnd(16, '0')]);
    const past = await sync('ana', { accountId: 'ana', cursor: 9, cursorId: 'zzzz'.padEnd(16, '0'), push: [] });
    expect(past.body.reset).toBe(true);
  });

  it('limits how many uploads an account makes in a day', async () => {
    db.prepare('INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, ?)').run(
      'progress:ana',
      NOW - 1000,
      PROGRESS_LIMITS.pushesPerDay
    );
    const res = await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      push: [batch('late', [review('c1', NOW)])]
    });
    expect(res.status).toBe(429);
    // Reading is still allowed: other phones' progress keeps arriving
    const read = await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [] });
    expect(read.status).toBe(200);
  });

  it('removes an account’s progress with the account', async () => {
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('a1', [review('c1', NOW)])] });
    db.exec("DELETE FROM users WHERE id = 'ana'");
    expect(rows()).toHaveLength(0);
  });

  it('stays within D1’s 50 queries per call with a full request', async () => {
    const cookie = await cookieOf('ana');
    const full = Array.from({ length: PROGRESS_LIMITS.pushBatches }, (_, b) =>
      batch(
        `full-${b}`,
        Array.from({ length: 200 }, (_, i) => review(`card-${b}-${i}`, NOW - 100_000 + i))
      )
    );
    const before = env.DB.counts.queries;
    const res = await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: full }, { cookie });
    expect(res.status).toBe(200);
    expect(res.body.stored).toHaveLength(PROGRESS_LIMITS.pushBatches);
    expect(env.DB.counts.queries - before).toBeLessThanOrEqual(12);
  });
});
