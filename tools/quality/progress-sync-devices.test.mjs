import { learnerStores } from './support/learner-store.mjs';
// Progress sync end to end (decisions 0114 and 0115): phones with their own IndexedDB (fake-indexeddb) study, undo,
// hide, write personal expressions and change settings, and sync through the real Worker endpoint on the real D1
// schema (support/d1-sqlite.mjs). Requests are lost, doubled, refused and cut off on purpose. However that goes,
// every phone must end with the same progress, holding every rating that was given and not undone exactly once, each
// card with the memory of its latest rating, and a new phone that signs in must get all of it.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSession } from '../../worker/src/auth.ts';
import { syncProgress } from '../../worker/src/progress.ts';
import { SYNCED_SETTINGS } from '../../packages/shared/src/synced-settings.ts';
import { UserDb } from '../../apps/learner/src/lib/db.ts';
import { dayKey, review } from '../../apps/learner/src/lib/scheduler.ts';
import {
  OUT_KEY,
  SEEDED_KEY,
  later,
  queue,
  settingChange,
  toWire,
  winningSettings
} from '../../apps/learner/src/lib/progress-log.ts';
import { readState, seal, syncRound } from '../../apps/learner/src/lib/progress-merge.ts';
import {
  removePersonal,
  savePersonal,
  saveRating,
  saveSnapshot,
  saveUndoRating,
  saveVisibility
} from '../../apps/learner/src/lib/study-writes.ts';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';

const START = Date.UTC(2026, 11, 1, 9);
const MINUTE = 60_000;
const DAY = 86_400_000;
const RETENTION = 0.9;
const MAX_INTERVAL = 36_500;

/** FSRS as Study runs it, with fixed settings */
const fsrs = (before, card, grade, at) => review(before, card, grade, at, RETENTION, MAX_INTERVAL);
/** A memory as every phone writes it, whatever order its fields have */
const wire = (memory) => JSON.stringify(memory ? toWire(memory) : null);

let server, shared;
let env;
let cookie;
let databases = 0;

class Failure extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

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

/** The Worker's answer to a request, as the app's api() sees it: JSON, or a Failure with the status */
async function post(request) {
  const res = await syncProgress(
    new Request('http://fluent.test/api/v1/progress/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(request)
    }),
    env
  ).catch((err) => {
    if (typeof err?.status === 'number') throw new Failure(err.status);
    throw err;
  });
  if (!res.ok) throw new Failure(res.status);
  return res.json();
}

/** A simple random source with a seed, so a failing run can be repeated */
function random(seed) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x100000000;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    pick: (list) => list[Math.floor(next() * list.length)]
  };
}

/** What the phones did, to know what every phone must end with */
class World {
  time = START;
  /** card@at -> { card, at, grade, after }, for every rating given */
  given = new Map();
  undone = new Set();
  hides = new Map();
  personal = new Map();
  settings = new Map();
  snapshots = new Map();

  expectedReviews() {
    return [...this.given]
      .filter(([key]) => !this.undone.has(key))
      .map(([key, r]) => `${key}:${r.grade}`)
      .sort();
  }

  /** Each card's memory: the one saved with its latest rating not undone (decision 0115) */
  expectedMemories() {
    const latest = new Map();
    for (const [key, r] of this.given) {
      if (this.undone.has(key)) continue;
      const seen = latest.get(r.card);
      if (!seen || r.at > seen.at) latest.set(r.card, r);
    }
    return new Map([...latest].map(([card, r]) => [card, r.after]));
  }
}

class Phone {
  constructor(world, name, db, skew = 0) {
    this.world = world;
    this.name = name;
    this.db = db;
    this.skew = skew;
    this.last = null;
    this.hooks = {
      settings: async (changes) => {
        const stored = (await db.meta('settings')) ?? {};
        const wins = winningSettings(stored, changes);
        if (!wins.length) return;
        const next = { ...stored, syncAt: { ...stored.syncAt } };
        for (const change of wins) {
          next[change.key] = change.value;
          next.syncAt[change.key] = change.at;
        }
        await db.setMeta('settings', next);
      },
      personal: () => undefined,
      cards: () => undefined,
      relevel: () => {
        this.relevels = (this.relevels ?? 0) + 1;
      }
    };
  }

  static async open(world, name, skew = 0) {
    return new Phone(world, name, await UserDb.open(`devices-${++databases}`), skew);
  }

