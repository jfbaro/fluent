/**
 * Progress sync on the phone (decisions 0114 and 0115): the batches that go out, and the merge of the batches that
 * come in. Loaded with progress-sync.ts after the first card, never on the way to it.
 *
 * The merge has no order. A card's memory is worked out from its ratings in time order: a rating's own result is
 * taken as it is when this phone holds the memory the rating started from (the hash `b`), and computed again with
 * FSRS from this phone's memory when it does not. An undo is permanent. Hide, personal expressions, snapshots and
 * settings keep the latest change, a tie going to the larger as JSON, and a deleted personal expression stays
 * deleted. So every phone that has the same changes has the same progress, whatever order they came in and however
 * often. The cursor moves past a batch only once everything in it is on disk: a merge cut short is done again, with
 * the same result.
 */
import {
  PROGRESS_FORMAT,
  PROGRESS_LIMITS,
  SYNCED_SETTINGS,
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
  type SnapshotChange,
  type SyncedSetting
} from '@fluent/shared/progress-sync';
import {
  done,
  req,
  type CardState,
  type MemoryState,
  type PersonalExpression,
  type ReviewRecord,
  type Snapshot,
  type UserDb
} from './db.ts';
import { levelFromHistory, type Band, type Level } from './level.ts';
import {
  DELETED,
  PENDING,
  SHOWN_AT,
  UNDONE,
  cardVersion,
  fromWire,
  hashOf,
  keyOf,
  later,
  personalChange,
  queue,
  settingAt,
  settingChange,
  snapshotChange,
  toWire,
  type SettingTimes
} from './progress-log.ts';
import { CardMoved, commit, expectCard } from './study-writes.ts';

/** Where sync keeps its place, in the meta store */
export const STATE_KEY = 'sync:state';
/** Batches sealed for the server and not yet confirmed: sent again, unchanged, until they are */
export const OUT_KEY = 'sync:out';
/**
 * Set once every rating from before sync has its origin and everything else this phone holds is queued. A restored
 * backup and a server that lost batches clear it, and the next round does it again.
 */
export const SEEDED_KEY = 'sync:seeded';

export interface SyncState {
  /** Number and id of the last server batch merged here */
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
}

const FRESH: SyncState = { cursor: 0, cursorId: null, reviewMark: 0, fullUntil: 0, lastSyncedAt: null, skipped: 0 };

/** Sealed batches, and the review mark once the server has them */
export interface Outgoing {
  batches: ProgressBatch[];
  reviewMark: number;
}

/** FSRS on this phone, with its study settings: a rating's memory computed again from another memory */
export type Replay = (
  before: MemoryState | null,
  card: string,
  grade: ReviewRecord['grade'],
  at: number
) => Promise<MemoryState>;

/** What the rest of the app does with a merge, once it is on disk */
export interface MergeHooks {
  /** The latest study settings from other phones; the phone keeps those chosen later than its own */
  settings(changes: SettingChange[]): Promise<void>;
  personal(saved: PersonalExpression[], deleted: string[]): void;
  /** Card states the merge changed; null for one it removed */
  cards(changed: Map<string, CardState | null>): void;
  /** A card's first answer came, went or changed, so the learner's level is worked out again (decision 0082) */
  relevel(): void;
}

/** Sends a request to POST /api/v1/progress/sync */
export type Send = (request: ProgressSyncRequest) => Promise<ProgressSyncResponse>;

/** Cards merged in one transaction: small enough that a rating never waits long behind one */
const CHUNK = 40;
/** Changes one round seals at most */
const SEAL_MAX = PROGRESS_LIMITS.pushBatches * PROGRESS_LIMITS.batchChanges;
const encoder = new TextEncoder();

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const prefix = (start: string) => IDBKeyRange.bound(start, `${start}￿`);

