import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserDb, type MemoryState, type ReviewRecord } from '../storage/db.ts';
import { saveRating, saveUndoRating, saveVisibility } from './study-writes.ts';

afterEach(() => vi.restoreAllMocks());

const AT = 1_700_000_000_000;

const memory = (cardId: string): MemoryState => ({
  stability: 2,
  difficulty: 5,
  dueAt: new Date(AT + 2 * 86_400_000),
  lastReviewAt: new Date(AT),
  state: 2,
  scheduleStatus: 'review',
  cardId,
  reps: 1,
  lapses: 0,
  scheduledDays: 2,
  learningStep: 0
});

const rating = (cardId: string, at: number): ReviewRecord & { after: MemoryState } => ({
  cardId,
  grade: 3,
  at,
  day: '2026-12-01',
  before: null,
  early: false,
  durationMs: 3000,
  after: memory(cardId)
});

/** A full phone: every write is refused at once, as put and add do in the browsers that throw the quota error */
function fillThePhone(): void {
  const refuse = (): never => {
    throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
  };
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(refuse);
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(refuse);
}

/** What the phone holds: the cards, the ratings and what waits to go to the account */
async function stored(db: UserDb) {
  return {
    cards: await db.all('cards'),
    reviews: await db.allReviews(),
    meta: (await db.all('meta')).length
  };
}

describe('the writes of a rating, a hide and an Undo (decision 0114)', () => {
  it.each([
    [
      'a rating',
      (db: UserDb) => saveRating(db, rating('seed', AT + 5000), null),
      (db: UserDb) => saveRating(db, rating('card-a', AT), null)
    ],
    [
      'a hide',
      (db: UserDb) => saveVisibility(db, 'card-a', true, AT + 5000),
      (db: UserDb) => saveRating(db, rating('card-a', AT), null)
    ],
    [
      'an Undo',
      (db: UserDb) => saveUndoRating(db, { cardId: 'card-a', at: AT }, null, null),
      (db: UserDb) => saveRating(db, rating('card-a', AT), null)
    ]
  ])(
    'a full phone that refuses %s says so with its own error, and nothing of it is half saved (R133)',
    async (_name, attempt, earlier) => {
      const db = await UserDb.open(`full-phone-${_name}`);
      await earlier(db);
      const before = await stored(db);
      expect(before.reviews).toHaveLength(1);

      fillThePhone();
      await expect(attempt(db)).rejects.toMatchObject({ name: 'QuotaExceededError' });
      vi.restoreAllMocks();

      // The transaction was aborted as a whole: what the phone held is what it holds
      expect(await stored(db)).toEqual(before);
      // And the phone writes again once there is room
      await attempt(db);
      expect(await stored(db)).not.toEqual(before);
    }
  );
});
