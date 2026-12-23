/** Check the progress contract on separate, disposable learner stores. */
import * as fc from 'fast-check';
import { runs } from '../../tests/properties/property-runs.ts';
import { maintainStores } from '../../worker/src/learner-store/store-client.ts';
import { buildCheckpoint } from '../../packages/shared/src/checkpoint.ts';
import { checkpointBefore513 } from '../../tests/support/checkpoint-before-513.ts';
import { checkpointBefore590 } from '../../tests/support/checkpoint-before-590.ts';
import { learnerStores } from './support/learner-store.mjs';
// The progress sync endpoint on the real D1 schema (decision 0114), with every migration run on SQLite
// (support/d1-sqlite.mjs).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSession, signedIn } from '../../worker/src/sign-in/auth.ts';
import { startAsNew } from '../../worker/src/progress/start-as-new.ts';
import { syncProgress } from '../../worker/src/progress/progress.ts';
import {
  FOLDS_EVERY_ANSWER,
  PROGRESS_FORMAT,
  PROGRESS_LIMITS,
  parseChange
} from '../../packages/shared/src/progress-sync.ts';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';

const NOW = Date.UTC(2026, 11, 14, 12);

let db;
let env;

function openAccounts() {
  db = migratedDatabase(['ana', 'bob']);
  env = { SESSION_PEPPER: 'fixture'.repeat(6), OTP_DELIVERY: 'dev-log', DB: d1(db) };
  env.LEARNERS = learnerStores(env);
}

function closeAccounts() {
  env.LEARNERS.close();
  db.close();
}

beforeEach(openAccounts);
afterEach(closeAccounts);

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
const review = (card, at, before = null) => ({
  k: 'review',
  card,
  at,
  day: '2026-12-14',
  grade: 3,
  ms: 1800,
  early: false,
  before,
  after: memory(at)
});
const batch = (id, changes) => ({ id: id.padEnd(16, '0'), changes });
/** The place of a batch in the store: its id and when it was saved (decision 0574) */
const place = (id, savedAt = NOW) => id.padEnd(16, '0') + '@' + savedAt;
const rows = () =>
  ['ana', 'bob'].flatMap((id) =>
    env.LEARNERS.sql(id)
      .prepare('SELECT ? AS user_id, seq, id, changes_count FROM progress_batches ORDER BY seq')
      .all(id)
  );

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
      cursorId: place('phone-a-1'),
      more: false
    });
    const other = await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [] });
    expect(other.body.pull).toEqual([{ id: place('phone-a-1'), seq: 1, v: 1, changes: [review('c1', NOW - 1000)] }]);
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
    expect(b.body.pull.map((p) => p.id)).toEqual([place('a1')]);
    expect(b.body.cursor).toBe(3);
    expect(b.body.cursorId).toBe(place('b2'));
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

  it('only the owning account can pull its saved answer, even at the same cursor', async () => {
    const saved = batch('own', [review('c1', NOW)]);
    expect((await sync('ana', { accountId: 'ana', cursor: 0, push: [saved] })).status).toBe(200);
    const before = rows();
    expect((await sync('bob', { accountId: 'bob', cursor: 0 })).body.pull).toEqual([]);
    expect(await sync('bob', { accountId: 'ana', cursor: 0 })).toMatchObject({
      status: 409,
      body: { error: 'ACCOUNT_MISMATCH' }
    });
    expect((await sync('ana', { accountId: 'ana', cursor: 0 })).body.pull).toHaveLength(1);
    expect(rows()).toEqual(before);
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
      { ...review('c1', NOW), before: { ...memory(NOW - 1000), st: 9 } },
      { ...review('c1', NOW), before: undefined },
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
    const extra = {
      ...review('c1', NOW, memory(NOW - 86_400_000)),
      email: 'ana@example.com',
      after: { ...memory(NOW), cardId: 'c1' }
    };
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('clean', [extra])] });
    const stored = JSON.parse(env.LEARNERS.sql('ana').prepare('SELECT changes FROM progress_batches').get().changes);
    expect(stored).toEqual([review('c1', NOW, memory(NOW - 86_400_000))]);
    expect(stored[0]).toEqual(parseChange(stored[0]));
  });

  it('tells a phone to send everything again when the batch under its cursor is gone or different (a restore)', async () => {
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('a1', [review('c1', NOW - 3000)])] });
    env.LEARNERS.sql('ana').exec('DELETE FROM progress_batches'); // the database went back to before the batch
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

  it('starts a phone over when its batch was sent again after a restore and got the number it had (0574)', async () => {
    const sent = (id, card) => [batch(id, [review(card, NOW - 3000)])];
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: sent('a1', 'c1') });
    const read = await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: sent('b1', 'c2') });
    expect(read.body).toMatchObject({ cursor: 2, cursorId: place('b1') });
    env.LEARNERS.sql('ana').exec('DELETE FROM progress_batches'); // the database went back to before both
    // Another batch is number 1 now, and b1 is number 2 again
    const now = NOW + 1000;
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: sent('a2', 'c3') }, { now });
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: sent('b1', 'c2') }, { now });
    expect(rows().map((r) => r.id)).toEqual(['a2'.padEnd(16, '0'), 'b1'.padEnd(16, '0')]);
    const ask = { accountId: 'ana', cursor: 2, cursorId: read.body.cursorId, push: sent('a3', 'c4') };
    expect((await sync('ana', ask, { now })).body).toEqual({
      stored: [],
      pull: [],
      cursor: 0,
      cursorId: null,
      more: false,
      reset: true
    });
    expect(rows()).toHaveLength(2);
  });

  it('takes the batch id alone from a phone that kept it before 0574, and answers with its whole place', async () => {
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('a1', [review('c1', NOW - 3000)])] });
    const kept = { accountId: 'ana', cursor: 1, push: [] };
    // Nothing new to read: the phone still learns the place it is at
    const answer = await sync('ana', { ...kept, cursorId: 'a1'.padEnd(16, '0') });
    expect(answer.body).toEqual({ stored: [], pull: [], cursor: 1, cursorId: place('a1'), more: false });
    expect((await sync('ana', { ...kept, cursorId: answer.body.cursorId })).body).toEqual(answer.body);
    // Only the whole id counts, never the start of one, and a cursor with no id is no place
    for (const cursorId of ['a1', '', null, place('a1', NOW + 1)])
      expect((await sync('ana', { ...kept, cursorId })).body.reset).toBe(true);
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
    await maintainStores(env);
    await maintainStores(env);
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