export async function readState(db: UserDb): Promise<SyncState> {
  return { ...FRESH, ...((await db.meta<Partial<SyncState>>(STATE_KEY)) ?? {}) };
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

/** A rating as it goes out, or null for one saved before sync whose origin is not worked out yet */
export function reviewChange(r: ReviewRecord): ReviewChange | null {
  if (!r.after || r.b === undefined) return null;
  return {
    k: 'review',
    card: r.cardId,
    at: r.at,
    day: r.day,
    grade: r.grade,
    ms: Math.round(r.durationMs),
    early: r.early,
    b: r.b,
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
    before: null,
    early: change.early,
    durationMs: change.ms,
    after: fromWire(change.after, change.card),
    b: change.b,
    remote: true
  };
}

/** A personal expression's latest change; a deletion is final */
function laterPersonal(a: PersonalChange, b: PersonalChange): PersonalChange {
  if (!a.item !== !b.item) return a.item ? b : a;
  return later(a, b);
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
  /** A rating from before sync has no origin yet: the history has to be prepared again first */
  missingOrigins: boolean;
}

/**
 * The batches to send: those sealed earlier and not yet confirmed, unchanged, or new ones from the queue and the
 * ratings past the mark. A queued change leaves the queue as it is sealed, unless a later one replaced it meanwhile.
 */
export async function seal(db: UserDb): Promise<Sealed> {
  const waiting = await db.meta<Outgoing>(OUT_KEY);
  if (waiting?.batches.length) return { out: waiting, complete: false, missingOrigins: false };
  const state = await readState(db);
  const read = db.tx(['reviews', 'meta']);
  const keysRead = read.objectStore('meta').getAllKeys(prefix(PENDING), SEAL_MAX + 1);
  const valuesRead = read.objectStore('meta').getAll(prefix(PENDING), SEAL_MAX + 1);
  const reviewsRead = read.objectStore('reviews').getAll(IDBKeyRange.lowerBound(state.reviewMark, true), SEAL_MAX + 1);
  await done(read);
  const keys = keysRead.result as string[];
  const values = valuesRead.result as unknown[];
  const reviews = reviewsRead.result as ReviewRecord[];
  let complete = keys.length <= SEAL_MAX && reviews.length <= SEAL_MAX;
  let missingOrigins = false;

  const items: { change: ProgressChange; key?: string; raw?: unknown; review?: number }[] = [];
  const refused: { key: string; raw: unknown }[] = [];
  for (const [i, key] of keys.slice(0, SEAL_MAX).entries()) {
    const change = parseChange(values[i]);
    if (change) items.push({ change, key, raw: values[i] });
    else refused.push({ key, raw: values[i] });
  }
  // What each rating past the mark becomes: sent, or passed (from another phone, or refused by the checks)
  const passed = new Set<number>();
  let skipped = refused.length;
  for (const r of reviews.slice(0, SEAL_MAX)) {
    const id = r.id!;
    if (r.remote && id > state.fullUntil) {
      passed.add(id);
      continue;
    }
    const raw = reviewChange(r);
    if (!raw) {
      missingOrigins = true;
      complete = false;
      break;
    }
    const change = parseChange(raw);
    if (!change) {
      skipped++;
      passed.add(id);
      continue;
    }
    items.push({ change, review: id });
  }

  const batches: ProgressBatch[] = [];
  const sealed: typeof items = [];
  let changes: ProgressChange[] = [];
  let bytes = 2;
  for (const item of items) {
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
        break;
      }
    }
    changes.push(item.change);
    bytes += size;
    sealed.push(item);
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
    await done(write);
  } catch (err) {
    if (!other.sealed) throw err;
    return seal(db);
  }
  return { out, complete, missingOrigins };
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
  await done(tx);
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
    updateState(meta, (s) => ({ ...s, cursor: 0, cursorId: null, reviewMark: 0, fullUntil }));
  };
  await done(tx);
}

// ---------- Cards ----------

interface CardIncoming {
  reviews: ReviewChange[];
  undos: number[];
  hide: HideChange | null;
  /** Changes this phone made itself, queued with the merge (Undo of a rating that a merge moved) */
  own?: ProgressChange[];
}

