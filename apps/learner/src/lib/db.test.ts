import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { done, UserDb, type ReviewRecord } from './db.ts';

const review = (day: string, cardId: string): ReviewRecord => ({
  day,
  cardId,
  grade: 3,
  at: 1,
  before: null,
  early: false,
  durationMs: 100
});

describe('indexed study history', () => {
  it('returns exactly the requested study day in the same order as filtering all reviews', async () => {
    const db = await UserDb.open('indexed-history');
    try {
      const tx = db.tx(['reviews'], 'readwrite');
      const completed = done(tx);
      const store = tx.objectStore('reviews');
      for (let i = 0; i < 1000; i++) store.add(review('2026-12-12', 'old-' + i));
      store.add(review('2026-12-13', 'a'));
      store.add(review('2026-12-14', 'tomorrow'));
      store.add(review('2026-12-13', 'b'));
      await completed;
      const expected = (await db.all<ReviewRecord>('reviews')).filter((r) => r.day === '2026-12-13');
      const fullScan = vi.spyOn(IDBObjectStore.prototype, 'getAll');
      try {
        expect(await db.reviewsOn('2026-12-13')).toEqual(expected);
        expect(expected.map((r) => r.cardId)).toEqual(['a', 'b']);
        expect(await db.reviewsOn('2026-12-15')).toEqual([]);
        expect(fullScan).not.toHaveBeenCalled();
      } finally {
        fullScan.mockRestore();
      }
    } finally {
      db.close();
    }
  });

  it('does not read reviews belonging to another account', async () => {
    const first = await UserDb.open('indexed-first');
    const second = await UserDb.open('indexed-second');
    try {
      await first.put('reviews', review('2026-12-13', 'private'));
      expect(await second.reviewsOn('2026-12-13')).toEqual([]);
    } finally {
      first.close();
      second.close();
    }
  });
});
