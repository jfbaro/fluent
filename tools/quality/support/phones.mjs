// Phones that run the learner app's own progress code (decisions 0114 and 0115) against any transport: the Worker in
// process for the unit tests, or a local workerd over HTTP for the crowd test (decision 0263). Each phone has its own
// IndexedDB (fake-indexeddb). A World holds one account and everything its phones did, so a test knows what every
// phone must end with. Checks go through the World's `check`, so the same phones serve vitest and a counting report.
import 'fake-indexeddb/auto';
import { SYNCED_SETTINGS } from '../../../packages/shared/src/synced-settings.ts';
import { UserDb } from '../../../apps/learner/src/lib/storage/db.ts';
import { dayKey } from '../../../apps/learner/src/lib/local-day.ts';
import { review } from '../../../apps/learner/src/lib/study/scheduler.ts';
import {
  SHOWN_AT,
  changeAt,
  later,
  queue,
  settingChange,
  toWire,
  winningSettings
} from '../../../apps/learner/src/lib/progress/progress-log.ts';
import { syncRound } from '../../../apps/learner/src/lib/progress/progress-merge.ts';
import {
  removePersonal,
  savePersonal,
  saveRating,
  saveSnapshot,
  saveUndoRating,
  saveVisibility
} from '../../../apps/learner/src/lib/study/study-writes.ts';

export const MINUTE = 60_000;
export const DAY = 86_400_000;
const RETENTION = 0.9;
const MAX_INTERVAL = 36_500;
let databases = 0;

/** FSRS as Study runs it, with fixed settings */
export const fsrs = (before, card, grade, at) => review(before, card, grade, at, RETENTION, MAX_INTERVAL);
/** A memory as every phone writes it, whatever order its fields have */
export const wire = (memory) => JSON.stringify(memory ? toWire(memory) : null);

/** A refused or lost request, as the app's api() sees it: the status, or 0 when no answer came back */
export class Failure extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