const incomingFor = (map: Map<string, CardIncoming>, card: string): CardIncoming => {
  let entry = map.get(card);
  if (!entry) map.set(card, (entry = { reviews: [], undos: [], hide: null }));
  return entry;
};

interface CardRead {
  id: string;
  state: CardState | undefined;
  /** This phone's ratings of the card, oldest first */
  records: ReviewRecord[];
  /** When the card was last hidden or shown */
  shownAt: number | undefined;
  /** Times of the card's ratings undone so far */
  undone: Set<number>;
  /** False for a personal expression this phone does not have or deleted: its ratings stay, its state does not */
  owned: boolean;
}

interface CardPlan {
  remove: number[];
  add: ReviewRecord[];
  rewrite: ReviewRecord[];
  /** The card's new state, null to remove it, undefined to leave it */
  state: CardState | null | undefined;
  markers: [string, unknown][];
  own: ProgressChange[];
  firstChanged: boolean;
}

const byTime = (a: ReviewRecord, b: ReviewRecord) => a.at - b.at || (a.id ?? Infinity) - (b.id ?? Infinity);

async function readCards(db: UserDb, ids: readonly string[]): Promise<CardRead[]> {
  const tx = db.tx(['cards', 'reviews', 'meta', 'personal']);
  const cards = tx.objectStore('cards');
  const byCard = tx.objectStore('reviews').index('cardId');
  const meta = tx.objectStore('meta');
  const personal = tx.objectStore('personal');
  const reads = ids.map((id) => ({
    id,
    state: cards.get(id),
    records: byCard.getAll(id),
    shownAt: meta.get(SHOWN_AT + id),
    undone: meta.getAllKeys(prefix(`${UNDONE}${id}@`)),
    personal: id.startsWith('u-') ? personal.count(id) : null,
    deleted: id.startsWith('u-') ? meta.get(DELETED + id) : null
  }));
  await done(tx);
  return reads.map((r) => ({
    id: r.id,
    state: r.state.result as CardState | undefined,
    records: (r.records.result as ReviewRecord[]).sort(byTime),
    shownAt: r.shownAt.result as number | undefined,
    undone: new Set((r.undone.result as string[]).map((key) => Number(key.slice(key.lastIndexOf('@') + 1)))),
    owned: !r.personal || ((r.personal.result as number) > 0 && r.deleted?.result === undefined)
  }));
}

const firstOf = (records: readonly ReviewRecord[]): string => {
  const first = records[0];
  return first ? `${first.at}:${first.grade}:${hashOf(first.before)}` : '';
};

/**
 * What merging `incoming` into one card changes, or null for nothing. `derive` works the card's memory out from all
 * its ratings even when none came or went (the first round on a phone, and a personal expression that just arrived).
 */
