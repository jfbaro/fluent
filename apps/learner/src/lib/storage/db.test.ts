import 'fake-indexeddb/auto';
import { LOCAL_DATA_SCHEMA } from '@fluent/shared/release';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { legacyLibrary } from '../../../../../tests/support/legacy-library.ts';
import { UserDb, type ReviewRecord } from './db.ts';
import { requestResult } from './idb.ts';

afterEach(() => vi.restoreAllMocks());

describe('account database upgrades', () => {
  it('keeps the private expression, its rating and the next review key across an upgrade and a restart', async () => {
    const { expression, rating } = await legacyLibrary('old-library');
    const db = await UserDb.open('old-library');
    expect(await db.all('personal')).toEqual([expression]);
    expect(await db.reviewsOn(rating.day)).toEqual([rating]);
    expect(await db.meta('settings')).toEqual({ autoSync: false });
    expect(db.db.version).toBe(2);
    expect(LOCAL_DATA_SCHEMA.readMax).toBeGreaterThanOrEqual(db.db.version);
    expect(db.db.objectStoreNames.contains('mine')).toBe(false);
    const { id, ...review } = rating;
    await db.put('reviews', { ...review, at: rating.at + 1 });
    db.close();

    const reopened = await UserDb.open('old-library');
    expect(await reopened.all('personal')).toEqual([expression]);
    expect(await reopened.allReviews()).toEqual([rating, { ...rating, id: id + 1, at: rating.at + 1 }]);
    reopened.close();
  });

  it('keeps a library already using personal readable by releases that request version 1', async () => {
    const db = await UserDb.open('current-library');
    expect(db.db.version).toBe(LOCAL_DATA_SCHEMA.write);
    await db.put('personal', { id: 'u-current', note: 'keep this' });
    db.close();
    const next = await UserDb.open('current-library');
    expect(await next.count('personal')).toBe(1);
    next.close();
    const previous = await requestResult(indexedDB.open('fluent-user-current-library', 1));
    expect(await requestResult(previous.transaction('personal').objectStore('personal').getAll())).toEqual([
      { id: 'u-current', note: 'keep this' }
    ]);
    previous.close();
  });

  it('refuses a newer library outside the advertised range', async () => {
    const future = await requestResult(indexedDB.open('fluent-user-future', LOCAL_DATA_SCHEMA.readMax + 1));
    future.close();
    await expect(UserDb.open('future')).rejects.toMatchObject({ name: 'VersionError' });
  });

  it('leaves the old library intact if another tab blocks the upgrade, then upgrades on retry', async () => {
    const { name, expression, rating } = await legacyLibrary('blocked-library');
    const otherTab = await requestResult(indexedDB.open(name, 1));
    try {
      await expect(UserDb.open('blocked-library')).rejects.toMatchObject({ name: 'BlockedError' });
    } finally {
      otherTab.close();
    }
    const original = await requestResult(indexedDB.open(name, 1));
    expect(await requestResult(original.transaction('mine').objectStore('mine').getAll())).toEqual([expression]);
    original.close();
    const retried = await UserDb.open('blocked-library');
    expect(await retried.all('personal')).toEqual([expression]);
    expect(await retried.allReviews()).toEqual([rating]);
    retried.close();
  });
});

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