const DAY = 86400000;
/** `count` old batches of one card, answered in one day, or `daily` once a day as a learner answers (0518) */
function seed(count, { daily = false } = {}) {
  const stmt = db.prepare("INSERT INTO progress_batches VALUES('ana',?,?,1,?,1,?)");
  for (let i = 1; i <= count; i++) {
    const at = daily ? NOW - (80 - i) * DAY : NOW - (60 - i / 100) * DAY;
    const answer = daily ? { ...review('c', at), day: new Date(at).toISOString().slice(0, 10) } : review('c', at);
    stmt.run(i, 'old-' + String(i).padStart(16, '0'), NOW - 50 * DAY + i, JSON.stringify([answer]));
  }
}
it('copies a lost phone’s D1 history once, resuming at a verified page after interruption', async () => {
  seed(40);
  const legacy = db.prepare('SELECT seq,id,changes FROM progress_batches ORDER BY seq').all();
  const store = env.LEARNERS.sql('ana');
  store.exec(
    "CREATE TRIGGER interrupt BEFORE INSERT ON progress_batches WHEN NEW.seq=22 BEGIN SELECT RAISE(ABORT,'stop'); END;"
  );
  expect((await sync('ana', { accountId: 'ana', cursor: 0 })).status).toBe(503);
  expect(rows()).toHaveLength(16);
  expect(db.prepare('SELECT verified_at FROM progress_moves').get().verified_at).toBeNull();
  expect(() => seed(1)).toThrow('Progress moved');
  store.exec('DROP TRIGGER interrupt');
  const res = await sync('ana', { accountId: 'ana', cursor: 0 });
  expect(res.body.pull).toHaveLength(40);
  expect(store.prepare('SELECT seq,id,changes FROM progress_batches ORDER BY seq').all()).toEqual(legacy);
  expect(db.prepare('SELECT seq,id,changes FROM progress_batches ORDER BY seq').all()).toEqual(legacy);
  expect(db.prepare('SELECT verified_at FROM progress_moves').get().verified_at).toBe(NOW);
});
it('requires exact coverage, survives a crash, racing phones, a late proposal and an old cursor', async () => {
  seed(40, { daily: true });
  const ask = {
    accountId: 'ana',
    cursor: 40,
    cursorId: 'old-' + String(40).padStart(16, '0'),
    format: FOLDS_EVERY_ANSWER
  };
  const { source } = (await sync('ana', ask)).body;
  const checkpoint = buildCheckpoint(source);
  const body = { ...ask, checkpoint };
  // Every answer stays (decision 0590)
  expect(checkpoint.keep).toHaveLength(40);
  expect((await sync('ana', { ...ask, checkpoint: { ...checkpoint, keep: checkpoint.keep.slice(1) } })).status).toBe(
    400
  );
  expect(rows()).toHaveLength(40);
  const store = env.LEARNERS.sql('ana');
  store.exec("CREATE TRIGGER interrupt BEFORE DELETE ON progress_batches BEGIN SELECT RAISE(ABORT,'stop'); END;");
  expect((await sync('ana', body)).status).toBe(503);
  expect(store.prepare('SELECT * FROM checkpoint').all()).toEqual([]);
  expect(store.prepare('SELECT * FROM checkpoint_parts').all()).toEqual([]);
  store.exec('DROP TRIGGER interrupt');
  const pushed = await sync('ana', { ...ask, push: [batch('next', [review('d', NOW)])] });
  expect(pushed.body.cursor).toBe(41);
  const replies = await Promise.all([sync('ana', body), sync('ana', body)]);
  expect(replies.map((r) => r.status)).toEqual([200, 200]);
  expect(rows().map((r) => r.seq)).toEqual([41]);
  // The checkpoint and the numbers folded into it keep each batch's place, so a cursor behind them is checked as well
  const old = (i, savedAt = NOW - 50 * DAY + i) => place('old-' + String(i).padStart(16, '0'), savedAt);
  expect(store.prepare('SELECT seq,id FROM checkpoint').all()).toEqual([{ seq: 40, id: old(40) }]);
  expect((await sync('ana', { ...ask, cursorId: old(40) })).body.cursor).toBe(41);
  expect((await sync('ana', { ...ask, cursor: 2, cursorId: old(2) })).body.folded).toBe(true);
  for (const cursor of [2, 40])
    expect((await sync('ana', { ...ask, cursor, cursorId: old(cursor, NOW) })).body.reset).toBe(true);
  const stale = await sync('ana', { ...ask, cursor: 2, cursorId: 'old-' + String(2).padStart(16, '0') });
  expect(stale.body).toMatchObject({ cursor: 40, folded: true, more: true });
  // Behind the checkpoint too, a cursor that names another batch than the one folded under its number starts over
  const lost = await sync('ana', { ...ask, cursor: 2, cursorId: 'lost'.padEnd(16, '0') });
  expect(lost.body).toEqual({ stored: [], pull: [], cursor: 0, cursorId: null, more: false, reset: true });
  expect(stale.body.pull[0].changes).toEqual(checkpoint.keep.map((i) => source.changes[i]));
  expect((await sync('ana', { accountId: 'ana', cursor: 0 })).body.pull[0].v).toBe(2);
  expect((await sync('ana', ask)).body.pull[0].seq).toBe(41);
  const next = { ...ask, cursor: 41, cursorId: pushed.body.cursorId };
  const now = NOW + 36 * DAY;
  const source2 = (await sync('ana', next, { now })).body.source;
  await sync('ana', { ...next, checkpoint: buildCheckpoint(source2) }, { now });
  await sync('ana', body, { now });
  expect(store.prepare('SELECT seq FROM checkpoint').all()).toEqual([{ seq: 41 }]);
  expect(rows()).toHaveLength(0);
  expect((await sync('ana', { ...next, push: [batch('later', [review('e', now)])] }, { now })).body.cursor).toBe(42);
});