/** A simple random source with a seed, so a failing run can be repeated */
export function random(seed) {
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

/**
 * One account and what its phones did, to know what every phone must end with.
 * `post(request, phone)` sends one phone's sync request and returns the answer or throws a Failure.
 * `check(actual, expected, label)` compares like vitest's toEqual.
 */
export class World {
  /** card@at -> { card, at, grade, after }, for every rating given */
  given = new Map();
  undone = new Set();
  hides = new Map();
  personal = new Map();
  settings = new Map();
  snapshots = new Map();

  constructor({ account, start, post, check }) {
    this.account = account;
    this.time = start;
    this.post = post;
    this.check = check;
  }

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

  /** The account starts as new (decision 0402): nothing anyone did before counts */
  forgetProgress() {
    for (const kept of [this.given, this.undone, this.hides, this.personal, this.snapshots, this.settings])
      kept.clear();
  }
}

export class Phone {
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
      },
      // The app stops study, empties this phone's copy and opens on the welcome (decision 0402)
      startAsNew: async (erase) => {
        this.erasures = (this.erasures ?? 0) + 1;
        this.last = null;
        await erase();
      }
    };
  }

  static async open(world, name, skew = 0) {
    const file = `devices-${++databases}`;
    const phone = new Phone(world, name, await UserDb.open(file), skew);
    phone.file = file;
    return phone;
  }

  now() {
    return this.world.time + this.skew;
  }

  /**
   * A rating, as Study gives it: from the card as this phone last read it (`stale` reads it before the merge that
   * may land in between), saved after the card's latest rating
   */
  async rate(card, grade, stale) {
    // A personal expression can be studied only on a phone that has it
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
    this.world.check(this.world.given.has(`${card}@${saved.at}`), false, 'a rating’s card and time are its own');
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
    await saveVisibility(this.db, card, hidden, this.now());
    // The time it was saved with: after the card's latest hide or show, if this phone's clock is behind (R391)
    const at = await this.db.meta(SHOWN_AT + card);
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
    const saved = await savePersonal(this.db, record);
    this.expectPersonal(id, {
      k: 'personal',
      id,
      at: saved.updatedAt,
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
    const stored = (await this.db.meta('settings')) ?? {};
    const at = changeAt(this.now(), stored.syncAt?.[key]);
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
    const day = dayKey(this.now());
    const { at } = await saveSnapshot(this.db, { day, estimate, studied: 3, at: this.now() });
    const change = { k: 'snapshot', day, at, estimate, studied: 3 };
    const seen = this.world.snapshots.get(day);
    this.world.snapshots.set(day, seen ? later(seen, change) : change);
  }

  /** One round, with the fault asked for: the request lost on the way, its answer lost, sent twice, or refused */
  async sync(fault = 'none') {
    const post = (request) => this.world.post(request, this);
    const send = async (request) => {
      if (fault === 'request lost') throw new Failure(0);
      if (fault === 'refused') throw new Failure(503);
      const answer = await post(request);
      if (fault === 'answer lost') throw new Failure(0);
      if (fault === 'sent twice') return post(request);
      return answer;
    };
    return syncRound(this.db, this.world.account, send, this.hooks, () => this.now());
  }

  /** Rounds until nothing is left to send or to receive. After an erase the app opens the account and syncs again. */
  async settle(rounds = 50) {
    for (let i = 0; i < rounds; i++) {
      const erasures = this.erasures;
      if (!(await this.sync()).again && this.erasures === erasures) return;
    }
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

  /** Frees the phone's database once a long run no longer needs it */
  async discard() {
    this.db.close();
    await new Promise((done) => {
      const deleting = indexedDB.deleteDatabase(this.file);
      deleting.onsuccess = deleting.onerror = deleting.onblocked = done;
    });
  }
}

/**
 * Every phone holds the same as the others and as the world says, and so does a new phone signing in now.
 * With `folded`, the account's store holds a checkpoint (decision 0233): phones in `restored` and the new phone hold
 * the retained ratings only. They must still agree on every card, expression, setting and snapshot. `open` signs in
 * the new phone.
 * @param {World} world
 * @param {Phone[]} phones
 * @param {{ folded?: boolean, restored?: Phone[], open?: () => Promise<Phone> }} [options]
 */
export async function expectConverged(
  world,
  phones,
  { folded = false, restored = [], open = () => Phone.open(world, 'new phone') } = {}
) {
  const { check } = world;
  for (let pass = 0; pass < 3; pass++) for (const phone of phones) await phone.settle();
  const newPhone = await open();
  await newPhone.settle();
  const all = [...phones, newPhone];
  const partial = new Set(folded ? [...restored, newPhone] : []);
  const views = await Promise.all(all.map((p) => p.view()));
  const reference = Math.max(
    0,
    all.findIndex((p) => !partial.has(p))
  );
  const first = views[reference];
  const expected = world.expectedReviews();
  const given = new Set(expected);
  for (const [i, view] of views.entries()) {
    const name = all[i].name;
    if (partial.has(all[i]))
      check(
        view.reviews.filter((r) => !given.has(r)),
        [],
        `${name}: only ratings the account has`
      );
    else {
      check(view.reviews, first.reviews, `${name}: ratings`);
      check(view.befores, first.befores, `${name}: memory before and after each rating`);
    }
    check(view.cards, first.cards, `${name}: cards`);
    check(view.personal, first.personal, `${name}: personal expressions`);
    check(view.snapshots, first.snapshots, `${name}: snapshots`);
    check(view.settings, first.settings, `${name}: settings`);
  }
  if (!partial.has(all[reference])) check(first.reviews, expected, 'every rating given and not undone, once');
  const cards = new Map(first.cards.map((json) => JSON.parse(json)).map((c) => [c.id, c]));
  const deleted = (id) => world.personal.get(id)?.item === null;
  for (const [card, after] of world.expectedMemories())
    if (!deleted(card)) check(cards.get(card)?.memory, after, `${card}: the memory of its latest rating`);
  for (const [card, h] of world.hides)
    if (h.hidden && !deleted(card)) check(cards.get(card)?.hidden, true, `${card}: hidden`);
  for (const id of cards.keys()) check(deleted(id), false, `${id}: a deleted expression has no card`);
  const kept = [...world.personal.values()]
    .filter((c) => c.item)
    .map((c) => c.id)
    .sort();
  check(first.personal.map((p) => JSON.parse(p).id).sort(), kept, 'personal expressions kept');
  for (const json of first.personal) {
    const p = JSON.parse(json);
    check(p.updatedAt, world.personal.get(p.id).at, `${p.id}: latest edit`);
  }
  for (const [key, change] of world.settings)
    check(first.settings[SYNCED_SETTINGS.indexOf(key)], JSON.stringify(change.value), `${key}: latest setting`);
  check(
    first.snapshots,
    [...world.snapshots.values()].map((s) => `${s.day}:${s.estimate}:${s.studied}`).sort(),
    'latest snapshot of each day'
  );
  return { views: first, newPhone };
}

export const CARDS = ['a.1', 'a.2', 'b.7', 'c:3', 'd-4', 'e_5'];
