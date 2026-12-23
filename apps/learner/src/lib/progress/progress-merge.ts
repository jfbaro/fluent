/**
 * Progress sync on the phone (decisions 0114 and 0115): the batches that go out, and the merge of the batches that
 * come in. Loaded with progress-sync.ts after the first card, never on the way to it.
 *
 * One rule, whatever order the changes arrive in and however often: a rating is kept once and never changed (an undo
 * takes it out for good), and for everything else the most recent change wins, a tie going to the larger as JSON. A
 * card's schedule is the memory saved with its most recent rating; a deleted personal expression stays deleted. So
 * every phone that has the same changes has the same progress. The cursor moves past a batch only once everything in
 * it is on disk: a merge cut short is done again, with the same result.
 */
import {
  BATCH_FORMAT,
  CHECKPOINT_FORMAT,
  PROGRESS_FORMAT,
  PROGRESS_LIMITS,
  parseChange,
  type HideChange,
  type PersonalChange,
  type ProgressBatch,
  type ProgressChange,
  type ProgressSyncRequest,
  type ProgressSyncResponse,
  type PulledBatch,
  type ReviewChange,
  type SettingChange,
  type SnapshotChange
} from '@fluent/shared/progress-sync';
import { laterPersonal } from '@fluent/shared/progress-order';
import { buildCheckpoint } from '@fluent/shared/checkpoint';
import { pause } from '@fluent/shared/time';
import { SYNCED_SETTINGS, type SyncedSetting } from '@fluent/shared/synced-settings';
import { transactionDone } from '../storage/idb.ts';
import { eraseCopy } from './progress-erase.ts';
import {
  type CardState,
  type PersonalExpression,
  type ReviewRecord,
  type Snapshot,
  type UserDb
} from '../storage/db.ts';
import { levelFromHistory, type Band, type Level } from '../study/level.ts';
import {
  DELETED,
  OUT_KEY,
  PENDING,
  SEEDED_KEY,
  SHOWN_AT,
  STATE_KEY,
  UNDONE,
  fromWire,
  keyOf,
  later,
  latestRating,
  personalChange,
  readDeleted,
  settingAt,
  settingChange,
  snapshotChange,
  toWire,
  wasDeleted,
  type SettingTimes
} from './progress-log.ts';

export interface SyncState {
  /** Number and place of the last server batch merged here (decision 0574) */
  page?: ProgressSyncRequest['page'];
  cursor: number;
  cursorId: string | null;
  /** Every review with this id or a lower one is on the server, or came from it */
  reviewMark: number;
  /** After the server lost batches, the ratings from other phones up to this review id go out again too; else 0 */
  fullUntil: number;
  /** When a round last finished, by this phone's clock */
  lastSyncedAt: number | null;
  /** Changes that failed the format's checks: they stay on this phone and are counted here */
  skipped: number;
  /** The latest request to start as new that this phone has applied (decision 0402, staging only), or null */
  erased: string | null;
}

const FRESH: SyncState = {
  cursor: 0,
  cursorId: null,
  reviewMark: 0,
  fullUntil: 0,
  lastSyncedAt: null,
  skipped: 0,
  erased: null
};

/** Sealed batches, and the review mark once the server has them */
export interface Outgoing {
  batches: ProgressBatch[];
  reviewMark: number;
}

/** What the rest of the app does with a merge, once it is on disk */
export interface MergeHooks {
  /** The latest study settings from other phones; the phone keeps those chosen later than its own */
  settings(changes: SettingChange[]): Promise<void>;
  personal(saved: PersonalExpression[], deleted: string[]): void;
  /** Cards the merge changed or removed, to be read again */
  cards(ids: string[]): void;
  /** A card's first answer came, went or changed, so the learner's level is worked out again (decision 0082) */
  relevel(): void;
  /**
   * The account starts as new (decision 0402, staging only). The app stops everything that writes, runs `erase`, which
   * empties this phone's copy, and opens on the welcome. Also called when another tab emptied it, with nothing left
   * to erase.
   */
  startAsNew(erase: () => Promise<unknown>): Promise<void>;
}

/** Sends a request to POST /api/v1/progress/sync */
export type Send = (request: ProgressSyncRequest) => Promise<ProgressSyncResponse>;

/**
 * Cards merged in one transaction: small enough that a rating never waits long behind one, and that none of them
 * holds the page for 50 ms on a phone four times slower than a laptop (tests/perf/progress-sync.mjs)
 */
const CHUNK = 12;
/** Changes one round seals at most */
const SEAL_MAX = PROGRESS_LIMITS.pushBatches * PROGRESS_LIMITS.batchChanges;
/**
 * Ratings one round reads: four full batches hold about 700 of them, so more would only be read, checked and left
 * for the next round
 */