it('reads a checkpoint from its start when the page a phone holds is of another one with the same number (0574)', async () => {
  // Two cards with a history too long for one page
  const long = (card) =>
    Array.from({ length: 2500 }, (_, i) => ({ ...review(card, NOW - (60 - i / 100) * DAY), ms: i }));
  const store = env.LEARNERS.sql('ana');
  await sync('ana', { accountId: 'ana', cursor: 0 });
  store.exec(`INSERT INTO checkpoint VALUES(1,40,'${place('last')}',0)`);
  for (const card of ['a', 'b'])
    store.prepare('INSERT INTO checkpoint_parts VALUES(?,?)').run('card:' + card, JSON.stringify(long(card)));
  const ask = { accountId: 'ana', cursor: 0, cursorId: null, format: 2, push: [] };
  const cardsOf = (answer) => [...new Set(answer.body.pull[0].changes.map((c) => c.card))];
  const first = await sync('ana', ask);
  expect(cardsOf(first)).toEqual(['a']);
  expect(first.body.page).toEqual({ upTo: 40, id: place('last'), after: 'card:a' });
  expect(cardsOf(await sync('ana', { ...ask, page: first.body.page }))).toEqual(['b']);
  // The store went back and folded another history up to the same number, or the page is from before 0574
  for (const id of [place('last', NOW + 1), undefined])
    expect(cardsOf(await sync('ana', { ...ask, page: { ...first.body.page, id } }))).toEqual(['a']);
});

