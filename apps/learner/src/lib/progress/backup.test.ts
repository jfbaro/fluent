import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../usage/usage.ts', () => ({ usage: { count: () => undefined } }));
const { applyBackup, createBackup, readBackup } = await import('./backup.ts');
import { UserDb, type CardState, type ReviewRecord } from '../storage/db.ts';
import { LEVEL_KEY } from '../study/level.ts';

const memory = (reviewedAt: string) => ({
  stability: 3,
  difficulty: 5,
  dueAt: new Date('2026-12-20T10:00:00Z'),
  lastReviewAt: new Date(reviewedAt),
  state: 2 as const,
  scheduleStatus: 'review',
  cardId: 'c1',
  reps: 2,
  lapses: 0,
  scheduledDays: 7,
  learningStep: 0
});

async function seed(account: string): Promise<UserDb> {
  const db = await UserDb.open(account);
  await db.put('cards', {
    id: 'c1',
    memory: memory('2026-12-10T10:00:00Z'),
    hidden: false,
    updatedAt: 1
  } satisfies CardState);
  await db.put('reviews', {
    cardId: 'c1',
    grade: 3,
    at: 1000,
    day: '2026-12-10',
    before: null,
    early: false,
    durationMs: 900
  } satisfies ReviewRecord);
  await db.put('personal', {
    id: 'u-1',
    term: 'move the needle',
    meaning: 'make a real difference',
    note: 'from a meeting',
    private: true,
    status: 'private',
    createdAt: 1,
    updatedAt: 1
  });
  await db.setMeta('settings', {
    appearance: 'night',
    gestures: { left: 'recalled', right: 'effortless', up: 'reallyHard', down: 'hide' }
  });
  return db;
}