const REVIEWS_PER_ROUND = 900;
/** Changes checked before the page is let go for a moment, so a round never holds it for 50 ms */
const SLICE = 150;
const encoder = new TextEncoder();

const breathe = () => pause(0);
const prefix = (start: string) => IDBKeyRange.bound(start, `${start}￿`);

export async function readState(db: UserDb): Promise<SyncState> {
  return { ...FRESH, ...((await db.meta<Partial<SyncState>>(STATE_KEY)) ?? {}) };
}

/** What is still on this phone, including a sealed request whose reply never arrived. Read only
 * the unsent tail. Ratings pulled from other phones do not need sending unless the server reset. */
export async function readSaveState(db: UserDb) {
  const tx = db.tx(['reviews', 'meta']);
  const meta = tx.objectStore('meta');
  const saved = meta.get(STATE_KEY);
  const pending = meta.getKey(prefix(PENDING));
  const out = meta.getKey(OUT_KEY);
  const seeded = meta.getKey(SEEDED_KEY);
  let local = false;
  saved.onsuccess = () => {
    const state: SyncState = { ...FRESH, ...saved.result };
    const cursor = tx.objectStore('reviews').openCursor(IDBKeyRange.lowerBound(state.reviewMark, true), 'prev');
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      if (row.value.remote && Number(row.key) > state.fullUntil) row.continue();
      else local = true;
    };
  };
  await transactionDone(tx);
  const state: SyncState = { ...FRESH, ...saved.result };
  return {
    lastSyncedAt: state.lastSyncedAt,
    pending: local || !!pending.result || !!out.result || !seeded.result,
    skipped: state.skipped
  };
}

/** Changes the sync state inside a transaction that has the meta store */
function updateState(meta: IDBObjectStore, change: (s: SyncState) => SyncState): void {
  const read = meta.get(STATE_KEY);
  read.onsuccess = () => meta.put(change({ ...FRESH, ...((read.result as Partial<SyncState>) ?? {}) }), STATE_KEY);
}

/** Puts a change in the queue unless the queue holds a later one for the same thing */
function queueIfLater(meta: IDBObjectStore, change: ProgressChange): void {
  const key = PENDING + keyOf(change);
  const read = meta.get(key);
  read.onsuccess = () => {
    const waiting = read.result as ProgressChange | undefined;
    if (!waiting || later(waiting, change) === change) meta.put(change, key);
  };
}

/** Deletes a key whose value is still `value`: a change that came after the read is kept */
function deleteIfSame(meta: IDBObjectStore, key: string, value: unknown): void {
  const read = meta.get(key);
  read.onsuccess = () => {
    if (JSON.stringify(read.result) === JSON.stringify(value)) meta.delete(key);
  };
}

/**
 * A rating as it goes out. Undefined for one saved before sync that has no memory after it yet (the next round's
 * prepare gives it one), null for one that stays on this phone (its result could not be known).
 */
export function reviewChange(r: ReviewRecord): ReviewChange | null | undefined {
  if (r.after === undefined) return undefined;
  if (r.after === null) return null;
  return {
    k: 'review',
    card: r.cardId,
    at: r.at,
    day: r.day,
    grade: r.grade,
    ms: Math.round(r.durationMs),
    early: r.early,
    before: r.before ? toWire(r.before) : null,
    after: toWire(r.after)
  };
}

function remoteRecord(change: ReviewChange): ReviewRecord {
  return {
    cardId: change.card,
    // Fluent rates with 1, 3 and 4; a 2 can only come from another client of the format, and FSRS takes it
    grade: change.grade as ReviewRecord['grade'],
    at: change.at,
    day: change.day,
    before: change.before && fromWire(change.before, change.card),
    early: change.early,
    durationMs: change.ms,
    after: fromWire(change.after, change.card),
    remote: true
  };
}

/** The time a snapshot counts as written; one from before sync has none and counts from the start of its day */
function snapshotAt(s: Snapshot): number {
  return s.at ?? new Date(`${s.day}T00:00:00`).getTime();
}

// ---------- Going out ----------

export interface Sealed {
  out: Outgoing | null;
  /** Everything waiting is in `out` */
  complete: boolean;
  /** A rating saved by a release from before sync has no memory after it: the history is prepared again first */
  missingAfter: boolean;
}

/**
 * The batches to send: those sealed earlier and not yet confirmed, unchanged, or new ones from the queue and the
 * ratings past the mark. A queued change leaves the queue as it is sealed, unless a later one replaced it meanwhile.
 */