async function planCard(
  read: CardRead,
  incoming: CardIncoming | undefined,
  derive: boolean,
  replay: Replay,
  now: number
): Promise<CardPlan | null> {
  const plan: CardPlan = {
    remove: [],
    add: [],
    rewrite: [],
    state: undefined,
    markers: [],
    own: [],
    firstChanged: false
  };
  const records = read.records;
  const firstBefore = firstOf(records);

  // A rating saved before sync gets its origin from the chain it was saved in: the memory it started from, and the
  // memory it gave, which the next rating started from (or the card holds, for the last)
  const withOrigin = new Set<ReviewRecord>();
  for (const [i, r] of records.entries()) {
    if (r.after && r.b !== undefined) continue;
    const next = records[i + 1];
    const kept = next ? next.before : read.state?.memory;
    const after =
      kept && kept.lastReviewAt?.getTime() === r.at ? kept : await replay(r.before, r.cardId, r.grade, r.at);
    records[i] = { ...r, after, b: hashOf(r.before) };
    withOrigin.add(records[i]!);
  }

  const undos = new Set(incoming?.undos ?? []);
  for (const at of undos) if (!read.undone.has(at)) plan.markers.push([`${UNDONE}${read.id}@${at}`, true]);
  const list = records.filter((r) => {
    if (!undos.has(r.at)) return true;
    plan.remove.push(r.id!);
    return false;
  });
  for (const change of incoming?.reviews ?? []) {
    if (undos.has(change.at) || read.undone.has(change.at)) continue;
    const i = list.findIndex((r) => r.at === change.at);
    const mine = list[i];
    if (mine) {
      // The same rating, or two with one time: every phone keeps the larger as JSON
      if (JSON.stringify(reviewChange(mine)) >= JSON.stringify(change)) continue;
      if (mine.id !== undefined) plan.remove.push(mine.id);
      list.splice(i, 1);
    }
    list.push(remoteRecord(change));
  }
  const setChanged = plan.remove.length > 0 || list.some((r) => r.id === undefined) || withOrigin.size > 0;

  let memory: MemoryState | null | undefined;
  if (setChanged || derive) {
    list.sort(byTime);
    let m: MemoryState | null = null;
    let hash = 0;
    for (const r of list) {
      const before: MemoryState | null = m;
      const beforeHash = hash;
      m = r.b === beforeHash && r.after ? r.after : await replay(before, r.cardId, r.grade, r.at);
      hash = hashOf(m);
      if (r.id === undefined) plan.add.push({ ...r, before });
      else if (withOrigin.has(r) || hashOf(r.before) !== beforeHash) plan.rewrite.push({ ...r, before });
    }
    // A card with memory and no rating left keeps its memory: progress is never dropped for lack of history
    memory = list.length ? m : (read.state?.memory ?? null);
    // Worked out from its ratings, a card's first rating always starts from no memory
    const first = list[0];
    plan.firstChanged = firstBefore !== (first ? `${first.at}:${first.grade}:0` : '');
  }

  const local = read.state;
  let hidden = local?.hidden ?? false;
  let hiddenAt = local?.hiddenAt;
  const hide = incoming?.hide;
  if (hide) {
    const localAt = read.shownAt ?? (local?.hidden ? (local.hiddenAt ?? local.updatedAt) : 0);
    if (hide.at > localAt || (hide.at === localAt && hide.hidden && !hidden)) {
      plan.markers.push([SHOWN_AT + read.id, hide.at]);
      hidden = hide.hidden;
      hiddenAt = hide.hidden ? hide.at : undefined;
    }
  }
  if (!read.owned) {
    if (local) plan.state = null;
  } else {
    const next = memory === undefined ? (local?.memory ?? null) : memory;
    if (hashOf(next) !== hashOf(local?.memory) || hidden !== (local?.hidden ?? false)) {
      if (next || hidden)
        plan.state = { id: read.id, memory: next, hidden, ...(hidden && hiddenAt ? { hiddenAt } : {}), updatedAt: now };
      else if (local) plan.state = null;
    }
  }
  plan.own = incoming?.own ?? [];
  const changes = plan.remove.length + plan.add.length + plan.rewrite.length + plan.markers.length + plan.own.length;
  return changes || plan.state !== undefined ? plan : null;
}

function writeCards(db: UserDb, reads: readonly CardRead[], plans: Map<string, CardPlan>): Promise<void> {
  const tx = db.tx(['cards', 'reviews', 'meta'], 'readwrite');
  const moved = { hit: false };
  const cards = tx.objectStore('cards');
  const reviews = tx.objectStore('reviews');
  const meta = tx.objectStore('meta');
  for (const read of reads) {
    const plan = plans.get(read.id);
    if (!plan) continue;
    // A rating, hide or Undo saved on this phone since the read: the card is read and merged again
    expectCard(tx, read.id, cardVersion(read.state), moved);
    for (const id of plan.remove) reviews.delete(id);
    for (const { id: _new, ...record } of plan.add) reviews.add(record);
    for (const record of plan.rewrite) reviews.put(record);
    if (plan.state === null) cards.delete(read.id);
    else if (plan.state) cards.put(plan.state);
    for (const [key, value] of plan.markers) meta.put(value, key);
    if (plan.own.length) queue(tx, ...plan.own);
  }
  return commit(tx, moved);
}