it('refuses a checkpoint built by an earlier rule, offers none to its release, folds nothing and keeps saving (0518, 0590)', async () => {
  // Card c answered once a day for 40 days, missed on days 3 and 39: the rule before R513 keeps only day 39's miss, and
  // the rule of 0518 folds away the answers of the days Listen samples only after late Undos
  const stmt = db.prepare("INSERT INTO progress_batches VALUES('ana',?,?,1,?,1,?)");
  for (let i = 1; i <= 40; i++)
    stmt.run(
      i,
      'old-' + String(i).padStart(16, '0'),
      NOW - 50 * DAY + i,
      JSON.stringify([
        {
          ...review('c', NOW - (90 - i) * DAY),
          grade: i === 3 || i === 39 ? 1 : 3,
          day: new Date(NOW - (90 - i) * DAY).toISOString().slice(0, 10)
        }
      ])
    );
  const ask = {
    accountId: 'ana',
    cursor: 40,
    cursorId: 'old-' + String(40).padStart(16, '0'),
    format: FOLDS_EVERY_ANSWER
  };
  // A release from before 0590 is offered nothing to fold, so it never builds a selection the store would refuse
  for (const format of [undefined, 2, 4]) expect((await sync('ana', { ...ask, format })).body.source).toBeUndefined();
  const { source } = (await sync('ana', ask)).body;
  const now = buildCheckpoint(source);
  for (const before of [checkpointBefore513(source), checkpointBefore590(source)]) {
    // Each rule refuses the other's selection: a phone or store on either release only waits for the other
    expect(before.keep).not.toEqual(now.keep);
    expect(now.keep.map((i) => source.changes[i].at)).toContain(NOW - 87 * DAY);
    expect((await sync('ana', { ...ask, checkpoint: before })).status).toBe(400);
  }
  expect(checkpointBefore513(source).keep.map((i) => source.changes[i].at)).not.toContain(NOW - 87 * DAY);
  expect(rows()).toHaveLength(40);
  expect(env.LEARNERS.sql('ana').prepare('SELECT * FROM checkpoint').all()).toEqual([]);
  const pushed = await sync('ana', { ...ask, push: [batch('next', [review('d', NOW)])] });
  expect(pushed.status).toBe(200);
  expect(pushed.body.cursor).toBe(41);
  expect((await sync('ana', { ...ask, checkpoint: now })).status).toBe(200);
  expect(rows().map((r) => r.seq)).toEqual([41]);
});