export async function seal(db: UserDb): Promise<Sealed> {
  const waiting = await db.meta<Outgoing>(OUT_KEY);
  if (waiting?.batches.length) return { out: waiting, complete: false, missingAfter: false };
  const state = await readState(db);
  const read = db.tx(['reviews', 'meta']);
  const keysRead = read.objectStore('meta').getAllKeys(prefix(PENDING), SEAL_MAX + 1);
  const valuesRead = read.objectStore('meta').getAll(prefix(PENDING), SEAL_MAX + 1);
  const reviewsRead = read
    .objectStore('reviews')
    .getAll(IDBKeyRange.lowerBound(state.reviewMark, true), REVIEWS_PER_ROUND + 1);
  await transactionDone(read);
  const keys = keysRead.result as string[];
  const values = valuesRead.result as unknown[];
  const reviews = (reviewsRead.result as ReviewRecord[]).slice(0, REVIEWS_PER_ROUND);
  let complete = keys.length <= SEAL_MAX && reviewsRead.result.length <= REVIEWS_PER_ROUND;
  let missingAfter = false;

  // The batches fill as changes are checked: once four are full the rest is left for the next round
  const batches: ProgressBatch[] = [];
  const sealed: { change: ProgressChange; key?: string; raw?: unknown; review?: number }[] = [];
  let changes: ProgressChange[] = [];
  let bytes = 2;
  let checked = 0;
  /** False when the change did not fit and the four batches are full */
  const add = (item: (typeof sealed)[number]): boolean => {
    const size = encoder.encode(JSON.stringify(item.change)).length + 1;
    if (
      changes.length &&
      (changes.length === PROGRESS_LIMITS.batchChanges || bytes + size > PROGRESS_LIMITS.batchBytes)
    ) {
      batches.push({ id: crypto.randomUUID(), changes });
      changes = [];
      bytes = 2;
      if (batches.length === PROGRESS_LIMITS.pushBatches) {
        complete = false;
        return false;
      }
    }
    changes.push(item.change);
    bytes += size;
    sealed.push(item);
    return true;
  };

  const refused: { key: string; raw: unknown }[] = [];
  let full = false;
  for (const [i, key] of keys.slice(0, SEAL_MAX).entries()) {
    if (++checked % SLICE === 0) await breathe();
    const change = parseChange(values[i]);
    if (!change) {
      refused.push({ key, raw: values[i] });
      continue;
    }
    if (!add({ change, key, raw: values[i] })) {
      full = true;
      break;
    }
  }
  // What each rating past the mark becomes: sent, or passed (from another phone, or refused by the checks)
  const passed = new Set<number>();
  let skipped = refused.length;
  for (const r of full ? [] : reviews) {
    if (++checked % SLICE === 0) await breathe();
    const id = r.id!;
    if (r.remote && id > state.fullUntil) {
      passed.add(id);
      continue;
    }
    const raw = reviewChange(r);
    if (raw === undefined) {
      missingAfter = true;
      complete = false;
      break;
    }
    if (raw === null) {
      passed.add(id);
      continue;
    }
    const change = parseChange(raw);
    if (!change) {
      skipped++;
      passed.add(id);
      continue;
    }
    if (!add({ change, review: id })) break;
  }
  if (changes.length && batches.length < PROGRESS_LIMITS.pushBatches)
    batches.push({ id: crypto.randomUUID(), changes });

  // The mark passes every rating that is sealed or passed, up to the first that is neither
  const inBatch = new Set(sealed.flatMap((i) => (i.review === undefined ? [] : [i.review])));
  let mark = state.reviewMark;
  for (const r of reviews) {
    if (!inBatch.has(r.id!) && !passed.has(r.id!)) break;
    mark = r.id!;
  }
  const out: Outgoing | null = batches.length ? { batches, reviewMark: mark } : null;

  const write = db.tx(['meta'], 'readwrite');
  const meta = write.objectStore('meta');
  const other = { sealed: false };
  const check = meta.get(OUT_KEY);
  check.onsuccess = () => {
    // Another tab sealed first: its batches go, and these changes stay queued for the next round
    if ((check.result as Outgoing | undefined)?.batches.length) {
      other.sealed = true;
      write.abort();
      return;
    }
    for (const item of sealed) if (item.key) deleteIfSame(meta, item.key, item.raw);
    for (const bad of refused) deleteIfSame(meta, bad.key, bad.raw);
    if (out) meta.put(out, OUT_KEY);
    if (skipped || (!out && mark !== state.reviewMark))
      updateState(meta, (s) => ({
        ...s,
        skipped: s.skipped + skipped,
        reviewMark: out ? s.reviewMark : Math.max(s.reviewMark, mark)
      }));
  };
  try {
    await transactionDone(write);
  } catch (err) {
    if (!other.sealed) throw err;
    return seal(db);
  }
  return { out, complete, missingAfter };
}