describe('study backup', () => {
  it('making the file does not count as a backup; only a completed save does (R17)', async () => {
    const source = await seed('backup-date');
    await createBackup(source, 'acct');
    expect(await source.meta('lastBackupAt')).toBeUndefined();
  });

  it('round-trips cards, reviews, personal expressions and settings onto another phone (R1)', async () => {
    const source = await seed('backup-a');
    const { blob, filename } = await createBackup(source, 'acct');
    expect(filename).toMatch(/^fluent-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const preview = await readBackup(await blob.text(), 'acct');
    expect(preview).toMatchObject({ ok: true, cards: 1, reviews: 1, personal: 1 });

    const target = await UserDb.open('backup-b');
    if (!preview.ok) throw new Error('preview failed');
    await applyBackup(target, preview.file);
    const [card] = await target.all<CardState>('cards');
    expect(card?.memory?.dueAt).toBeInstanceOf(Date);
    expect(card?.memory?.lastReviewAt?.toISOString()).toBe('2026-12-10T10:00:00.000Z');
    expect(await target.all('reviews')).toHaveLength(1);
    expect(await target.all('personal')).toHaveLength(1);
    expect(await target.meta<{ appearance: string }>('settings')).toMatchObject({ appearance: 'night' });

    // Restoring the same file again adds nothing.
    await applyBackup(target, preview.file);
    expect(await target.all('reviews')).toHaveLength(1);
  });

  it('keeps this phone’s choices to save to the account and share usage statistics, whatever the file says (R138)', async () => {
    // The file was saved while both were on, the default; the phone then switched both off (decision 0184)
    const source = await seed('backup-choices-a');
    await source.setMeta('settings', { appearance: 'night', autoSync: true, shareUsage: true, newPerDay: 15 });
    const { blob } = await createBackup(source, 'acct');
    const preview = await readBackup(await blob.text(), 'acct');
    if (!preview.ok) throw new Error('preview failed');

    const phone = await UserDb.open('backup-choices-b');
    await phone.setMeta('settings', { appearance: 'day', autoSync: false, shareUsage: false, newPerDay: 10 });
    await applyBackup(phone, preview.file);
    expect(await phone.meta('settings')).toMatchObject({
      appearance: 'night',
      newPerDay: 15,
      autoSync: false,
      shareUsage: false
    });

    // A phone that never chose keeps its default, not the file's choice
    const fresh = await UserDb.open('backup-choices-c');
    const old = { ...preview.file, data: { ...preview.file.data, settings: { autoSync: false, shareUsage: false } } };
    await applyBackup(fresh, old);
    const kept = await fresh.meta<Record<string, unknown>>('settings');
    expect(kept).not.toHaveProperty('autoSync');
    expect(kept).not.toHaveProperty('shareUsage');
  });

  it('leaves the level to be worked out again from the merged ratings (decision 0082)', async () => {
    const source = await seed('backup-level-a');
    const { blob } = await createBackup(source, 'acct');
    const target = await UserDb.open('backup-level-b');
    await target.setMeta(LEVEL_KEY, { rating: 1200, cardsRated: 12, recalibrationRemaining: 0, lastCalibratedAt: 1 });
    const preview = await readBackup(await blob.text(), 'acct');
    if (!preview.ok) throw new Error('preview failed');
    await applyBackup(target, preview.file);
    expect(await target.meta(LEVEL_KEY)).toBeUndefined();
  });

  it('keeps the newer local memory of a card', async () => {
    const source = await seed('backup-c');
    const { blob } = await createBackup(source, 'acct');
    const target = await UserDb.open('backup-d');
    await target.put('cards', {
      id: 'c1',
      memory: memory('2026-12-11T10:00:00Z'),
      hidden: false,
      updatedAt: 2
    } satisfies CardState);
    const preview = await readBackup(await blob.text(), 'acct');
    if (!preview.ok) throw new Error('preview failed');
    await applyBackup(target, preview.file);
    const [card] = await target.all<CardState>('cards');
    expect(card?.memory?.lastReviewAt?.toISOString()).toBe('2026-12-11T10:00:00.000Z');
  });

  it('restores a file held in reactive state, all or nothing (R3)', async () => {
    const source = await seed('backup-e');
    const { blob } = await createBackup(source, 'acct');
    const preview = await readBackup(await blob.text(), 'acct');
    if (!preview.ok) throw new Error('preview failed');
    // Svelte state wraps objects in proxies, which IndexedDB cannot clone.
    const wrap = <T extends object>(o: T): T => new Proxy(o, {});
    const reactive = wrap({
      ...preview.file,
      data: wrap({
        ...preview.file.data,
        snapshots: wrap([...preview.file.data.snapshots]),
        personal: preview.file.data.personal.map(wrap)
      })
    });
    const target = await UserDb.open('backup-f');
    await applyBackup(target, reactive);
    expect(await target.all('personal')).toHaveLength(1);
    expect(await target.all('reviews')).toHaveLength(1);
  });

  it('names the file with the learner’s own date, not the UTC one (R7)', async () => {
    // The time zone Node uses for local dates; the learner app has no Node types, hence the cast
    const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
    const zone = env.TZ;
    env.TZ = 'America/Sao_Paulo';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.UTC(2026, 11, 13, 1, 0)); // 22:00 on 12 December in São Paulo
    try {
      const db = await seed('acct-date');
      const { filename } = await createBackup(db, 'acct-date');
      expect(filename).toBe('fluent-backup-2026-12-12.json');
    } finally {
      vi.useRealTimers();
      if (zone === undefined) delete env.TZ;
      else env.TZ = zone;
    }
  });

  it('refuses another account and any change to the file', async () => {
    const source = await seed('backup-e');
    const text = await (await createBackup(source, 'acct')).blob.text();
    expect(await readBackup(text, 'someone-else')).toEqual({ ok: false, reason: 'account' });
    expect(await readBackup(text.replace('move the needle', 'move the noodle'), 'acct')).toEqual({
      ok: false,
      reason: 'invalid'
    });
    expect(await readBackup('not json', 'acct')).toEqual({ ok: false, reason: 'invalid' });
  });
});
