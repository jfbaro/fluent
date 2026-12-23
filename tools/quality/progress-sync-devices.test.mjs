import { learnerStores } from './support/learner-store.mjs';
// Progress sync end to end (decisions 0114 and 0115): phones with their own IndexedDB (fake-indexeddb) study, undo,
// hide, write personal expressions and change settings, and sync through the real Worker endpoint on the real D1
// schema (support/d1-sqlite.mjs). Requests are lost, doubled, refused and cut off on purpose. However that goes,
// every phone must end with the same progress, holding every rating that was given and not undone exactly once, each
// card with the memory of its latest rating, and a new phone that signs in must get all of it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openSession } from '../../worker/src/sign-in/auth.ts';
import { syncProgress } from '../../worker/src/progress/progress.ts';
import { startAsNew } from '../../worker/src/progress/start-as-new.ts';
import { dayKey } from '../../apps/learner/src/lib/local-day.ts';
import { LEGACY_AT, OUT_KEY, SEEDED_KEY } from '../../apps/learner/src/lib/progress/progress-log.ts';
import { readState, seal, syncRound } from '../../apps/learner/src/lib/progress/progress-merge.ts';
import { eraseCopy } from '../../apps/learner/src/lib/progress/progress-erase.ts';
import { UserDb } from '../../apps/learner/src/lib/storage/db.ts';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import {
  CARDS,
  DAY,
  Failure,
  MINUTE,
  Phone,
  World as Account,
  expectConverged,
  fsrs,
  random,
  wire
} from './support/phones.mjs';

const START = Date.UTC(2026, 11, 1, 9);

let server, shared;
let env;
let cookie;

beforeEach(async () => {
  shared = migratedDatabase(['ana']);
  env = { SESSION_PEPPER: 'fixture'.repeat(6), OTP_DELIVERY: 'dev-log', DB: d1(shared) };
  env.LEARNERS = learnerStores(env);
  server = env.LEARNERS.sql('ana');
  cookie = (await openSession(env, 'ana', Date.now(), 'code')).split(';')[0];
});

afterEach(() => {
  env.LEARNERS.close();
  shared.close();
});

/**
 * The Worker's answer to a request, as the app's api() sees it: JSON, or a Failure with the status. `now` is the
 * store's clock, when a test lets weeks pass for it too.
 */
async function post(request, now = Date.now()) {
  const res = await syncProgress(
    new Request('http://fluent.test/api/v1/progress/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(request)
    }),
    env,
    now
  ).catch((err) => {
    if (typeof err?.status === 'number') throw new Failure(err.status);
    throw err;
  });
  if (!res.ok) throw new Failure(res.status);
  return res.json();
}

/** Ana's account, with phones that sync through the Worker above. With `storeClock`, the store's time is the world's. */
class World extends Account {
  constructor({ storeClock = false } = {}) {
    super({
      account: 'ana',
      start: START,
      post: (request) => post(request, storeClock ? this.time : undefined),
      check: (actual, expected, label) => expect(actual, label).toEqual(expected)
    });
  }
}

/** A copy of every table in Ana's store, as a backup holds it */
function backUp() {
  const tables = server.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  return tables.map(({ name }) => ({ name, rows: server.prepare(`SELECT * FROM ${name}`).all() }));
}

/** Ana's store goes back to a backup: everything saved after it is lost */
function restore(backup) {
  for (const { name, rows } of backup) {
    server.exec(`DELETE FROM ${name}`);
    for (const row of rows) {
      const columns = Object.keys(row);
      server.prepare(`INSERT INTO ${name}(${columns}) VALUES (${columns.map(() => '?')})`).run(...Object.values(row));
    }
  }
}