/** The server has every sealed batch: they leave, and the review mark moves past their ratings */
export async function confirmSent(db: UserDb, out: Outgoing): Promise<void> {
  const tx = db.tx(['meta'], 'readwrite');
  const meta = tx.objectStore('meta');
  const read = meta.get(OUT_KEY);
  read.onsuccess = () => {
    const now = read.result as Outgoing | undefined;
    if (now?.batches[0]?.id !== out.batches[0]?.id) return;
    meta.delete(OUT_KEY);
    updateState(meta, (s) => {
      const reviewMark = Math.max(s.reviewMark, out.reviewMark);
      return { ...s, reviewMark, fullUntil: reviewMark >= s.fullUntil ? 0 : s.fullUntil };
    });
  };
  await transactionDone(tx);
}

/**
 * The server lost batches (a database restore): it has none under this phone's cursor. Everything this phone holds
 * goes out again, and every batch is read again from the first.
 */
export async function startOver(db: UserDb): Promise<void> {
  const tx = db.tx(['reviews', 'meta'], 'readwrite');
  const meta = tx.objectStore('meta');
  const last = tx.objectStore('reviews').openKeyCursor(null, 'prev');
  last.onsuccess = () => {
    const fullUntil = (last.result?.key as number | undefined) ?? 0;
    meta.delete(OUT_KEY);
    meta.delete(SEEDED_KEY);
    updateState(meta, (s) => ({ ...s, page: undefined, cursor: 0, cursorId: null, reviewMark: 0, fullUntil }));
  };
  await transactionDone(tx);
}

// ---------- Cards ----------

interface CardIncoming {
  reviews: ReviewChange[];
  undos: number[];
  hide: HideChange | null;
}

const incomingFor = (map: Map<string, CardIncoming>, card: string): CardIncoming => {
  let entry = map.get(card);
  if (!entry) map.set(card, (entry = { reviews: [], undos: [], hide: null }));
  return entry;
};

/** A card's first rating, which alone moves the learner's level (decision 0082) */
function firstOf(ratings: Iterable<ReviewRecord>): string {
  let first: ReviewRecord | undefined;
  for (const r of ratings) if (!first || r.at < first.at) first = r;
  return first ? `${first.at}:${first.grade}` : '';
}

/** Two memories hold the same values, whatever order their fields were written in */
const sameMemory = (a: CardState['memory'] | undefined, b: CardState['memory'] | undefined) =>
  JSON.stringify(a ? toWire(a) : null) === JSON.stringify(b ? toWire(b) : null);

/** What each card's merge read, in the same transaction that writes it */
interface CardRead {
  id: string;
  state: IDBRequest;
  ratings: IDBRequest;
  shownAt: IDBRequest;
  undone: IDBRequest;
  deleted: IDBRequest | null;
}

/**
 * Reads these cards in one read-write transaction and calls `merge` once every read is in, so the merge writes in
 * the same transaction: a rating saved on this phone lands wholly before or after it (study-writes.ts).
 */
async function withCards(
  db: UserDb,
  ids: readonly string[],
  merge: (read: CardRead, stores: { cards: IDBObjectStore; reviews: IDBObjectStore; meta: IDBObjectStore }) => void
): Promise<void> {
  const tx = db.tx(['cards', 'reviews', 'meta'], 'readwrite');
  const stores = {
    cards: tx.objectStore('cards'),
    reviews: tx.objectStore('reviews'),
    meta: tx.objectStore('meta')
  };
  const reads: CardRead[] = ids.map((id) => ({
    id,
    state: stores.cards.get(id),
    ratings: stores.reviews.index('cardId').getAll(id),
    shownAt: stores.meta.get(SHOWN_AT + id),
    undone: stores.meta.getAllKeys(prefix(`${UNDONE}${id}@`)),
    deleted: readDeleted(stores.meta, id)
  }));
  // Requests answer in the order they were made: when this one is in, every read above is too
  const last = stores.meta.count(STATE_KEY);
  last.onsuccess = () => {
    for (const read of reads) merge(read, stores);
  };
  await transactionDone(tx);
}

export interface CardsMerged {
  changed: string[];
  /** A card's first rating came, went or changed */
  firstAnswers: boolean;
}

/**
 * Merges what came in for these cards, CHUNK cards per transaction: undone ratings leave, new ratings are added once,
 * each card takes the memory of its latest rating and the latest hide or show (decision 0115). A deleted personal
 * expression keeps its ratings in the history but has no card.
 */