describe('the answer to Hide card’s question, which releases before 0550 would refuse (decision 0550)', () => {
  const asks = (at, value) => ({ k: 'setting', key: 'confirmHide', at, value });
  const read = async (format, now = NOW) =>
    (await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, format, push: [] }, { now })).body;

  it('is kept with the account and refused in any other form', async () => {
    for (const value of ['no', 0, null]) {
      const res = await sync('ana', {
        accountId: 'ana',
        cursor: 0,
        cursorId: null,
        push: [batch('bad', [asks(NOW, value)])]
      });
      expect(res).toMatchObject({ status: 400, body: { error: 'INVALID_BATCH' } });
    }
    expect((await sync('ana', { accountId: 'ana', cursor: 0, format: '3' })).status).toBe(400);
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('asks', [asks(NOW, false)])] });
    expect((await read(3)).pull[0].changes).toEqual([asks(NOW, false)]);
  });

  it('shows such a release its batch as a newer format, so it waits for an update instead of passing it', async () => {
    await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      format: 3,
      push: [batch('plain', [review('c1', NOW)]), batch('asks', [review('c2', NOW), asks(NOW, false)])]
    });
    // A release reads a batch up to version 1 and a checkpoint page up to version 2, and stops at anything newer
    for (const format of [undefined, 2])
      expect((await read(format)).pull.map((b) => b.v)).toEqual([1, PROGRESS_FORMAT]);
    expect((await read(3)).pull.map((b) => b.v)).toEqual([1, 1]);
  });

  it('folds like any other setting, and a checkpoint page that holds it is newer for such a release too', async () => {
    const sent = await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      format: 3,
      push: [batch('asks', [review('c1', NOW), asks(NOW, false)])]
    });
    const later = NOW + 36 * DAY;
    const ask = {
      accountId: 'ana',
      cursor: sent.body.cursor,
      cursorId: sent.body.cursorId,
      format: FOLDS_EVERY_ANSWER,
      push: []
    };
    const { source } = (await sync('ana', ask, { now: later })).body;
    expect((await sync('ana', { ...ask, checkpoint: buildCheckpoint(source) }, { now: later })).status).toBe(200);
    expect(rows()).toHaveLength(0);
    const page = (await read(3, later)).pull[0];
    expect(page.v).toBe(2);
    expect(page.changes).toContainEqual(asks(NOW, false));
    expect((await read(2, later)).pull[0].v).toBe(PROGRESS_FORMAT);
  });

  it('still lets such a release read what a later release folded', async () => {
    const sent = await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      push: [batch('plain', [review('c1', NOW)])]
    });
    const later = NOW + 36 * DAY;
    const ask = { accountId: 'ana', cursor: sent.body.cursor, cursorId: sent.body.cursorId, format: 2, push: [] };
    // Since 0590 the store offers a release of 0550's time nothing to fold
    expect((await sync('ana', ask, { now: later })).body.source).toBeUndefined();
    const { source } = (await sync('ana', { ...ask, format: FOLDS_EVERY_ANSWER }, { now: later })).body;
    const folded = { ...ask, format: FOLDS_EVERY_ANSWER, checkpoint: buildCheckpoint(source) };
    expect((await sync('ana', folded, { now: later })).status).toBe(200);
    expect((await read(2, later)).pull[0].v).toBe(2);
  });
});