describe('progress sync between phones', () => {
  it('two phones studying the same card offline both keep their rating, and agree on the memory', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.rate('a.1', 3);
    world.time += 10 * MINUTE;
    await b.rate('a.1', 1);
    world.time += DAY;
    await a.rate('a.1', 3);
    await expectConverged(world, [a, b]);
    expect((await a.view()).reviews).toHaveLength(3);
  });

  it('a lost answer is sent again and stored once', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    await a.rate('a.1', 3);
    await expect(a.sync('answer lost')).rejects.toThrow();
    expect(server.prepare('SELECT COUNT(*) AS n FROM progress_batches').get().n).toBe(1);
    const out = await a.db.meta(OUT_KEY);
    expect(out.batches).toHaveLength(1);
    await a.sync();
    expect(server.prepare('SELECT COUNT(*) AS n FROM progress_batches').get().n).toBe(1);
    expect(await a.db.meta(OUT_KEY)).toBeUndefined();
    await expectConverged(world, [a]);
  });

  it('an app closed between sealing and sending sends the same batch next time', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    await a.rate('a.1', 3);
    await a.sync('request lost').catch(() => undefined);
    const { out } = await seal(a.db);
    await a.rate('a.2', 3);
    await a.sync();
    const ids = server
      .prepare('SELECT id FROM progress_batches ORDER BY seq')
      .all()
      .map((r) => r.id);
    expect(ids[0]).toBe(out.batches[0].id);
    await expectConverged(world, [a]);
  });

  it('two tabs syncing at once send each change once', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const tab = new Phone(world, 'a, second tab', a.db);
    for (const card of CARDS) await a.rate(card, 3);
    await Promise.all([a.sync(), tab.sync(), a.sync()]);
    const b = await Phone.open(world, 'b');
    await expectConverged(world, [a, b]);
    const stored = server.prepare('SELECT changes FROM progress_batches').all();
    const reviews = stored.flatMap((r) => JSON.parse(r.changes)).filter((c) => c.k === 'review');
    expect(reviews).toHaveLength(CARDS.length);
  });

  it('an undo on one phone takes the rating back on every phone, also after another phone’s merge (R120)', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.rate('a.1', 3);
    await a.settle();
    await b.settle();
    world.time += MINUTE;
    await b.rate('a.1', 1);
    await b.settle();
    world.time += MINUTE;
    await a.rate('b.7', 3);
    await a.settle();
    // a's last rating is undone after a merge from b: Undo goes through the merge
    world.time += MINUTE;
    await a.rate('a.1', 4);
    world.time += 1;
    await b.rate('a.1', 3);
    await b.settle();
    await a.settle();
    expect(await a.undo()).toBe(true);
    await expectConverged(world, [a, b]);
  });

  it('a hide and a show keep the later one on every phone', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.rate('a.1', 3);
    await a.setHidden('a.1', true);
    world.time += MINUTE;
    await b.setHidden('a.1', true);
    world.time += MINUTE;
    await b.setHidden('a.1', false);
    await a.settle();
    await expectConverged(world, [a, b]);
    expect((await a.db.get('cards', 'a.1')).hidden).toBe(false);
  });

  it('a deleted personal expression stays deleted, with its ratings kept', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.savePersonal('u-1', {});
    await a.rate('u-1', 3);
    await a.settle();
    await b.settle();
    world.time += MINUTE;
    await b.deletePersonal('u-1');
    world.time += MINUTE;
    await a.savePersonal('u-1', { note: 'an edit after the deletion' });
    await a.rate('u-1', 3);
    const { views } = await expectConverged(world, [a, b]);
    expect(views.personal).toEqual([]);
    expect(views.cards.some((c) => JSON.parse(c).id === 'u-1')).toBe(false);
    expect(views.reviews.filter((r) => r.startsWith('u-1@'))).toHaveLength(2);
  });

  it('a personal expression deleted on another phone while its card is on screen gets no card back (R272)', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.savePersonal('u-1', {});
    await a.rate('u-1', 3);
    await a.settle();
    await b.settle();
    world.time += MINUTE;
    await b.deletePersonal('u-1');
    await b.settle();
    // a shows the card. While the learner thinks, a merges the deletion; then the learner rates and takes it back.
    const shown = await a.db.get('cards', 'u-1');
    await a.settle();
    world.time += MINUTE;
    expect(await a.rate('u-1', 4, shown)).toBe(true);
    expect(await a.db.get('cards', 'u-1')).toBeUndefined();
    const { views } = await expectConverged(world, [a, b]);
    expect(views.reviews.filter((r) => r.startsWith('u-1@'))).toHaveLength(2);
    // Undo and Hide on the card still on screen leave no card either
    world.time += MINUTE;
    expect(await a.undo()).toBe(true);
    await a.setHidden('u-1', true);
    expect(await a.db.get('cards', 'u-1')).toBeUndefined();
    await expectConverged(world, [a, b]);
  });

  it('a server that lost batches gets everything again, and nothing is doubled on a phone', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.rate('a.1', 3);
    await a.savePersonal('u-9', { note: 'mine' });
    await a.setSetting('newPerDay', 25);
    await a.settle();
    world.time += MINUTE;
    await b.rate('a.2', 1);
    await b.setHidden('b.7', true);
    await b.settle();
    await a.settle();
    // The database is restored to a copy from before any batch
    server.exec('DELETE FROM progress_batches');
    world.time += MINUTE;
    await a.rate('c:3', 3);
    await expectConverged(world, [a, b]);
    const state = await readState(a.db);
    expect(state.fullUntil).toBe(0);
  });

  it('a server restored to an older copy, then given new batches, is noticed by the batch under the cursor', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    for (const card of CARDS.slice(0, 3)) {
      await a.rate(card, 3);
      await a.settle();
      world.time += MINUTE;
    }
    await b.settle();
    // Restored to the copy with only the first batch; then b sends a new one, which takes number 2 again
    server.exec('DELETE FROM progress_batches WHERE seq > 1');
    world.time += MINUTE;
    await b.rate('d-4', 3);
    await b.settle();
    await expectConverged(world, [a, b]);
  });

  it('a choice made on a phone whose clock runs behind wins on every phone, as it does on that phone (R391)', async () => {
    const world = new World();
    const b = await Phone.open(world, 'b');
    const c = await Phone.open(world, 'c', -5 * MINUTE);
    await b.setSetting('newPerDay', 5);
    await b.setHidden('a.1', true);
    await b.savePersonal('u-1', { note: 'first' });
    await b.snapshot(1);
    await b.settle();
    await c.settle();
    // A minute later the learner changes all four on c, whose clock still shows four minutes before b's choices
    world.time += MINUTE;
    await c.setSetting('newPerDay', 20);
    await c.setHidden('a.1', false);
    await c.savePersonal('u-1', { note: 'second' });
    await c.snapshot(2);
    await c.settle();
    await b.settle();
    for (const phone of [b, c]) {
      const view = await phone.view();
      expect(view.settings[0], phone.name).toBe('20');
      expect(view.cards, phone.name).toEqual([]);
      expect(
        view.personal.map((p) => JSON.parse(p).note),
        phone.name
      ).toEqual(['second']);
      expect(
        view.snapshots.map((s) => s.split(':')[1]),
        phone.name
      ).toEqual(['2']);
    }
    await expectConverged(world, [b, c]);
  });

  it('a store restored to a backup from before a checkpoint still gets what a phone sent while reading it (R390)', async () => {
    // The store's clock follows the world here, so weeks pass and it offers a checkpoint (decision 0233)
    const world = new Account({
      account: 'ana',
      start: Date.now(),
      post: async (request) => {
        const res = await syncProgress(
          new Request('http://fluent.test/api/v1/progress/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify(request)
          }),
          env,
          world.time
        );
        if (!res.ok) throw new Failure(res.status);
        return res.json();
      },
      check: (actual, expected, label) => expect(actual, label).toEqual(expected)
    });
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await b.rate('a.1', 3);
    await b.settle();
    const backup = backUp();
    // Five weeks on, a reads b's batch and folds it into a checkpoint
    world.time += 36 * DAY;
    await a.settle();
    await a.sync();
    expect(server.prepare('SELECT seq FROM checkpoint').get()?.seq).toBe(1);
    // A new phone sends its rating while it reads the checkpoint: its cursor is the checkpoint's last batch
    const c = await Phone.open(world, 'c');
    await c.rate('b.7', 1);
    await c.sync();
    // The store goes back to its backup: that batch is there again under the same number, c's batch is gone
    restore(backup);
    await expectConverged(world, [a, b, c]);
  });

  it('a phone away since before a restore sends its lost batches again, also once the account folded a checkpoint past its cursor (R392)', async () => {
    cookie = (await openSession(env, 'ana', START, 'code')).split(';')[0];
    const world = new World({ storeClock: true });
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    const backup = backUp();
    world.time += MINUTE;
    await b.rate('a.1', 3);
    await b.settle();
    // The store goes back to the backup: b's batch, number 1, is lost, and b is away for weeks
    restore(backup);
    for (const card of ['a.2', 'b.7']) {
      world.time += MINUTE;
      await a.rate(card, 3);
      await a.settle();
    }
    // a's two batches took numbers 1 and 2. Weeks later a folds them into a checkpoint (decision 0233), past b's cursor
    world.time += 36 * DAY;
    await a.rate('c:3', 3);
    await a.settle();
    expect(server.prepare('SELECT seq FROM checkpoint').all()).toEqual([{ seq: 2 }]);
    await expectConverged(world, [a, b], { folded: true, restored: [b] });
  });

  it('a phone up to date before a restore still hears of an Undo, when a batch sent again takes the number it had (R570)', async () => {
    const world = new World({ storeClock: true });
    const [a, b, c] = await Promise.all(['a', 'b', 'c'].map((name) => Phone.open(world, name)));
    const backup = backUp();
    await a.rate('a.1', 1);
    await a.settle();
    world.time += MINUTE;
    await b.rate('a.1', 1);
    // b's rating is saved as number 2, but b never hears so, and c reads up to it
    await expect(b.sync('answer lost')).rejects.toThrow(Failure);
    await c.settle();
    restore(backup);
    // a takes its rating back, which is the new number 1. Then b sends the same batch again: number 2, as c knows it
    world.time += MINUTE;
    await a.undo();
    await a.settle();
    await b.settle();
    await expectConverged(world, [a, b, c]);
  });

  it('a batch in a newer format waits for an update, and nothing after it is merged', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.rate('a.1', 3);
    await a.settle();
    server
      .prepare(
        `INSERT INTO progress_batches (seq, id, v, received_at, changes_count, changes)
         VALUES (2, 'a-newer-format-batch', 2, 0, 1, '[{"k":"streak","days":3}]')`
      )
      .run();
    world.time += MINUTE;
    await a.rate('a.2', 3);
    await a.settle();
    const round = await b.sync();
    expect(round.needsUpdate).toBe(true);
    expect((await readState(b.db)).cursor).toBe(1);
    expect((await b.view()).reviews).toEqual([`a.1@${START}:3`]);
  });

  it('the answer to Hide card’s question reaches every phone, and the latest answer wins (0550)', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.setSetting('confirmHide', false);
    await a.settle();
    await b.settle();
    expect((await b.db.meta('settings')).confirmHide).toBe(false);
    world.time += MINUTE;
    await b.setSetting('confirmHide', true);
    await b.settle();
    await a.settle();
    expect((await a.db.meta('settings')).confirmHide).toBe(true);
    await expectConverged(world, [a, b]);
  });

  it('a release from before 0550 waits for an update at the answer to Hide card’s question, then takes it', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.rate('a.1', 3);
    await a.setSetting('confirmHide', false);
    await a.settle();
    // A release from before decision 0550 reads format 2: it would refuse the answer and pass it for good
    const post = world.post;
    world.post = (request, phone) => post(phone === b ? { ...request, format: 2 } : request, phone);
    expect((await b.sync()).needsUpdate).toBe(true);
    expect(await readState(b.db)).toMatchObject({ cursor: 0, skipped: 0 });
    expect((await b.view()).reviews).toEqual([]);
    // Once updated, it reads the batch it waited at
    world.post = post;
    await b.settle();
    expect((await b.db.meta('settings')).confirmHide).toBe(false);
    await expectConverged(world, [a, b]);
  });

  it('every choice on Study, Pronunciation and Listen reaches every phone, and the latest choice wins (0551)', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    const swapped = { left: 'knew', right: 'missed', up: 'hide', down: 'known' };
    await a.setSetting('gestures', swapped);
    await a.setSetting('speed', 0.75);
    await a.setSetting('listenThink', 10);
    await a.settle();
    await b.settle();
    expect(await b.db.meta('settings')).toMatchObject({ gestures: swapped, speed: 0.75, listenThink: 10 });
    world.time += MINUTE;
    await b.setSetting('gestures', { left: 'missed', right: 'knew', up: 'known', down: 'hide' });
    await b.settle();
    await a.settle();
    expect((await a.db.meta('settings')).gestures).toEqual({
      left: 'missed',
      right: 'knew',
      up: 'known',
      down: 'hide'
    });
    await expectConverged(world, [a, b]);
  });

  it('a release from before 0551 waits for an update at another phone’s swipe layout, then takes it', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.rate('a.1', 3);
    await a.setSetting('gestures', { left: 'knew', right: 'missed', up: 'known', down: 'hide' });
    await a.settle();
    // The release of decision 0550 reads format 3: it would refuse the layout and pass it for good
    const post = world.post;
    world.post = (request, phone) => post(phone === b ? { ...request, format: 3 } : request, phone);
    expect((await b.sync()).needsUpdate).toBe(true);
    expect(await readState(b.db)).toMatchObject({ cursor: 0, skipped: 0 });
    world.post = post;
    await b.settle();
    expect((await b.db.meta('settings')).gestures).toEqual({
      left: 'knew',
      right: 'missed',
      up: 'known',
      down: 'hide'
    });
    await expectConverged(world, [a, b]);
  });

  it('a choice saved in a form Settings no longer offers stays on the phone and holds nothing back (0551)', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    await a.rate('a.1', 3);
    // Saved before sync by an older release or a backup, with no time: a speed Settings offers, an accent it does not
    const tx = a.db.tx(['meta'], 'readwrite');
    tx.objectStore('meta').put({ speed: 0.5, accent: 'au' }, 'settings');
    await new Promise((resolve) => (tx.oncomplete = resolve));
    await a.settle();
    const sent = server
      .prepare('SELECT changes FROM progress_batches')
      .all()
      .flatMap((r) => JSON.parse(r.changes));
    expect(sent.filter((c) => c.k === 'setting')).toEqual([{ k: 'setting', key: 'speed', at: LEGACY_AT, value: 0.5 }]);
    expect(sent.filter((c) => c.k === 'review')).toHaveLength(1);
    expect(await readState(a.db)).toMatchObject({ skipped: 0 });
  });

  it('a rating saved by a release from before sync goes out with the memory after it', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    await a.rate('a.1', 3);
    await a.settle();
    // A release from before sync saves a rating: no memory after it
    world.time += DAY;
    const before = await a.db.get('cards', 'a.1');
    const at = a.now();
    const memory = await fsrs(before.memory, 'a.1', 3, at);
    const tx = a.db.tx(['cards', 'reviews'], 'readwrite');
    tx.objectStore('cards').put({ id: 'a.1', memory, hidden: false, updatedAt: at });
    tx.objectStore('reviews').add({
      cardId: 'a.1',
      grade: 3,
      at,
      day: dayKey(at),
      before: before.memory,
      early: false,
      durationMs: 900
    });
    await new Promise((resolve) => (tx.oncomplete = resolve));
    world.given.set(`a.1@${at}`, { card: 'a.1', at, grade: 3, after: wire(memory) });
    await a.settle();
    expect(await a.db.meta(SEEDED_KEY)).toBe(1);
    await expectConverged(world, [a]);
  });

  it('a history from before sync goes out whole: each rating with the memory the next one started from', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    // Three ratings of one card and one of a personal expression deleted since, saved by a release before sync
    let memory = null;
    const tx = a.db.tx(['cards', 'reviews'], 'readwrite');
    for (const [i, grade] of [3, 1, 4].entries()) {
      const at = START + i * DAY;
      const after = await fsrs(memory, 'a.1', grade, at);
      tx.objectStore('reviews').add({
        cardId: 'a.1',
        grade,
        at,
        day: dayKey(at),
        before: memory,
        early: false,
        durationMs: 900
      });
      world.given.set(`a.1@${at}`, { card: 'a.1', at, grade, after: wire(after) });
      memory = after;
    }
    tx.objectStore('cards').put({ id: 'a.1', memory, hidden: false, updatedAt: START + 2 * DAY });
    tx.objectStore('reviews').add({
      cardId: 'u-gone',
      grade: 3,
      at: START,
      day: dayKey(START),
      before: null,
      early: false,
      durationMs: 900
    });
    await new Promise((resolve) => (tx.oncomplete = resolve));
    world.time = START + 3 * DAY;
    const b = await Phone.open(world, 'b');
    await a.settle();
    // The rating of the deleted expression has no known result: it stays on the phone that has it
    expect((await a.db.all('reviews')).find((r) => r.cardId === 'u-gone').after).toBeNull();
    await b.settle();
    expect((await b.view()).reviews).toEqual(world.expectedReviews());
    expect(wire((await b.db.get('cards', 'a.1')).memory)).toBe(wire(memory));
  });

  // Cards rated 45 times each, and cards rated once (the smallest ratings: a round's read ends before its batches fill)
  it.each([
    [60, 45],
    [1200, 1]
  ])(
    'a long history from before sync (%i cards, %i ratings each) goes out in several rounds, each rating once, and a new phone gets all of it',
    async (cards, each) => {
      const world = new World();
      const a = await Phone.open(world, 'a');
      const records = [];
      const latest = new Map();
      for (let c = 0; c < cards; c++) {
        let memory = null;
        for (let j = 0; j < each; j++) {
          const at = START + (j * cards + c) * MINUTE;
          const grade = j % 5 === 4 ? 1 : 3;
          const after = await fsrs(memory, `long.${c}`, grade, at);
          records.push({
            cardId: `long.${c}`,
            grade,
            at,
            day: dayKey(at),
            before: memory,
            early: false,
            durationMs: 1500
          });
          world.given.set(`long.${c}@${at}`, { card: `long.${c}`, at, grade, after: wire(after) });
          memory = after;
        }
        latest.set(`long.${c}`, memory);
      }
      const tx = a.db.tx(['cards', 'reviews'], 'readwrite');
      for (const r of records) tx.objectStore('reviews').add(r);
      for (const [id, memory] of latest) tx.objectStore('cards').put({ id, memory, hidden: false, updatedAt: START });
      await new Promise((resolve) => (tx.oncomplete = resolve));
      world.time = START + cards * each * MINUTE + DAY;

      let rounds = 0;
      while ((await a.sync()).again) rounds++;
      expect(rounds, 'more than one round').toBeGreaterThan(0);
      expect(server.prepare('SELECT SUM(changes_count) AS n FROM progress_batches').get().n).toBe(cards * each);

      const b = await Phone.open(world, 'b');
      await b.settle();
      expect((await b.view()).reviews).toEqual(world.expectedReviews());
      for (const [id, memory] of latest) expect(wire((await b.db.get('cards', id)).memory), id).toBe(wire(memory));
    }
  );

  it('a refused request keeps everything for later', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    await a.rate('a.1', 3);
    await a.setSetting('retention', 0.85);
    const saved = cookie;
    cookie = 'fluent_session=expired';
    await expect(a.sync()).rejects.toMatchObject({ status: 401 });
    cookie = saved;
    await expect(a.sync('refused')).rejects.toMatchObject({ status: 503 });
    await expectConverged(world, [a]);
  });

  it('the latest rating of a card decides its memory, also one given from a card read before a merge (R119)', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    // b's clock runs five minutes ahead
    const b = await Phone.open(world, 'b', 5 * MINUTE);
    await a.rate('a.1', 3);
    await a.settle();
    await b.settle();
    world.time += DAY;
    const stale = await a.db.get('cards', 'a.1');
    await b.rate('a.1', 1);
    await b.settle();
    // a merges b's rating, which is ahead of a's clock, while a's learner still holds the card as it was
    await a.settle();
    world.time += MINUTE;
    await a.rate('a.1', 4, stale);
    const mine = a.last;
    const merged = [...world.given.values()].find((r) => r.card === 'a.1' && r.grade === 1);
    expect(mine.at).toBeGreaterThan(merged.at);
    expect(wire((await a.db.get('cards', 'a.1')).memory)).toBe(world.given.get(`a.1@${mine.at}`).after);
    await expectConverged(world, [a, b]);
    // An undo takes the card back to the latest rating left, which is b's, on every phone
    expect(await a.undo()).toBe(true);
    expect(wire((await a.db.get('cards', 'a.1')).memory)).toBe(merged.after);
    await expectConverged(world, [a, b]);
  });

  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`three phones, random study and faults, end the same (seed ${seed})`, async () => {
      const r = random(seed * 7919);
      const world = new World();
      const phones = [
        await Phone.open(world, 'a'),
        await Phone.open(world, 'b', 3 * MINUTE + 17),
        await Phone.open(world, 'c', -2 * MINUTE - 5)
      ];
      const faults = ['none', 'none', 'none', 'request lost', 'answer lost', 'sent twice', 'refused'];
      const personalIds = ['u-a', 'u-b', 'u-c'];
      for (let step = 0; step < 140; step++) {
        world.time += 1 + r.int(r.next() < 0.2 ? 2 * DAY : 20 * MINUTE);
        const phone = r.pick(phones);
        const roll = r.next();
        try {
          if (roll < 0.4) await phone.rate(r.pick([...CARDS, ...personalIds]), r.pick([1, 3, 3, 4]));
          else if (roll < 0.47) await phone.undo();
          else if (roll < 0.55) await phone.setHidden(r.pick(CARDS), r.next() < 0.6);
          else if (roll < 0.63) await phone.savePersonal(r.pick(personalIds), { note: `note ${step}` });
          else if (roll < 0.66) await phone.deletePersonal(r.pick(personalIds));
          else if (roll < 0.7) await phone.setSetting('newPerDay', r.pick([5, 10, 15, 20]));
          else if (roll < 0.73)
            await phone.setSetting('topics', r.pick([['general'], ['general', 'legal'], ['operations']]));
          else if (roll < 0.76) await phone.snapshot(r.int(100) / 10);
          else if (roll < 0.8) await seal(phone.db);
          else await phone.sync(r.pick(faults));
        } catch (err) {
          if (!(err instanceof Failure)) throw err;
        }
      }
      await expectConverged(world, phones);
    });
  }
});