async function mergeCards(
  db: UserDb,
  incoming: Map<string, CardIncoming>,
  now: number,
  onChunk: (changed: string[]) => void
): Promise<CardsMerged> {
  const ids = [...incoming.keys()];
  const all: CardsMerged = { changed: [], firstAnswers: false };
  for (let start = 0; start < ids.length; start += CHUNK) {
    const changed: string[] = [];
    await withCards(db, ids.slice(start, start + CHUNK), (read, { cards, reviews, meta }) => {
      const inc = incoming.get(read.id)!;
      const state = read.state.result as CardState | undefined;
      const ratings = new Map((read.ratings.result as ReviewRecord[]).map((r) => [r.at, r]));
      const undone = new Set(
        (read.undone.result as string[]).map((key) => Number(key.slice(key.lastIndexOf('@') + 1)))
      );
      const firstBefore = firstOf(ratings.values());
      let rated = false;
      for (const at of inc.undos) {
        if (!undone.has(at)) meta.put(true, `${UNDONE}${read.id}@${at}`);
        undone.add(at);
        const mine = ratings.get(at);
        if (!mine) continue;
        reviews.delete(mine.id!);
        ratings.delete(at);
        rated = true;
      }
      for (const change of inc.reviews) {
        if (undone.has(change.at)) continue;
        const mine = ratings.get(change.at);
        if (mine) {
          // The same rating again, or two with one time: every phone keeps the larger as JSON
          const ours = reviewChange(mine);
          if (ours && JSON.stringify(ours) >= JSON.stringify(change)) continue;
          reviews.delete(mine.id!);
        }
        const record = remoteRecord(change);
        reviews.add(record);
        ratings.set(change.at, record);
        rated = true;
      }
      if (firstOf(ratings.values()) !== firstBefore) all.firstAnswers = true;

      let memory = state?.memory ?? null;
      if (rated) {
        const last = latestRating([...ratings.values()]);
        memory = last ? (last.after ?? memory) : null;
      }
      let hidden = state?.hidden ?? false;
      let hiddenAt = state?.hiddenAt;
      if (inc.hide) {
        const at = (read.shownAt.result as number | undefined) ?? (hidden ? (hiddenAt ?? state!.updatedAt) : -Infinity);
        const mine: HideChange = { k: 'hide', card: read.id, at, hidden };
        if (later(mine, inc.hide) === inc.hide) {
          meta.put(inc.hide.at, SHOWN_AT + read.id);
          hidden = inc.hide.hidden;
          hiddenAt = hidden ? inc.hide.at : undefined;
        }
      }
      if (wasDeleted(read.deleted)) {
        if (state) {
          cards.delete(read.id);
          changed.push(read.id);
        }
        return;
      }
      if (sameMemory(memory, state?.memory) && hidden === (state?.hidden ?? false)) return;
      if (memory || hidden)
        cards.put({ id: read.id, memory, hidden, ...(hidden && hiddenAt ? { hiddenAt } : {}), updatedAt: now });
      else if (state) cards.delete(read.id);
      changed.push(read.id);
    });
    all.changed.push(...changed);
    if (changed.length) onChunk(changed);
    if (start + CHUNK < ids.length) await breathe();
  }
  return all;
}

// ---------- Coming in ----------

async function mergePersonal(
  db: UserDb,
  changes: readonly PersonalChange[]
): Promise<{ saved: PersonalExpression[]; deleted: string[] }> {
  const result = { saved: [] as PersonalExpression[], deleted: [] as string[] };
  if (!changes.length) return result;
  const tx = db.tx(['personal', 'cards', 'outbox', 'meta'], 'readwrite');
  const personal = tx.objectStore('personal');
  const meta = tx.objectStore('meta');
  for (const change of changes) {
    const mine = personal.get(change.id);
    const gone = meta.get(DELETED + change.id);
    gone.onsuccess = () => {
      if (gone.result !== undefined) return;
      const local = mine.result as PersonalExpression | undefined;
      if (!change.item) {
        personal.delete(change.id);
        tx.objectStore('cards').delete(change.id);
        tx.objectStore('outbox').delete(change.id);
        meta.put(change.at, DELETED + change.id);
        if (local) result.deleted.push(change.id);
        return;
      }
      if (local && later(personalChange(local), change) !== change) return;
      const record: PersonalExpression = { id: change.id, ...change.item, updatedAt: change.at, loggedAt: change.at };
      personal.put(record);
      result.saved.push(record);
    };
  }
  await transactionDone(tx);
  return result;
}