export interface CardsMerged {
  changed: Map<string, CardState | null>;
  firstAnswers: boolean;
}

/**
 * Merges what came in for these cards, CHUNK cards per transaction. A card that a rating on this phone changed
 * meanwhile is read and merged again.
 */
export async function mergeCards(
  db: UserDb,
  ids: readonly string[],
  incoming: Map<string, CardIncoming>,
  derive: (id: string) => boolean,
  replay: Replay,
  now: number,
  onChunk?: (merged: CardsMerged) => void
): Promise<CardsMerged> {
  const all: CardsMerged = { changed: new Map(), firstAnswers: false };
  for (let start = 0; start < ids.length; start += CHUNK) {
    const part = ids.slice(start, start + CHUNK);
    for (let attempt = 1; ; attempt++) {
      const reads = await readCards(db, part);
      const plans = new Map<string, CardPlan>();
      for (const read of reads) {
        const plan = await planCard(read, incoming.get(read.id), derive(read.id), replay, now);
        if (plan) plans.set(read.id, plan);
      }
      if (!plans.size) break;
      try {
        await writeCards(db, reads, plans);
      } catch (err) {
        if (err instanceof CardMoved && attempt < 4) continue;
        throw err;
      }
      const merged: CardsMerged = { changed: new Map(), firstAnswers: false };
      for (const [id, plan] of plans) {
        if (plan.state !== undefined) merged.changed.set(id, plan.state);
        if (plan.firstChanged) merged.firstAnswers = true;
      }
      for (const [id, state] of merged.changed) all.changed.set(id, state);
      all.firstAnswers ||= merged.firstAnswers;
      onChunk?.(merged);
      break;
    }
    if (start + CHUNK < ids.length) await pause();
  }
  return all;
}

/**
 * Undo of a rating after a merge changed its card: the rating leaves, the undo is queued, and the card's memory is
 * worked out again from the ratings left (decision 0115). Returns the card's new state.
 */
export async function undoMovedRating(
  db: UserDb,
  rating: { cardId: string; at: number },
  replay: Replay,
  now = Date.now()
): Promise<CardsMerged> {
  const undo: ProgressChange = { k: 'undo', card: rating.cardId, at: rating.at };
  const incoming = new Map([[rating.cardId, { reviews: [], undos: [rating.at], hide: null, own: [undo] }]]);
  return mergeCards(db, [rating.cardId], incoming, () => true, replay, now);
}

// ---------- Coming in ----------

async function mergePersonal(
  db: UserDb,
  changes: readonly PersonalChange[]
): Promise<{ saved: PersonalExpression[]; deleted: string[]; created: string[] }> {
  const result = { saved: [] as PersonalExpression[], deleted: [] as string[], created: [] as string[] };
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
      if (!local) result.created.push(change.id);
    };
  }
  await done(tx);
  return result;
}