it('a phone builds only from a completed save and resumes an interrupted format 2 checkpoint', async () => {
  const phone = await Phone.open(new World(), 'restore');
  const hide = { k: 'hide', card: 'a.1', hidden: true, at: START };
  const page = { upTo: 8, after: 'hide:a.1' };
  const sent = [];
  const send = async (request) => {
    sent.push(request);
    if (request.checkpoint) throw new Failure(503);
    return {
      folded: true,
      pull: [{ v: 2, id: 'last', seq: 8, changes: [hide] }],
      stored: [],
      cursor: request.page ? 8 : 0,
      cursorId: request.page ? 'last' : null,
      more: !request.page,
      page: request.page ? undefined : page,
      source: { base: 0, upTo: 8, since: START, id: 'last', changes: [hide] }
    };
  };
  const run = () => syncRound(phone.db, 'ana', send, phone.hooks);
  expect((await run()).again).toBe(true);
  expect(await readState(phone.db)).toMatchObject({ cursor: 0, page });
  expect(sent).toHaveLength(1);
  await expect(run()).resolves.toEqual({ again: false, needsUpdate: false });
  expect(sent[1].page).toEqual(page);
  expect(sent[2].checkpoint).toMatchObject({ upTo: 8, keep: [0] });
  expect(await readState(phone.db)).toMatchObject({ cursor: 8, cursorId: 'last', page: undefined });
  expect((await phone.db.get('cards', 'a.1')).hidden).toBe(true);
});