async function mergeSnapshots(
  db: UserDb,
  changes: readonly SnapshotChange[],
  cursor: Pick<SyncState, 'cursor' | 'cursorId' | 'page'>,
  refused: number,
  now: number
): Promise<void> {
  const tx = db.tx(['snapshots', 'meta'], 'readwrite');
  const snapshots = tx.objectStore('snapshots');
  for (const change of changes) {
    const read = snapshots.get(change.day);
    read.onsuccess = () => {
      const local = read.result as Snapshot | undefined;
      const mine = local && snapshotChange({ ...local, at: snapshotAt(local) });
      if (mine && later(mine, change) !== change) return;
      const { day, at, estimate, studied } = change;
      snapshots.put({ day, estimate, studied, at });
    };
  }
  updateState(tx.objectStore('meta'), (s) => ({
    ...s,
    page: cursor.page,
    cursor: cursor.cursor,
    cursorId: cursor.cursorId,
    skipped: s.skipped + refused,
    lastSyncedAt: now
  }));
  await transactionDone(tx);
}

export interface Pulled {
  /** A batch in a newer format waits until this phone runs a newer release */
  needsUpdate: boolean;
}

/**
 * Merges the batches an answer brought, then moves the cursor past them: settings, personal expressions, cards,
 * and last the snapshots with the cursor. A batch in a newer format stops the merge before it.
 */
export async function applyPulled(
  db: UserDb,
  answer: Pick<ProgressSyncResponse, 'pull' | 'cursor' | 'cursorId' | 'page' | 'folded'>,
  hooks: MergeHooks,
  now: number
): Promise<Pulled> {
  const newer = answer.pull.findIndex((b) => b.v > (answer.folded ? CHECKPOINT_FORMAT : BATCH_FORMAT));
  const usable: PulledBatch[] = newer < 0 ? answer.pull : answer.pull.slice(0, newer);
  const lastUsable = usable.at(-1);
  const cursor =
    newer < 0
      ? { cursor: answer.cursor, cursorId: answer.cursorId, page: answer.page }
      : lastUsable
        ? { cursor: lastUsable.seq, cursorId: lastUsable.id }
        : null;

  const settings = new Map<SyncedSetting, SettingChange>();
  const personal = new Map<string, PersonalChange>();
  const snapshots = new Map<string, SnapshotChange>();
  const cards = new Map<string, CardIncoming>();
  let refused = 0;
  let checked = 0;
  for (const batch of usable) {
    for (const raw of batch.changes) {
      // A page can hold thousands of changes: the page is let go between slices of them
      if (++checked % SLICE === 0) await breathe();
      const change = parseChange(raw);
      if (!change) {
        refused++;
        continue;
      }
      switch (change.k) {
        case 'setting': {
          const seen = settings.get(change.key);
          settings.set(change.key, seen ? later(seen, change) : change);
          break;
        }
        case 'personal': {
          const seen = personal.get(change.id);
          personal.set(change.id, seen ? laterPersonal(seen, change) : change);
          break;
        }
        case 'snapshot': {
          const seen = snapshots.get(change.day);
          snapshots.set(change.day, seen ? later(seen, change) : change);
          break;
        }
        case 'hide': {
          const entry = incomingFor(cards, change.card);
          entry.hide = entry.hide ? later(entry.hide, change) : change;
          break;
        }
        case 'undo':
          incomingFor(cards, change.card).undos.push(change.at);
          break;
        case 'review':
          incomingFor(cards, change.card).reviews.push(change);
          break;
      }
    }
  }

  if (settings.size) await hooks.settings([...settings.values()]);
  const people = await mergePersonal(db, [...personal.values()]);
  if (people.saved.length || people.deleted.length) hooks.personal(people.saved, people.deleted);
  const merged = await mergeCards(db, cards, now, hooks.cards);
  if (cursor) await mergeSnapshots(db, [...snapshots.values()], cursor, refused, now);
  if (merged.firstAnswers) hooks.relevel();
  return { needsUpdate: newer >= 0 };
}

// ---------- Before the first round ----------

/** Every card id with ratings, from the reviews index */
function ratedCards(db: UserDb): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const ids: string[] = [];
    const cursor = db.tx(['reviews']).objectStore('reviews').index('cardId').openKeyCursor(null, 'nextunique');
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return resolve(ids);
      ids.push(c.key as string);
      c.continue();
    };
    cursor.onerror = () => reject(cursor.error);
  });
}

/**
 * Queues everything this phone holds besides ratings: hidden and shown cards, personal expressions, deletions,
 * undos, snapshots and the study settings chosen here. A later change already waiting is kept.
 */
