import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyDay } from '@fluent/shared/usage';
import { UserDb, type ReviewRecord } from '../storage/db.ts';
import { APPEARANCE_KEY, pendingPrefsKey } from '../storage/local-prefs.ts';
import { LEVEL_KEY } from '../study/level.ts';
import { addDelta, records } from '../usage/usage-store.ts';
import { eraseCopy } from './progress-erase.ts';
import { OUT_KEY, SEEDED_KEY, STATE_KEY } from './progress-log.ts';

const STAGING = 'staging.fluent.barolab.dev';
const AT = Date.parse('2026-12-20T09:00:00Z');
const STORES = ['cards', 'reviews', 'personal', 'outbox', 'snapshots'] as const;
let accounts = 0;

const review = (cardId: string, at: number): ReviewRecord => ({
  cardId,
  grade: 3,
  at,
  day: '2026-12-20',
  before: null,
  early: false,
  durationMs: 4000
});

/** Every key left in the meta store */
async function metaKeys(db: UserDb): Promise<string[]> {
  const keys = db.tx(['meta']).objectStore('meta').getAllKeys();
  await new Promise((done) => (keys.onsuccess = done));
  return keys.result.map(String);
}

/** A phone in use: study, choices, an expression, what waits to be saved and what it has already been shown */
async function used(): Promise<{ db: UserDb; account: string }> {
  const account = `starts-as-new-${++accounts}`;
  const db = await UserDb.open(account);
  await db.put('reviews', review('a.1', AT));
  await db.put('cards', { id: 'b.7', hidden: true });
  await db.put('personal', { id: 'u-1', term: 'move the needle', meaning: 'make a real difference' });
  await db.put('snapshots', { day: '2026-12-20', estimate: 120, studied: 3, at: AT });
  await db.setMeta('settings', {
    choicesMade: true,
    listenIntroHeard: true,
    retention: 0.85,
    syncAt: { retention: AT }
  });
  await db.setMeta('avatarPhoto', 'data:image/webp;base64,AA');
  await db.setMeta('plan', { day: '2026-12-20', cards: ['a.1'] });
  await db.setMeta(LEVEL_KEY, { band: 'b2' });
  await db.setMeta(STATE_KEY, { cursor: 4, cursorId: 'x', erased: null });
  await db.setMeta(OUT_KEY, { batches: [] });
  await db.setMeta(SEEDED_KEY, true);
  await addDelta(account, emptyDay('2026-12-20'));
  localStorage.setItem(pendingPrefsKey(db), JSON.stringify({ choicesMade: true }));
  localStorage.setItem(APPEARANCE_KEY, 'night');
  localStorage.setItem(
    'fluent.prompts',
    JSON.stringify({
      gestureDemoShown: true,
      shareInvited: true,
      installSnoozes: 3,
      installed: true,
      reminders: 'daily'
    })
  );
  return { db, account };
}

describe('a phone whose account starts as new (decision 0402)', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key)
    });
  });

  it('forgets study, choices and what it has shown once, and remembers only the request', async () => {
    const { db, account } = await used();
    expect(await eraseCopy(db, account, 'request-1', STAGING)).toBe(true);
    for (const store of STORES) expect(await db.all(store), store).toEqual([]);
    expect(await metaKeys(db)).toEqual([STATE_KEY]);
    expect(await db.meta(STATE_KEY)).toEqual({ erased: 'request-1' });
    expect(await records(account)).toEqual([]);
    expect(localStorage.getItem(pendingPrefsKey(db))).toBeNull();
    expect(localStorage.getItem(APPEARANCE_KEY)).toBeNull();
    // The hand, the note and the invitation show again; that Fluent is installed and reminds is still true
    expect(JSON.parse(localStorage.getItem('fluent.prompts')!)).toMatchObject({
      gestureDemoShown: false,
      shareInvited: false,
      installSnoozes: 0,
      installed: true,
      reminders: 'daily'
    });
  });

  it('empties the copy once for each request, so what is studied after it stays', async () => {
    const { db, account } = await used();
    expect(await eraseCopy(db, account, 'request-1', STAGING)).toBe(true);
    await db.put('reviews', review('c:3', AT + 1000));
    expect(await eraseCopy(db, account, 'request-1', STAGING)).toBe(false);
    expect(await db.all('reviews')).toHaveLength(1);
    expect(await eraseCopy(db, account, 'request-2', STAGING)).toBe(true);
    expect(await db.all('reviews')).toEqual([]);
  });

  it('never empties a phone in production, whatever the server answers', async () => {
    const { db, account } = await used();
    for (const host of ['fluent.barolab.dev', 'fluent.jfbaro.workers.dev'])
      await expect(eraseCopy(db, account, 'request-1', host), host).rejects.toThrow('staging only');
    expect(await db.all('reviews')).toHaveLength(1);
    expect(await db.meta('settings')).toMatchObject({ choicesMade: true });
    expect(localStorage.getItem(APPEARANCE_KEY)).toBe('night');
  });
});
