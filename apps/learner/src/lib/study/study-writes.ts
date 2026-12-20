/**
 * The writes of a rating, a hide, a show, an Undo, the day's Progress estimate and a personal expression. Each is one
 * IndexedDB transaction that reads the card it changes, writes it and queues the change for progress sync (decision
 * 0114). A merge of another phone's progress (decision 0115) is a transaction too, so it lands wholly before or after
 * one of these, never in between, and nothing has to be checked or tried again.
 */
import { transactionDone } from '../storage/idb.ts';
import {
  type CardState,
  type MemoryState,
  type OutboxRecord,
  type PersonalExpression,
  type ReviewRecord,
  type Snapshot,
  type UserDb
} from '../storage/db.ts';
import { LEVEL_KEY, type Level } from './level.ts';
import {
  SHOWN_AT,
  changeAt,
  latestRating,
  personalChange,
  personalQueued,
  queue,
  queueDeleted,
  queueShown,
  queueUndone,
  readDeleted,
  snapshotChange,
  wasDeleted
} from '../progress/progress-log.ts';

/**
 * A card as saved: removed when it has neither a memory nor a hide to keep, and when its personal expression was
 * deleted, here or on another phone, even while the card was still on screen (R272). `deleted` is readDeleted's.
 */
function putCard(cards: IDBObjectStore, card: CardState, deleted: IDBRequest | null): CardState | undefined {
  if ((card.memory || card.hidden) && !wasDeleted(deleted)) {
    cards.put(card);
    return card;
  }
  cards.delete(card.id);
  return undefined;
}

/**
 * The writes of a transaction that depend on what a read finds: they run when the read answers, inside the same
 * transaction. A write the phone refuses at once (a full phone, in the browsers that throw from put) aborts the whole
 * transaction, so nothing is half saved, and the caller gets that error itself, as for a write made straight away: it
 * is reported under its own name and the rating is kept to try again (decision 0116), not lost as an uncaught
 * exception in an event handler.
 */
async function afterRead(tx: IDBTransaction, read: IDBRequest, write: () => void): Promise<void> {
  const refusal: { error?: unknown; refused?: boolean } = {};
  read.onsuccess = () => {
    try {
      write();
    } catch (error) {
      refusal.error = error;
      refusal.refused = true;
      tx.abort();
    }
  };
  try {
    await transactionDone(tx);
  } catch (error) {
    throw refusal.refused ? refusal.error : error;
  }
}

export interface SavedRating {
  id: number;
  /** The rating's time: later than every rating of the card already saved, even another phone's */
  at: number;
  /** None when the card's personal expression was deleted meanwhile: the rating is kept, the card is not */
  card: CardState | undefined;
}

/**
 * A rating: the review, the card's memory after it and the learner's level. The card's schedule is always its latest
 * rating's (decision 0115), so a rating that would land before one already saved (another phone's clock runs ahead)
 * is saved just after it.
 */
export async function saveRating(
  db: UserDb,
  record: ReviewRecord & { after: MemoryState },
  level: Level | null
): Promise<SavedRating> {
  const tx = db.tx(['cards', 'reviews', 'meta'], 'readwrite');
  const cards = tx.objectStore('cards');
  const reviews = tx.objectStore('reviews');
  const stored = cards.get(record.cardId);
  const deleted = readDeleted(tx.objectStore('meta'), record.cardId);
  const ratings = reviews.index('cardId').getAll(record.cardId);
  const saved = {} as SavedRating;
  await afterRead(tx, ratings, () => {
    const last = latestRating(ratings.result as ReviewRecord[]);
    saved.at = Math.max(record.at, (last?.at ?? 0) + 1);
    const now = stored.result as CardState | undefined;
    saved.card = putCard(
      cards,
      {
        id: record.cardId,
        memory: record.after,
        hidden: now?.hidden ?? false,
        ...(now?.hidden && now.hiddenAt ? { hiddenAt: now.hiddenAt } : {}),
        updatedAt: saved.at
      },
      deleted
    );
    const key = reviews.add({ ...record, at: saved.at });
    key.onsuccess = () => (saved.id = key.result as number);
    if (level) tx.objectStore('meta').put(level, LEVEL_KEY);
  });
  return saved;
}

/**
 * A card hidden, or shown again, at `at` or just after the time of the card's latest hide or show, and queued
 * (R391). Returns the card as saved.
 */