async function seedQueue(db: UserDb): Promise<void> {
  const read = db.tx(['cards', 'personal', 'snapshots', 'meta']);
  const meta = read.objectStore('meta');
  const cardsRead = read.objectStore('cards').getAll();
  const personalRead = read.objectStore('personal').getAll();
  const snapshotsRead = read.objectStore('snapshots').getAll();
  const settingsRead = meta.get('settings');
  const shownKeys = meta.getAllKeys(prefix(SHOWN_AT));
  const shownTimes = meta.getAll(prefix(SHOWN_AT));
  const undoneKeys = meta.getAllKeys(prefix(UNDONE));
  const deletedKeys = meta.getAllKeys(prefix(DELETED));
  const deletedTimes = meta.getAll(prefix(DELETED));
  await transactionDone(read);

  const changes: ProgressChange[] = [];
  const registers: [string, number][] = [];
  const cardStates = new Map((cardsRead.result as CardState[]).map((c) => [c.id, c]));
  const shown = new Map(
    (shownKeys.result as string[]).map((key, i) => [key.slice(SHOWN_AT.length), shownTimes.result[i] as number])
  );
  for (const [card, at] of shown) changes.push({ k: 'hide', card, at, hidden: cardStates.get(card)?.hidden ?? false });
  for (const c of cardStates.values()) {
    if (!c.hidden || shown.has(c.id)) continue;
    const at = c.hiddenAt ?? c.updatedAt;
    changes.push({ k: 'hide', card: c.id, at, hidden: true });
    registers.push([SHOWN_AT + c.id, at]);
  }
  for (const m of personalRead.result as PersonalExpression[]) changes.push(personalChange(m));
  for (const [i, key] of (deletedKeys.result as string[]).entries())
    changes.push({ k: 'personal', id: key.slice(DELETED.length), at: deletedTimes.result[i] as number, item: null });
  for (const key of undoneKeys.result as string[]) {
    const at = key.lastIndexOf('@');
    changes.push({ k: 'undo', card: key.slice(UNDONE.length, at), at: Number(key.slice(at + 1)) });
  }
  for (const s of snapshotsRead.result as Snapshot[]) changes.push(snapshotChange({ ...s, at: snapshotAt(s) }));
  const stored = (settingsRead.result ?? {}) as Partial<Record<SyncedSetting, unknown>> & { syncAt?: SettingTimes };
  for (const key of SYNCED_SETTINGS) {
    const value = stored[key];
    if (value === undefined) continue;
    const at = settingAt(key, value, stored.syncAt);
    // Only a value this release offers: one the Worker refuses would hold back every change behind it
    const change = at === -Infinity ? null : parseChange(settingChange(key, value as never, at));
    if (change) changes.push(change);
  }

  const write = db.tx(['meta'], 'readwrite');
  const out = write.objectStore('meta');
  for (const change of changes) queueIfLater(out, change);
  for (const [key, at] of registers) {
    const r = out.get(key);
    r.onsuccess = () => r.result === undefined && out.put(at, key);
  }
  out.put(1, SEEDED_KEY);
  await transactionDone(write);
}

/**
 * Gives every rating saved before sync its memory after it, from the chain it was saved in: the memory the next
 * rating started from, or the card's own for the card's last. One whose result cannot be known that way (its card was
 * deleted) gets null and stays on this phone. A card whose memory is not its latest rating's (a restored backup) takes
 * that one, as every other phone will.
 */
async function fillAfter(db: UserDb, ids: readonly string[], now: number, onChunk: (changed: string[]) => void) {
  for (let start = 0; start < ids.length; start += CHUNK) {
    const changed: string[] = [];
    await withCards(db, ids.slice(start, start + CHUNK), (read, { cards, reviews }) => {
      const state = read.state.result as CardState | undefined;
      const ratings = (read.ratings.result as ReviewRecord[]).sort((a, b) => a.at - b.at);
      for (const [i, r] of ratings.entries()) {
        if (r.after !== undefined) continue;
        const next = ratings[i + 1];
        r.after = next ? next.before : (state?.memory ?? null);
        reviews.put(r);
      }
      const last = ratings.at(-1);
      if (!last?.after || sameMemory(last.after, state?.memory) || wasDeleted(read.deleted)) return;
      const hidden = state?.hidden ?? false;
      cards.put({
        id: read.id,
        memory: last.after,
        hidden,
        ...(hidden && state?.hiddenAt ? { hiddenAt: state.hiddenAt } : {}),
        updatedAt: now
      });
      changed.push(read.id);
    });
    if (changed.length) onChunk(changed);
    if (start + CHUNK < ids.length) await breathe();
  }
}

/**
 * The first round on a phone, and the first after a backup is restored or the server lost batches: every rating
 * saved before sync gets its memory after it, and everything else this phone holds is queued. Done in small
 * transactions while the learner studies.
 */
export async function prepare(db: UserDb, hooks: MergeHooks, now: number): Promise<void> {
  await fillAfter(db, await ratedCards(db), now, hooks.cards);
  await seedQueue(db);
}

/**
 * Queues the personal expressions saved without being queued: by a release from before sync, or a restored backup.
 * Their `loggedAt` is behind their `updatedAt`.
 */