async function mergeSnapshots(
  db: UserDb,
  changes: readonly SnapshotChange[],
  cursor: Pick<SyncState, 'cursor' | 'cursorId'>,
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
    cursor: cursor.cursor,
    cursorId: cursor.cursorId,
    skipped: s.skipped + refused,
    lastSyncedAt: now
  }));
  await done(tx);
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
  answer: Pick<ProgressSyncResponse, 'pull' | 'cursor' | 'cursorId'>,
  hooks: MergeHooks,
  replay: Replay,
  now: number
): Promise<Pulled> {
  const newer = answer.pull.findIndex((b) => b.v > PROGRESS_FORMAT);
  const usable: PulledBatch[] = newer < 0 ? answer.pull : answer.pull.slice(0, newer);
  const lastUsable = usable.at(-1);
  const cursor =
    newer < 0
      ? { cursor: answer.cursor, cursorId: answer.cursorId }
      : lastUsable
        ? { cursor: lastUsable.seq, cursorId: lastUsable.id }
        : null;

  const settings = new Map<SyncedSetting, SettingChange>();
  const personal = new Map<string, PersonalChange>();
  const snapshots = new Map<string, SnapshotChange>();
  const cards = new Map<string, CardIncoming>();
  let refused = 0;
  for (const batch of usable) {
    for (const raw of batch.changes) {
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
  const created = new Set(people.created);
  const ids = [...new Set([...cards.keys(), ...created])];
  const merged = await mergeCards(
    db,
    ids,
    cards,
    (id) => created.has(id),
    replay,
    now,
    (part) => {
      if (part.changed.size) hooks.cards(part.changed);
    }
  );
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
  await done(read);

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
    if (at !== -Infinity) changes.push(settingChange(key, value as never, at));
  }

  const write = db.tx(['meta'], 'readwrite');
  const out = write.objectStore('meta');
  for (const change of changes) queueIfLater(out, change);
  for (const [key, at] of registers) {
    const r = out.get(key);
    r.onsuccess = () => r.result === undefined && out.put(at, key);
  }
  out.put(1, SEEDED_KEY);
  await done(write);
}

/**
 * The first round on a phone, and the first after a backup is restored or the server lost batches: every rating
 * saved before sync gets its origin, every card's memory is worked out from its ratings as other phones will work it
 * out, and everything else is queued. Done in small transactions while the learner studies.
 */
export async function prepare(db: UserDb, hooks: MergeHooks, replay: Replay, now: number): Promise<void> {
  const ids = await ratedCards(db);
  const merged = await mergeCards(
    db,
    ids,
    new Map(),
    () => true,
    replay,
    now,
    (part) => {
      if (part.changed.size) hooks.cards(part.changed);
    }
  );
  await seedQueue(db);
  if (merged.firstAnswers) hooks.relevel();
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
  await done(tx);
}

// ---------- A round ----------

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
  replay: Replay,
  clock: () => number = Date.now
): Promise<Round> {
  if (!(await db.meta(SEEDED_KEY))) await prepare(db, hooks, replay, clock());
  await catchUpPersonal(db);
  const sealed = await seal(db);
  if (sealed.missingOrigins) await db.delete('meta', SEEDED_KEY);
  const state = await readState(db);
  const answer = await send({
    accountId,
    cursor: state.cursor,
    cursorId: state.cursorId,
    push: sealed.out?.batches ?? []
  });
  if (answer.reset) {
    await startOver(db);
    return { again: true, needsUpdate: false };
  }
  let again = sealed.missingOrigins;
  if (sealed.out) {
    const stored = new Set(answer.stored.map((s) => s.id));
    if (sealed.out.batches.every((b) => stored.has(b.id))) {
      await confirmSent(db, sealed.out);
      again ||= !sealed.complete;
    } else again = true;
  }
  const pulled = await applyPulled(db, answer, hooks, replay, clock());
  return { again: again || (answer.more && !pulled.needsUpdate), needsUpdate: pulled.needsUpdate };
}

// ---------- The learner's level ----------

/** Every rating, read in parts so no single read holds the page up */
export async function allReviews(db: UserDb): Promise<ReviewRecord[]> {
  const all: ReviewRecord[] = [];
  let after = 0;
  for (;;) {
    const part = (await req(
      db.tx(['reviews']).objectStore('reviews').getAll(IDBKeyRange.lowerBound(after, true), 2000)
    )) as ReviewRecord[];
    all.push(...part);
    const last = part.at(-1);
    if (!last || part.length < 2000) return all;
    after = last.id!;
    await pause();
  }
}

/** The level the whole history gives, as on every phone with the same ratings (decision 0082) */
export async function levelFromStore(db: UserDb, bandOf: (cardId: string) => Band | undefined): Promise<Level> {
  return levelFromHistory(await allReviews(db), bandOf);
}