  now() {
    return this.world.time + this.skew;
  }

  /**
   * A rating, as Study gives it: from the card as this phone last read it (`stale` reads it before the merge that
   * may land in between), saved after the card's latest rating
   */
  async rate(card, grade, stale) {
    // A personal expression can be studied only on a phone that has it, or had it when its card was read
    if (!stale && card.startsWith('u-') && !(await this.db.get('personal', card))) return false;
    const before = stale ?? (await this.db.get('cards', card));
    if (before?.hidden) return false;
    const now = this.now();
    const at = Math.max(now, (before?.memory?.lastReviewAt?.getTime() ?? 0) + 1);
    // Two phones rating one card in the same millisecond would give one rating: the world has none of those
    if (this.world.given.has(`${card}@${at}`)) return false;
    const memory = await fsrs(before?.memory ?? null, card, grade, at);
    const record = {
      cardId: card,
      grade,
      at,
      day: dayKey(now),
      before: before?.memory ?? null,
      early: false,
      durationMs: 1200,
      after: memory
    };
    const saved = await saveRating(this.db, record, null);
    expect(this.world.given.has(`${card}@${saved.at}`), 'a rating’s card and time are its own').toBe(false);
    this.world.given.set(`${card}@${saved.at}`, { card, at: saved.at, grade, after: wire(memory) });
    this.last = { kind: 'rate', card, at: saved.at, before };
    return true;
  }

  /** Undo of the phone's last rating, as Study does it */
  async undo() {
    const last = this.last;
    if (last?.kind !== 'rate') return false;
    this.last = null;
    await saveUndoRating(this.db, { cardId: last.card, at: last.at }, last.before?.memory ?? null, null);
    this.world.undone.add(`${last.card}@${last.at}`);
    return true;
  }

  async setHidden(card, hidden) {
    const at = this.now();
    await saveVisibility(this.db, card, hidden, at);
    const seen = this.world.hides.get(card);
    const mine = { at, hidden };
    if (!seen || at > seen.at || (at === seen.at && hidden && !seen.hidden)) this.world.hides.set(card, mine);
  }

  async savePersonal(id, fields) {
    // An expression deleted on this phone is gone from it: there is nothing left to edit
    if ((await this.db.meta(`sync:d:${id}`)) !== undefined) return;
    const local = await this.db.get('personal', id);
    const at = this.now();
    const record = {
      id,
      term: 'move the needle',
      meaning: 'make a real difference',
      note: '',
      private: true,
      status: 'private',
      createdAt: local?.createdAt ?? at,
      ...local,
      ...fields,
      updatedAt: at
    };
    delete record.loggedAt;
    await savePersonal(this.db, record);
    this.expectPersonal(id, {
      k: 'personal',
      id,
      at,
      item: {
        term: record.term,
        meaning: record.meaning,
        note: record.note,
        private: record.private,
        status: record.status,
        createdAt: record.createdAt
      }
    });
  }

  async deletePersonal(id) {
    const at = this.now();
    await removePersonal(this.db, id, at);
    this.expectPersonal(id, { k: 'personal', id, at, item: null });
  }

  expectPersonal(id, change) {
    const seen = this.world.personal.get(id);
    if (!seen) this.world.personal.set(id, change);
    else if (!seen.item !== !change.item) this.world.personal.set(id, seen.item ? change : seen);
    else this.world.personal.set(id, later(seen, change));
  }

  /** A study setting chosen here, saved with its time and queued in one transaction, as Settings does */
  async setSetting(key, value) {
    const at = this.now();
    const stored = (await this.db.meta('settings')) ?? {};
    const tx = this.db.tx(['meta'], 'readwrite');
    tx.objectStore('meta').put({ ...stored, [key]: value, syncAt: { ...stored.syncAt, [key]: at } }, 'settings');
    const change = settingChange(key, value, at);
    queue(tx, change);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    const seen = this.world.settings.get(key);
    this.world.settings.set(key, seen ? later(seen, change) : change);
  }

  async snapshot(estimate) {
    const at = this.now();
    const day = dayKey(at);
    await saveSnapshot(this.db, { day, estimate, studied: 3, at });
    const change = { k: 'snapshot', day, at, estimate, studied: 3 };
    const seen = this.world.snapshots.get(day);
    this.world.snapshots.set(day, seen ? later(seen, change) : change);
  }

