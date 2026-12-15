import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserDb, type ReviewRecord } from './db.ts';

afterEach(() => vi.restoreAllMocks());

describe('reading the whole history (decision 0114)', () => {
  it('gives every rating once and in order, in several reads so no single one holds the page up', async () => {
    const db = await UserDb.open('whole-history');
    const total = 1250;
    const tx = db.tx(['reviews'], 'readwrite');
    for (let i = 0; i < total; i++)
      tx.objectStore('reviews').add({
        cardId: `card-${i % 40}`,
        grade: 3,
        at: 1_700_000_000_000 + i * 1000,
        day: '2026-12-01',
        before: null,
        early: false,
        durationMs: 3000
      } satisfies ReviewRecord);
    await new Promise((resolve) => (tx.oncomplete = resolve));

    const reads = vi.spyOn(IDBObjectStore.prototype, 'getAll');
    const all = await db.allReviews();
    expect(all).toHaveLength(total);
    expect(all.map((r) => r.at)).toEqual(Array.from({ length: total }, (_, i) => 1_700_000_000_000 + i * 1000));
    expect(new Set(all.map((r) => r.id)).size).toBe(total);
    expect(reads.mock.calls.length, 'a thousand and more ratings take several reads').toBeGreaterThan(2);
    for (const [, count] of reads.mock.calls) expect(count).toBeLessThanOrEqual(500);
  });

  it('gives nothing for a phone without ratings', async () => {
    expect(await (await UserDb.open('no-history')).allReviews()).toEqual([]);
  });
});