describe('every choice on Study, Pronunciation and Listen, which releases before 0551 would refuse (decision 0551)', () => {
  const choice = (key, value, at = NOW) => ({ k: 'setting', key, at, value });
  const read = async (format, now = NOW) =>
    (await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, format, push: [] }, { now })).body;
  const kept = [
    choice('accent', 'uk'),
    choice('speed', 0.75),
    choice('autoPlayExpression', true),
    choice('autoPlayMeaning', true),
    choice('swipeFeedback', false),
    choice('gestures', { left: 'knew', right: 'missed', up: 'hide', down: 'known' }),
    choice('listenThink', 10),
    choice('listenSpeed', 0.5),
    choice('listenGuidance', 'minimal'),
    choice('listenShuffle', true),
    choice('listenAutoPlay', true)
  ];

  it('keeps each with the account, the swipes always in the same order, and refuses any other form', async () => {
    const refused = [
      choice('accent', 'au'),
      choice('speed', 2),
      choice('autoPlayExpression', 'yes'),
      choice('swipeFeedback', 1),
      choice('gestures', { left: 'missed', right: 'missed', up: 'known', down: 'hide' }),
      choice('gestures', { left: 'missed', right: 'knew', up: 'known', down: 'hide', back: 'hide' }),
      choice('gestures', 'missed,knew,known,hide'),
      choice('listenThink', 3),
      choice('listenSpeed', 1.5),
      choice('listenGuidance', 'loud'),
      choice('listenShuffle', null),
      choice('listenAutoPlay', 'on'),
      choice('constructor', {})
    ];
    for (const [i, change] of refused.entries()) {
      const res = await sync('ana', {
        accountId: 'ana',
        cursor: 0,
        cursorId: null,
        push: [batch(`bad-${i}`, [change])]
      });
      expect(res, JSON.stringify(change)).toMatchObject({ status: 400, body: { error: 'INVALID_BATCH' } });
    }
    const swipes = choice('gestures', { down: 'known', up: 'hide', right: 'missed', left: 'knew' });
    await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      push: [batch('kept', [...kept.slice(0, 5), swipes, ...kept.slice(6)])]
    });
    const [stored] = (await read(4)).pull;
    expect(stored.changes).toEqual(kept);
    expect(Object.keys(stored.changes[5].value)).toEqual(['left', 'right', 'up', 'down']);
  });

  it('shows such a release a batch with one of them as a newer format, and the release of 0550 its own batches as they are', async () => {
    await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      format: 4,
      push: [
        batch('plain', [review('c1', NOW)]),
        batch('asks', [choice('confirmHide', false)]),
        batch('swipes', [review('c2', NOW), kept[5]])
      ]
    });
    expect((await read(2)).pull.map((b) => b.v)).toEqual([1, PROGRESS_FORMAT, PROGRESS_FORMAT]);
    expect((await read(3)).pull.map((b) => b.v)).toEqual([1, 1, PROGRESS_FORMAT]);
    expect((await read(4)).pull.map((b) => b.v)).toEqual([1, 1, 1]);
  });

  it('folds them like any other setting, and a checkpoint page that holds one is newer for such a release too', async () => {
    const sent = await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      format: 4,
      push: [batch('choices', [review('c1', NOW), ...kept])]
    });
    const later = NOW + 36 * DAY;
    const ask = {
      accountId: 'ana',
      cursor: sent.body.cursor,
      cursorId: sent.body.cursorId,
      format: FOLDS_EVERY_ANSWER,
      push: []
    };
    const { source } = (await sync('ana', ask, { now: later })).body;
    expect((await sync('ana', { ...ask, checkpoint: buildCheckpoint(source) }, { now: later })).status).toBe(200);
    const page = (await read(4, later)).pull[0];
    expect(page.v).toBe(2);
    for (const change of kept) expect(page.changes).toContainEqual(change);
    expect((await read(3, later)).pull[0].v).toBe(PROGRESS_FORMAT);
  });
});

it('keeps the only copy for a dormant learner and retires D1 only 30 days after verification', async () => {
  seed(4);
  await maintainStores(env, NOW);
  expect(rows()).toHaveLength(4);
  await maintainStores(env, NOW + 30 * DAY);
  expect(db.prepare('SELECT COUNT(*) AS n FROM progress_batches').get().n).toBe(4);
  await maintainStores(env, NOW + 30 * DAY + 1);
  expect(db.prepare('SELECT COUNT(*) AS n FROM progress_batches').get().n).toBe(0);
  expect((await sync('ana', { accountId: 'ana', cursor: 0 })).body.pull).toHaveLength(4);
});

it('offers no production reset and never lets a caller choose another staging learner', async () => {
  const { resetCheckAccount } = await import('../../worker/src/learner-store/store-client.ts');
  const url = new URL('https://fluent.barolab.dev/api/v1/publish/reset-check-account');
  const request = () => new Request(url, { method: 'POST', headers: { Authorization: 'Bearer ' + env.PUBLISH_TOKEN } });
  env.PUBLISH_TOKEN = 'fixture'.repeat(6);
  await expect(resetCheckAccount(request(), env, url)).rejects.toMatchObject({ status: 404 });
  url.hostname = 'staging.fluent.barolab.dev';
  await expect(resetCheckAccount(new Request(url), env, url)).rejects.toMatchObject({ status: 401 });
  await expect(resetCheckAccount(request(), env, url)).rejects.toMatchObject({ status: 404 });
  db.exec("UPDATE users SET email='site-check@example.com' WHERE id='ana'");
  for (const id of ['ana', 'bob'])
    await sync(id, { accountId: id, cursor: 0, push: [batch('same', [review('a', NOW)])] });
  expect((await resetCheckAccount(request(), env, url)).ok).toBe(true);
  expect(rows().map((r) => r.user_id)).toEqual(['bob']);
});

