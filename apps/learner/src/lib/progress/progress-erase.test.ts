import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { UserDb, type ReviewRecord } from '../storage/db.ts';
import { LEVEL_KEY } from '../study/level.ts';
import { KEPT_META, eraseCopy } from './progress-erase.ts';
import { OUT_KEY, SEEDED_KEY, STATE_KEY } from './progress-log.ts';

vi.mock('../usage/usage.ts', () => ({ usage: { count: () => undefined } }));
const { AVATAR_PHOTO_KEY } = await import('../avatar-photo.ts');
const { SIGN_IN_CHECKED_KEY } = await import('../sign-in/sign-in-check.ts');
const { LAST_BACKUP_KEY, OFFERED_KEY } = await import('./backup-offer.ts');

let accounts = 0;
const AT = Date.parse('2026-12-20T09:00:00Z');

/** Every key left in the meta store, sorted */
async function metaKeys(db: UserDb): Promise<string[]> {
  const keys = db.tx(['meta']).objectStore('meta').getAllKeys();
  await new Promise((done) => (keys.onsuccess = done));
  return keys.result.map(String).sort();
}

/** A phone that studied: a rating, a card's schedule, an expression, a Progress estimate, the plan and the sync log */
async function studied(): Promise<UserDb> {
  const db = await UserDb.open(`progress-erase-${++accounts}`);
  const at = AT;
  await db.put('reviews', {
    cardId: 'a.1',
    grade: 3,
    at,
    day: '2026-12-20',
    before: null,
    early: false,
    durationMs: 4000
  } satisfies ReviewRecord);
  await db.put('cards', { id: 'b.7', hidden: true });
  await db.put('personal', { id: 'u-1', term: 'move the needle', meaning: 'make a real difference' });
  await db.put('snapshots', { day: '2026-12-20', estimate: 120, studied: 3, at });
  await db.setMeta('settings', { retention: 0.85, listenStarted: true, syncAt: { retention: at } });
  await db.setMeta(AVATAR_PHOTO_KEY, 'data:image/webp;base64,AA');
  await db.setMeta(LAST_BACKUP_KEY, at);
  await db.setMeta(OFFERED_KEY, at);
  await db.setMeta(SIGN_IN_CHECKED_KEY, at);
  await db.setMeta('invitationInfo', { mode: 'members', available: 2, earned: 2 });
  await db.setMeta('invitationShown', 2);
  await db.setMeta('plan', { day: '2026-12-20', cards: ['a.1'] });
  await db.setMeta(LEVEL_KEY, { band: 'b2' });
  await db.setMeta('smartForecast', { day: '2026-12-20' });
  await db.setMeta(STATE_KEY, { cursor: 4, cursorId: 'x', erased: null });
  await db.setMeta(OUT_KEY, { batches: [] });
  await db.setMeta(SEEDED_KEY, true);
  return db;
}

describe('a phone erases its copy after a Reset progress (decision 0402)', () => {
  it('keeps exactly the meta keys their modules name', () => {
    expect([...KEPT_META].sort()).toEqual(
      [
        'settings',
        AVATAR_PHOTO_KEY,
        LAST_BACKUP_KEY,
        OFFERED_KEY,
        SIGN_IN_CHECKED_KEY,
        'invitationInfo',
        'invitationShown'
      ].sort()
    );
  });

  it('erases study and its bookkeeping, keeps the preferences, photo, backup dates and invitations', async () => {
    const db = await studied();
    expect(await eraseCopy(db, 'reset-1')).toBe(true);
    for (const store of ['cards', 'reviews', 'personal', 'outbox', 'snapshots'] as const)
      expect(await db.all(store), store).toEqual([]);
    expect(await metaKeys(db)).toEqual([...KEPT_META, STATE_KEY].sort());
    expect(await db.meta(STATE_KEY)).toEqual({ erased: 'reset-1' });
    // Listen opens again only once there are misses to play, as for someone new
    expect(await db.meta('settings')).toEqual({ retention: 0.85, listenStarted: false, syncAt: { retention: AT } });
    expect(await db.meta(AVATAR_PHOTO_KEY)).toBe('data:image/webp;base64,AA');
  });

  it('erases once for each reset, and tells when there was nothing to erase', async () => {
    const db = await studied();
    expect(await eraseCopy(db, 'reset-1')).toBe(true);
    await db.put('reviews', {
      cardId: 'c:3',
      grade: 4,
      at: Date.parse('2026-12-20T10:00:00Z'),
      day: '2026-12-20',
      before: null,
      early: false,
      durationMs: 3000
    } satisfies ReviewRecord);
    // The same reset again leaves what was studied after it
    expect(await eraseCopy(db, 'reset-1')).toBe(false);
    expect(await db.all('reviews')).toHaveLength(1);
    // A new reset erases it
    expect(await eraseCopy(db, 'reset-2')).toBe(true);
    expect(await db.all('reviews')).toEqual([]);
    // A phone with nothing on it erases nothing the learner would miss
    const empty = await UserDb.open(`progress-erase-${++accounts}`);
    expect(await eraseCopy(empty, 'reset-2')).toBe(false);
    expect(await empty.meta(STATE_KEY)).toEqual({ erased: 'reset-2' });
  });
});