export async function saveVisibility(
  db: UserDb,
  id: string,
  hidden: boolean,
  at: number
): Promise<CardState | undefined> {
  const tx = db.tx(['cards', 'meta'], 'readwrite');
  const cards = tx.objectStore('cards');
  const deleted = readDeleted(tx.objectStore('meta'), id);
  const shownAt = tx.objectStore('meta').get(SHOWN_AT + id);
  const stored = cards.get(id);
  let card: CardState | undefined;
  await afterRead(tx, stored, () => {
    const now = stored.result as CardState | undefined;
    const held = (shownAt.result as number | undefined) ?? (now?.hidden ? (now.hiddenAt ?? now.updatedAt) : undefined);
    const savedAt = changeAt(at, held);
    const memory = now?.memory ?? null;
    card = putCard(
      cards,
      { id, memory, hidden, ...(hidden ? { hiddenAt: savedAt } : {}), updatedAt: savedAt },
      deleted
    );
    queueShown(tx, id, hidden, savedAt);
  });
  return card;
}

/**
 * Undo of the card's rating given at `at`: the review is deleted and the undo queued, so the rating counts on no
 * phone, and the card takes the memory of its latest rating left (decision 0115). `before` is the memory the rating
 * started from, for a rating left from before sync, which has no memory of its own yet. `level` puts the learner's
 * level back. Returns the card as saved.
 */
export async function saveUndoRating(
  db: UserDb,
  rating: { cardId: string; at: number },
  before: MemoryState | null,
  level: Level | null
): Promise<CardState | undefined> {
  const tx = db.tx(['cards', 'reviews', 'meta'], 'readwrite');
  const cards = tx.objectStore('cards');
  const reviews = tx.objectStore('reviews');
  const stored = cards.get(rating.cardId);
  const deleted = readDeleted(tx.objectStore('meta'), rating.cardId);
  const ratings = reviews.index('cardId').getAll(rating.cardId);
  let card: CardState | undefined;
  await afterRead(tx, ratings, () => {
    const all = ratings.result as ReviewRecord[];
    for (const r of all) if (r.at === rating.at) reviews.delete(r.id!);
    const last = latestRating(all.filter((r) => r.at !== rating.at));
    const now = stored.result as CardState | undefined;
    const hidden = now?.hidden ?? false;
    card = putCard(
      cards,
      {
        id: rating.cardId,
        memory: last ? (last.after ?? before) : null,
        hidden,
        ...(hidden && now?.hiddenAt ? { hiddenAt: now.hiddenAt } : {}),
        updatedAt: Date.now()
      },
      deleted
    );
    if (level) tx.objectStore('meta').put(level, LEVEL_KEY);
    queueUndone(tx, rating.cardId, rating.at);
  });
  return card;
}

/**
 * Today's recall estimate for Progress, with its time: the latest of a day wins across phones, so it is saved after
 * the day's estimate already held (R391). Returns the estimate as saved.
 */
export async function saveSnapshot(db: UserDb, snapshot: Required<Snapshot>): Promise<Required<Snapshot>> {
  const tx = db.tx(['snapshots', 'meta'], 'readwrite');
  const snapshots = tx.objectStore('snapshots');
  const held = snapshots.get(snapshot.day);
  const saved = { ...snapshot };
  await afterRead(tx, held, () => {
    saved.at = changeAt(snapshot.at, (held.result as Snapshot | undefined)?.at);
    snapshots.put(saved);
    queue(tx, snapshotChange(saved));
  });
  return saved;
}

/**
 * A personal expression saved, new or changed, and queued, after the time of the version already held (R391);
 * `outbox` also sends it to the editor. Returns it as saved.
 */
export async function savePersonal(
  db: UserDb,
  record: PersonalExpression,
  outbox?: OutboxRecord
): Promise<PersonalExpression> {
  const tx = db.tx(['personal', 'outbox', 'meta'], 'readwrite');
  const personal = tx.objectStore('personal');
  const held = personal.get(record.id);
  let saved = personalQueued(record);
  await afterRead(tx, held, () => {
    const updatedAt = changeAt(record.updatedAt, (held.result as PersonalExpression | undefined)?.updatedAt);
    saved = personalQueued({ ...record, updatedAt });
    personal.put(saved);
    if (outbox) tx.objectStore('outbox').put(outbox);
    queue(tx, personalChange(saved));
  });
  return saved;
}

/** A personal expression deleted at `at`, with its card state and anything waiting for the editor, on every phone */
export async function removePersonal(db: UserDb, id: string, at: number): Promise<void> {
  const tx = db.tx(['personal', 'outbox', 'cards', 'meta'], 'readwrite');
  tx.objectStore('personal').delete(id);
  tx.objectStore('outbox').delete(id);
  tx.objectStore('cards').delete(id);
  queueDeleted(tx, id, at);
  await transactionDone(tx);
}