it('keeps private notes with their owners through interleaved saves and retries', async () => {
  // Both accounts reuse the same batch IDs. Only the account and its private data differ.

  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.boolean(), { minLength: 2, maxLength: 7 }),
      fc.string({ maxLength: 30 }),
      async (order, text) => {
        closeAccounts();
        openAccounts();
        const sessions = { ana: await cookieOf('ana'), bob: await cookieOf('bob') };
        const id = 'shared-batch-id-1';
        const payload = (owner) =>
          batch(id, [
            {
              k: 'personal',
              id: 'u-1',
              at: NOW,
              item: {
                term: 'same',
                meaning: 'same',
                createdAt: NOW,
                private: true,
                status: 'private',
                note: owner + '-' + text
              }
            }
          ]);
        for (const first of [...order, true, false]) {
          const owner = first ? 'ana' : 'bob';
          const reply = await sync(
            owner,
            { accountId: owner, cursor: 0, push: [payload(owner)] },
            { cookie: sessions[owner] }
          );
          expect(reply.status).toBe(200);
          expect(reply.body.stored[0].seq).toBe(1);
        }
        for (const owner of ['ana', 'bob']) {
          const saved = await sync(owner, { accountId: owner, cursor: 0, push: [] }, { cookie: sessions[owner] });
          expect(saved.body.pull).toHaveLength(1);
          expect(saved.body.pull.at(-1).changes).toEqual(payload(owner).changes);
        }
      }
    ),
    runs(10)
  );
});