export async function catchUpPersonal(db: UserDb): Promise<void> {
  const all = await db.all<PersonalExpression>('personal');
  const behind = all.filter((m) => m.loggedAt !== m.updatedAt);
  if (!behind.length) return;
  const tx = db.tx(['personal', 'meta'], 'readwrite');
  const personal = tx.objectStore('personal');
  const meta = tx.objectStore('meta');
  for (const m of behind) {
    const read = personal.get(m.id);
    read.onsuccess = () => {
      const now = read.result as PersonalExpression | undefined;
      if (!now || now.updatedAt !== m.updatedAt) return;
      queueIfLater(meta, personalChange(now));
      personal.put({ ...now, loggedAt: now.updatedAt });
    };
  }
  await transactionDone(tx);
}

// ---------- A round ----------

/** The request each open database had applied when its first round looked, to notice another tab's erase (0402) */
const erasureSeen = new WeakMap<UserDb, string | null>();

export interface Round {
  /** More is waiting to go out or to come in: another round can follow at once */
  again: boolean;
  needsUpdate: boolean;
}

/**
 * One request: what is waiting goes out, what other phones sent comes in. Every step is on disk before the next one
 * relies on it, so a round cut short anywhere (a lost answer, a closed app) is simply done again.
 */
export async function syncRound(
  db: UserDb,
  accountId: string,
  send: Send,
  hooks: MergeHooks,
  clock: () => number = Date.now,
  allowCheckpoint: () => boolean = () => true
): Promise<Round> {
  // Another tab of this phone emptied the copy: this one shows what is gone, so it starts as new too (0402)
  const applied = (await readState(db)).erased;
  if (!erasureSeen.has(db)) erasureSeen.set(db, applied);
  else if (erasureSeen.get(db) !== applied) {
    erasureSeen.set(db, applied);
    await hooks.startAsNew(async () => undefined);
    return { again: false, needsUpdate: false };
  }
  if (!(await db.meta(SEEDED_KEY))) await prepare(db, hooks, clock());
  await catchUpPersonal(db);
  const sealed = await seal(db);
  if (sealed.missingAfter) await db.delete('meta', SEEDED_KEY);
  const state = await readState(db);
  const answer = await send({
    accountId,
    format: PROGRESS_FORMAT,
    page: state.page,
    cursor: state.cursor,
    cursorId: state.cursorId,
    erased: state.erased,
    push: sealed.out?.batches ?? []
  });
  if (answer.erased) {
    // An administrator made the account start as new: nothing this phone sent was kept, and its copy goes (0402)
    const erased = answer.erased;
    erasureSeen.set(db, erased);
    await hooks.startAsNew(() => eraseCopy(db, accountId, erased));
    return { again: false, needsUpdate: false };
  }
  if (answer.reset) {
    await startOver(db);
    return { again: true, needsUpdate: false };
  }
  let again = sealed.missingAfter;
  const stored = new Map(answer.stored.map((s) => [s.id, s.seq]));
  const sent = sealed.out?.batches.every((b) => stored.has(b.id)) ? sealed.out : null;
  if (sealed.out && !sent) again = true;
  const pulled = await applyPulled(db, answer, hooks, clock());
  if (sent) {
    // A restored store is noticed only by the batch under this phone's cursor, so sent batches stay sealed, and go
    // again (stored once), until the cursor has passed them (R390)
    const last = Math.max(...sent.batches.map((b) => stored.get(b.id)!));
    if ((await readState(db)).cursor >= last) {
      await confirmSent(db, sent);
      again ||= !sealed.complete;
    } else again ||= !pulled.needsUpdate;
  }
  if (answer.source && !again && !answer.more && !pulled.needsUpdate && allowCheckpoint()) {
    // A failed maintenance request never invalidates the save. It can be offered again later.
    const saved = await readSaveState(db);
    if (!saved.pending && !saved.skipped && answer.source.upTo <= answer.cursor) {
      const checkpoint = buildCheckpoint(answer.source);
      if (allowCheckpoint())
        await send({
          accountId,
          format: PROGRESS_FORMAT,
          cursor: answer.cursor,
          cursorId: answer.cursorId,
          erased: state.erased,
          push: [],
          checkpoint
        }).catch(() => undefined);
    }
  }
  return { again: again || (answer.more && !pulled.needsUpdate), needsUpdate: pulled.needsUpdate };
}

// ---------- The learner's level ----------

/** The level the whole history gives, as on every phone with the same ratings (decision 0082) */
export async function levelFromStore(db: UserDb, bandOf: (cardId: string) => Band | undefined): Promise<Level> {
  return levelFromHistory(await db.allReviews(), bandOf);
}