  /** One round, with the fault asked for: the request lost on the way, its answer lost, sent twice, or refused */
  async sync(fault = 'none') {
    const send = async (request) => {
      if (fault === 'request lost') throw new Failure(0);
      if (fault === 'refused') throw new Failure(503);
      const answer = await post(request);
      if (fault === 'answer lost') throw new Failure(0);
      if (fault === 'sent twice') return post(request);
      return answer;
    };
    return syncRound(this.db, 'ana', send, this.hooks, () => this.now());
  }

  /** Rounds until nothing is left to send or to receive */
  async settle() {
    for (let i = 0; i < 50; i++) if (!(await this.sync()).again) return;
    throw new Error(`${this.name} never settled`);
  }

  async view() {
    const [reviews, cards, personal, snapshots, settings] = await Promise.all([
      this.db.all('reviews'),
      this.db.all('cards'),
      this.db.all('personal'),
      this.db.all('snapshots'),
      this.db.meta('settings')
    ]);
    return {
      reviews: reviews.map((r) => `${r.cardId}@${r.at}:${r.grade}`).sort(),
      cards: cards
        .filter((c) => c.memory || c.hidden)
        .map((c) => JSON.stringify({ id: c.id, hidden: c.hidden, memory: wire(c.memory) }))
        .sort(),
      befores: reviews.map((r) => `${r.cardId}@${r.at}:${wire(r.before)}:${wire(r.after)}`).sort(),
      personal: personal
        .map(({ id, term, meaning, note, status, createdAt, updatedAt, ...rest }) =>
          JSON.stringify({ id, term, meaning, note, private: rest.private, status, createdAt, updatedAt })
        )
        .sort(),
      snapshots: snapshots.map((s) => `${s.day}:${s.estimate}:${s.studied}`).sort(),
      settings: SYNCED_SETTINGS.map((key) => JSON.stringify(settings?.[key] ?? null))
    };
  }
}

/** Every phone holds the same as the others and as the world says, and so does a new phone signing in now */
async function expectConverged(world, phones) {
  for (let pass = 0; pass < 3; pass++) for (const phone of phones) await phone.settle();
  const newPhone = await Phone.open(world, 'new phone');
  await newPhone.settle();
  const views = await Promise.all([...phones, newPhone].map((p) => p.view()));
  const [first] = views;
  for (const [i, view] of views.entries()) {
    const name = [...phones, newPhone][i].name;
    expect(view.reviews, `${name}: ratings`).toEqual(first.reviews);
    expect(view.cards, `${name}: cards`).toEqual(first.cards);
    expect(view.befores, `${name}: memory before and after each rating`).toEqual(first.befores);
    expect(view.personal, `${name}: personal expressions`).toEqual(first.personal);
    expect(view.snapshots, `${name}: snapshots`).toEqual(first.snapshots);
    expect(view.settings, `${name}: settings`).toEqual(first.settings);
  }
  expect(first.reviews, 'every rating given and not undone, once').toEqual(world.expectedReviews());
  const cards = new Map(first.cards.map((json) => JSON.parse(json)).map((c) => [c.id, c]));
  const deleted = (id) => world.personal.get(id)?.item === null;
  for (const [card, after] of world.expectedMemories())
    if (!deleted(card)) expect(cards.get(card)?.memory, `${card}: the memory of its latest rating`).toBe(after);
  for (const [card, h] of world.hides)
    if (h.hidden && !deleted(card)) expect(cards.get(card)?.hidden, `${card}: hidden`).toBe(true);
  for (const id of cards.keys()) expect(deleted(id), `${id}: a deleted expression has no card`).toBe(false);
  const kept = [...world.personal.values()]
    .filter((c) => c.item)
    .map((c) => c.id)
    .sort();
  expect(first.personal.map((p) => JSON.parse(p).id).sort()).toEqual(kept);
  for (const json of first.personal) {
    const p = JSON.parse(json);
    expect(p.updatedAt).toBe(world.personal.get(p.id).at);
  }
  for (const [key, change] of world.settings)
    expect(first.settings[SYNCED_SETTINGS.indexOf(key)]).toBe(JSON.stringify(change.value));
  expect(first.snapshots).toEqual(
    [...world.snapshots.values()].map((s) => `${s.day}:${s.estimate}:${s.studied}`).sort()
  );
  return { views: first, newPhone };
}

const CARDS = ['a.1', 'a.2', 'b.7', 'c:3', 'd-4', 'e_5'];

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