describe('an account made to start as new on staging (decision 0402)', () => {
  const STAGING = 'staging.fluent.barolab.dev';
  // A phone asks where it runs before it empties anything
  beforeEach(() => vi.stubGlobal('location', { hostname: STAGING }));
  afterEach(() => vi.unstubAllGlobals());

  /** Ana starts as new now, and the world forgets all she did */
  async function startOver(world) {
    await startAsNew(env, STAGING, 'ana', world.time);
    world.forgetProgress();
    return server.prepare('SELECT id FROM erasure').get().id;
  }

  /** Everything a phone has of Ana's study, in a form a test can compare */
  async function studied(phone) {
    const { reviews, cards, personal, snapshots } = await phone.view();
    return [...reviews, ...cards, ...personal, ...snapshots];
  }

  it('every phone empties its copy once, also what it studied offline before it heard, and nothing comes back', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    await a.rate('a.1', 3);
    await a.setHidden('b.7', true);
    await a.savePersonal('u-1', {});
    await a.snapshot(120);
    await a.setSetting('retention', 0.85);
    await a.settle();
    await b.settle();
    // b studies offline while an administrator makes the account start as new
    world.time += MINUTE;
    await b.rate('a.2', 4);
    await b.savePersonal('u-2', {});
    await startOver(world);
    await a.settle();
    await b.settle();
    expect([a.erasures, b.erasures]).toEqual([1, 1]);
    expect(await studied(b)).toEqual([]);
    // Study starts again from nothing on both phones, and only what came after is saved
    world.time += MINUTE;
    await b.rate('c:3', 3);
    await b.settle();
    await a.settle();
    await expectConverged(world, [a, b]);
    expect([a.erasures, b.erasures]).toEqual([1, 1]);
    const stored = server.prepare('SELECT changes FROM progress_batches').all();
    const kinds = stored.flatMap((r) => JSON.parse(r.changes)).map((c) => (c.k === 'review' ? c.card : c.k));
    // Nothing from before is there, not even a study setting
    expect([...new Set(kinds)]).toEqual(['c:3']);
  });

  it('a phone told at sign-in empties its copy before its first card, and its next round goes on normally', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    await a.rate('a.1', 3);
    await a.settle();
    world.time += MINUTE;
    await a.rate('a.2', 3);
    const erased = await startOver(world);
    // Signing in again opens the database anew, and the answer names the request (MeResponse.erasedProgress): the
    // app empties the copy before it opens study
    const signedIn = new Phone(world, 'a, signed in again', await UserDb.open(a.file));
    expect(await eraseCopy(signedIn.db, 'ana', erased)).toBe(true);
    expect(await eraseCopy(signedIn.db, 'ana', erased)).toBe(false);
    expect(await studied(signedIn)).toEqual([]);
    await signedIn.settle();
    expect(signedIn.erasures).toBeUndefined();
    world.time += MINUTE;
    await signedIn.rate('b.7', 2);
    await expectConverged(world, [signedIn]);
  });

  it('a second tab notices that the first one emptied the copy and starts as new too', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const tab = new Phone(world, 'a, second tab', await UserDb.open(a.file));
    await a.rate('a.1', 3);
    await a.settle();
    await tab.settle();
    await startOver(world);
    await a.settle();
    expect(a.erasures).toBe(1);
    expect(await tab.sync()).toEqual({ again: false, needsUpdate: false });
    expect(tab.erasures).toBe(1);
    await tab.settle();
    expect(tab.erasures).toBe(1);
    await expectConverged(world, [a]);
  });

  it('a release from before 0402 keeps its study and sends nothing until it is updated', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    await a.rate('a.1', 3);
    await a.settle();
    world.time += MINUTE;
    await a.rate('a.2', 3);
    await startOver(world);
    // A release from before decision 0402 never sends `erased`
    const post = world.post;
    world.post = ({ erased: _left, ...request }, phone) => post(request, phone);
    await expect(a.sync()).rejects.toMatchObject({ status: 409 });
    expect((await a.view()).reviews).toHaveLength(2);
    expect(server.prepare('SELECT COUNT(*) AS n FROM progress_batches').get().n).toBe(0);
    // Once updated, it empties its copy like any phone
    world.post = post;
    await a.settle();
    expect(a.erasures).toBe(1);
    await expectConverged(world, [a]);
  });
});
