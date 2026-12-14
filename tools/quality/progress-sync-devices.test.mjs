// Progress sync end to end (decisions 0114 and 0115): phones with their own IndexedDB (fake-indexeddb) study, undo,
// hide, write personal expressions and change settings, and sync through the real Worker endpoint on the real D1
// schema (support/d1-sqlite.mjs). Requests are lost, doubled, refused and cut off on purpose. However that goes,
// every phone must end with the same progress, holding every rating that was given and not undone exactly once, and
// a new phone that signs in must get all of it.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openSession } from '../../worker/src/auth.ts';
import { syncProgress } from '../../worker/src/progress.ts';
import { SYNCED_SETTINGS } from '../../packages/shared/src/progress-sync.ts';
import { UserDb } from '../../apps/learner/src/lib/db.ts';
import { dayKey, review } from '../../apps/learner/src/lib/scheduler.ts';
import {
  OUT_KEY,
  SEEDED_KEY,
  cardVersion,
  hashOf,
  later,
  queue,
  settingChange,
  winningSettings
} from '../../apps/learner/src/lib/progress-log.ts';
import {
  readState,
  seal,
  syncRound,
  undoMovedRating
} from '../../apps/learner/src/lib/progress-merge.ts';
import {
  CardMoved,
  removePersonal,
  saveCard,
  savePersonal,
  saveRating,
  saveSnapshot,
  saveUndoRating
} from '../../apps/learner/src/lib/study-writes.ts';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';

const START = Date.UTC(2026, 11, 1, 9);
const MINUTE = 60_000;
const DAY = 86_400_000;
const RETENTION = 0.9;
const MAX_INTERVAL = 36_500;

/** FSRS with fixed settings: two phones replay a rating the same way only with the same study settings */
const replay = (before, card, grade, at) => review(before, card, grade, at, RETENTION, MAX_INTERVAL);

let server;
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
  server = migratedDatabase(['ana']);
  env = { SESSION_PEPPER: 'fixture'.repeat(6), OTP_DELIVERY: 'dev-log', DB: d1(server) };
  cookie = (await openSession(env, 'ana', Date.now(), 'code')).split(';')[0];
});

afterEach(() => server.close());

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
  /** card@at -> grade, for every rating given */
  given = new Map();
  undone = new Set();
  hides = new Map();
  personal = new Map();
  settings = new Map();
  snapshots = new Map();

  expectedReviews() {
    return [...this.given]
      .filter(([key]) => !this.undone.has(key))
      .map(([key, grade]) => `${key}:${grade}`)
      .sort();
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

  async rate(card, grade) {
    // A personal expression can be studied only on a phone that has it
    if (card.startsWith('u-') && !(await this.db.get('personal', card))) return false;
    const before = await this.db.get('cards', card);
    if (before?.hidden) return false;
    const now = this.now();
    const at = Math.max(now, (before?.memory?.lastReviewAt?.getTime() ?? 0) + 1);
    if (this.world.given.has(`${card}@${at}`)) return false;
    const memory = await replay(before?.memory ?? null, card, grade, at);
    const after = { id: card, memory, hidden: false, updatedAt: now };
    const record = {
      cardId: card,
      grade,
      at,
      day: dayKey(now),
      before: before?.memory ?? null,
      early: false,
      durationMs: 1200,
      after: memory,
      b: hashOf(before?.memory)
    };
    const id = await saveRating(this.db, before, after, record, null);
    this.world.given.set(`${card}@${at}`, grade);
    this.last = { kind: 'rate', id, card, at, before, version: cardVersion(after) };
    return true;
  }

  /** Undo of the phone's last rating, as Study does it: over the state it wrote, or through the merge when moved */
  async undo() {
    const last = this.last;
    if (last?.kind !== 'rate') return false;
    this.last = null;
    try {
      await saveUndoRating(this.db, { id: last.id, cardId: last.card, at: last.at }, last.version, last.before, null);
    } catch (err) {
      if (!(err instanceof CardMoved)) throw err;
      await undoMovedRating(this.db, { cardId: last.card, at: last.at }, replay, this.now());
    }
    this.world.undone.add(`${last.card}@${last.at}`);
    return true;
  }

  async setHidden(card, hidden) {
    const before = await this.db.get('cards', card);
    const at = this.now();
    const next = {
      id: card,
      memory: before?.memory ?? null,
      hidden,
      ...(hidden ? { hiddenAt: at } : {}),
      updatedAt: at
    };
    await saveCard(this.db, card, cardVersion(before), next, { hidden, at });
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
    return syncRound(this.db, 'ana', send, this.hooks, replay, () => this.now());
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
        .map((c) => `${c.id}:${c.hidden ? 'hidden' : 'shown'}:${hashOf(c.memory)}`)
        .sort(),
      befores: reviews.map((r) => `${r.cardId}@${r.at}:${hashOf(r.before)}`).sort(),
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
    expect(view.befores, `${name}: memory before each rating`).toEqual(first.befores);
    expect(view.personal, `${name}: personal expressions`).toEqual(first.personal);
    expect(view.snapshots, `${name}: snapshots`).toEqual(first.snapshots);
    expect(view.settings, `${name}: settings`).toEqual(first.settings);
  }
  expect(first.reviews, 'every rating given and not undone, once').toEqual(world.expectedReviews());
  const hidden = [...world.hides].filter(([, h]) => h.hidden).map(([card]) => card);
  for (const card of hidden)
    expect(
      first.cards.some((c) => c.startsWith(`${card}:hidden:`)),
      card
    ).toBe(true);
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

  it('an undo on one phone takes the rating back on every phone, also after another phone’s merge', async () => {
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
    expect((await a.view()).cards).toContain(`a.1:shown:${hashOf((await a.db.get('cards', 'a.1')).memory)}`);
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
    expect(views.cards.some((c) => c.startsWith('u-1:'))).toBe(false);
    expect(views.reviews.filter((r) => r.startsWith('u-1@'))).toHaveLength(2);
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
        `INSERT INTO progress_batches (user_id, seq, id, v, received_at, changes_count, changes)
         VALUES ('ana', 2, 'a-newer-format-batch', 2, 0, 1, '[{"k":"streak","days":3}]')`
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

  it('a rating saved by a release from before sync goes out with its origin', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    await a.rate('a.1', 3);
    await a.settle();
    // A release from before sync saves a rating: no after, no b
    world.time += DAY;
    const before = await a.db.get('cards', 'a.1');
    const at = a.now();
    const memory = await replay(before.memory, 'a.1', 3, at);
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
    world.given.set(`a.1@${at}`, 3);
    await a.settle();
    expect(await a.db.meta(SEEDED_KEY)).toBe(1);
    await expectConverged(world, [a]);
  });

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

  it('a rating saved over a card a merge just changed is refused, so it is worked out again', async () => {
    const world = new World();
    const a = await Phone.open(world, 'a');
    const b = await Phone.open(world, 'b');
    const stale = await a.db.get('cards', 'a.1');
    await b.rate('a.1', 3);
    await b.settle();
    await a.settle();
    const memory = await replay(null, 'a.1', 3, a.now() + MINUTE);
    await expect(
      saveRating(
        a.db,
        stale,
        { id: 'a.1', memory, hidden: false, updatedAt: a.now() },
        {
          cardId: 'a.1',
          grade: 3,
          at: a.now(),
          day: '2026-12-01',
          before: null,
          early: false,
          durationMs: 1,
          after: memory,
          b: 0
        },
        null
      )
    ).rejects.toBeInstanceOf(CardMoved);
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
