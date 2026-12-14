/**
 * The writes of a rating, a hide, a show, an Undo, the day's Progress estimate and a personal expression. Each is one
 * IndexedDB transaction that also queues the change for progress sync (decision 0114). The writes to a card refuse
 * to write over a card that changed since the caller read it: a merge of another phone's progress may land between
 * the two (decision 0115). The caller then reads the card again and decides again.
 */
import {
  done,
  type CardState,
  type OutboxRecord,
  type PersonalExpression,
  type ReviewRecord,
  type Snapshot,
  type UserDb
} from './db.ts';
import { LEVEL_KEY, type Level } from './level.ts';
import {
  cardVersion,
  personalChange,
  personalQueued,
  queue,
  queueDeleted,
  queueShown,
  queueUndone,
  snapshotChange
} from './progress-log.ts';

/** The card changed since the caller read it */
export class CardMoved extends Error {}

/** Aborts the transaction when the stored card is no longer the version the caller read */
export function expectCard(tx: IDBTransaction, id: string, version: string, moved: { hit: boolean }): void {
  const check = tx.objectStore('cards').get(id);
  check.onsuccess = () => {
    if (cardVersion(check.result as CardState | undefined) === version) return;
    moved.hit = true;
    tx.abort();
  };
}

/** Waits for the transaction, turning an abort by expectCard into CardMoved */
export async function commit(tx: IDBTransaction, moved: { hit: boolean }): Promise<void> {
  try {
    await done(tx);
  } catch (err) {
    throw moved.hit ? new CardMoved() : err;
  }
}

/** A rating: the card's new state, the review and the level. Returns the review's id. */
export async function saveRating(
  db: UserDb,
  before: CardState | undefined,
  after: CardState,
  record: ReviewRecord,
  level: Level | null
): Promise<number> {
  const tx = db.tx(['cards', 'reviews', 'meta'], 'readwrite');
  const moved = { hit: false };
  expectCard(tx, after.id, cardVersion(before), moved);
  tx.objectStore('cards').put(after);
  const key = tx.objectStore('reviews').add(record);
  if (level) tx.objectStore('meta').put(level, LEVEL_KEY);
  await commit(tx, moved);
  return key.result as number;
}

/**
 * A card's state replaced by `next`, or removed when `next` is null, over the version `expected` the caller read.
 * `shown` queues the card's visibility, hidden or not, with the time of the change.
 */
export async function saveCard(
  db: UserDb,
  id: string,
  expected: string,
  next: CardState | null,
  shown: { hidden: boolean; at: number }
): Promise<void> {
  const tx = db.tx(['cards', 'meta'], 'readwrite');
  const moved = { hit: false };
  expectCard(tx, id, expected, moved);
  if (next) tx.objectStore('cards').put(next);
  else tx.objectStore('cards').delete(id);
  queueShown(tx, id, shown.hidden, shown.at);
  await commit(tx, moved);
}

/**
 * Undo of a rating, over the card state the rating wrote (`expected`): the card goes back to `restore` (removed when
 * the card had none), the review is deleted and the undo is queued, so the rating counts on no phone.
 */
export async function saveUndoRating(
  db: UserDb,
  review: { id: number; cardId: string; at: number },
  expected: string,
  restore: CardState | undefined,
  level: Level | null
): Promise<void> {
  const tx = db.tx(['cards', 'reviews', 'meta'], 'readwrite');
  const moved = { hit: false };
  expectCard(tx, review.cardId, expected, moved);
  if (restore) tx.objectStore('cards').put(restore);
  else tx.objectStore('cards').delete(review.cardId);
  tx.objectStore('reviews').delete(review.id);
  if (level) tx.objectStore('meta').put(level, LEVEL_KEY);
  queueUndone(tx, review.cardId, review.at);
  await commit(tx, moved);
}

/** Today's recall estimate for Progress, with its time: the latest of a day wins across phones */
export async function saveSnapshot(db: UserDb, snapshot: Required<Snapshot>): Promise<void> {
  const tx = db.tx(['snapshots', 'meta'], 'readwrite');
  tx.objectStore('snapshots').put(snapshot);
  queue(tx, snapshotChange(snapshot));
  await done(tx);
}

/** A personal expression saved, new or changed, and queued; `outbox` also sends it to the editor */
export async function savePersonal(
  db: UserDb,
  record: PersonalExpression,
  outbox?: OutboxRecord
): Promise<PersonalExpression> {
  const saved = personalQueued(record);
  const tx = db.tx(['personal', 'outbox', 'meta'], 'readwrite');
  tx.objectStore('personal').put(saved);
  if (outbox) tx.objectStore('outbox').put(outbox);
  queue(tx, personalChange(saved));
  await done(tx);
  return saved;
}

/** A personal expression deleted at `at`, with its card state and anything waiting for the editor, on every phone */
export async function removePersonal(db: UserDb, id: string, at: number): Promise<void> {
  const tx = db.tx(['personal', 'outbox', 'cards', 'meta'], 'readwrite');
  tx.objectStore('personal').delete(id);
  tx.objectStore('outbox').delete(id);
  tx.objectStore('cards').delete(id);
  queueDeleted(tx, id, at);
  await done(tx);
}