describe('an account made to start as new on staging (decision 0402)', () => {
  const STAGING = 'staging.fluent.barolab.dev';
  const legacy = (user) => db.prepare('SELECT seq FROM progress_batches WHERE user_id=?').all(user);
  const saved = async (user) =>
    (
      await env.LEARNERS.get(user).fetch('https://learner/saved', { method: 'POST', headers: { account: user } })
    ).json();

  it('erases the account’s saved progress everywhere it is kept, and nothing of any other account', async () => {
    // What D1 kept from before the learner stores (0234), and its upload count, for both; the first save copies it
    for (const user of ['ana', 'bob']) {
      db.prepare('INSERT INTO progress_batches VALUES(?,1,?,1,?,1,?)').run(
        user,
        'old-copy-' + user.padEnd(8, '0'),
        NOW - 1000,
        JSON.stringify([review('c0', NOW - 1000)])
      );
      db.prepare('INSERT INTO rate_limits(bucket,window_start,count) VALUES(?,?,3)').run('progress:' + user, NOW);
      await sync(user, { accountId: user, cursor: 1, cursorId: 'old-copy-' + user.padEnd(8, '0'), push: [] });
    }
    const ana = { accountId: 'ana', cursor: 1, cursorId: 'old-copy-ana00000' };
    await sync('ana', { ...ana, push: [batch('ana-1', [review('c1', NOW)])] });
    expect(rows()).toHaveLength(3);
    expect(await startAsNew(env, STAGING, 'ana', NOW)).toBe('ana@example.com');
    expect(rows().map((r) => r.user_id)).toEqual(['bob']);
    expect(legacy('ana')).toEqual([]);
    expect(legacy('bob')).toHaveLength(1);
    expect(db.prepare('SELECT bucket FROM rate_limits WHERE bucket LIKE ?').all('progress:%')).toEqual([
      { bucket: 'progress:bob' }
    ]);
    const store = env.LEARNERS.sql('ana');
    for (const table of ['checkpoint', 'checkpoint_parts', 'folded_batches', 'upload_limit'])
      expect(store.prepare(`SELECT * FROM ${table}`).all(), table).toEqual([]);
    const after = await saved('ana');
    expect(after.saved).toBe(false);
    expect(after.erased).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect((await saved('bob')).erased).toBeUndefined();
  });

  it('tells a phone that holds the old progress to empty its copy, and keeps nothing it sends until it has', async () => {
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('ana-1', [review('c1', NOW)])] });
    await startAsNew(env, STAGING, 'ana', NOW);
    const { erased } = await saved('ana');
    const late = { accountId: 'ana', cursor: 1, cursorId: 'ana-1'.padEnd(16, '0'), erased: null };
    for (const body of [late, { ...late, erased: 'an-older-request-00' }]) {
      const answer = await sync('ana', { ...body, push: [batch('late', [review('c1', NOW + 1)])] });
      expect(answer).toEqual({
        status: 200,
        body: { stored: [], pull: [], cursor: 0, cursorId: null, more: false, erased }
      });
    }
    expect(rows()).toEqual([]);
    // Once the phone has emptied its copy it starts from nothing, and what it sends now is kept
    const fresh = await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      erased,
      push: [batch('new-1', [review('c1', NOW + 2)])]
    });
    expect(fresh.body.stored).toEqual([{ id: 'new-1'.padEnd(16, '0'), seq: 1 }]);
    expect(fresh.body.erased).toBeUndefined();
  });

  it('refuses a release from before 0402, which would otherwise send back everything it holds', async () => {
    await startAsNew(env, STAGING, 'ana', NOW);
    const old = await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      push: [batch('old', [review('c1', NOW)])]
    });
    expect(old).toEqual({ status: 409, body: expect.objectContaining({ error: 'PROGRESS_ERASED' }) });
    expect(rows()).toEqual([]);
    // Any other account takes that release as before
    const bob = await sync('bob', {
      accountId: 'bob',
      cursor: 0,
      cursorId: null,
      push: [batch('old', [review('c1', NOW)])]
    });
    expect(bob.body.stored).toHaveLength(1);
  });

  it('a second request is applied again by a phone that applied the first', async () => {
    await startAsNew(env, STAGING, 'ana', NOW);
    const first = (await saved('ana')).erased;
    await sync('ana', {
      accountId: 'ana',
      cursor: 0,
      cursorId: null,
      erased: first,
      push: [batch('a', [review('c', NOW)])]
    });
    await startAsNew(env, STAGING, 'ana', NOW + 1);
    const second = (await saved('ana')).erased;
    expect(second).not.toBe(first);
    const answer = await sync('ana', {
      accountId: 'ana',
      cursor: 1,
      cursorId: 'a'.padEnd(16, '0'),
      erased: first,
      push: []
    });
    expect(answer.body.erased).toBe(second);
  });

  it('names the request in the sign-in answer, so a phone empties its copy before its first card', async () => {
    const user = { id: 'ana', email: 'ana@example.com', role: 'learner' };
    const before = await (await signedIn(env, user, NOW, 'code')).json();
    expect(before.erasedProgress).toBeUndefined();
    await startAsNew(env, STAGING, 'ana', NOW);
    const after = await (await signedIn(env, user, NOW, 'code')).json();
    expect(after.erasedProgress).toBe((await saved('ana')).erased);
    expect(after.savedProgress).toBe(false);
  });

  it('production answers as if there were no such route, and erases nothing', async () => {
    await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, push: [batch('ana-1', [review('c1', NOW)])] });
    for (const host of ['fluent.barolab.dev', 'staging.fluent.barolab.dev.example.com', ''])
      await expect(startAsNew(env, host, 'ana', NOW), host).rejects.toMatchObject({ status: 404 });
    expect(rows()).toHaveLength(1);
    expect((await saved('ana')).erased).toBeUndefined();
  });

  it('refuses an account that does not exist and a request id that is not one', async () => {
    await expect(startAsNew(env, STAGING, 'nobody', NOW)).rejects.toMatchObject({ status: 404 });
    const bad = await sync('ana', { accountId: 'ana', cursor: 0, cursorId: null, erased: 'x', push: [] });
    expect(bad.status).toBe(400);
  });
});
