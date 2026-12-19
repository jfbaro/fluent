import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { UserDb, type ReviewRecord } from '../storage/db.ts';

vi.mock('../usage/usage.ts', () => ({ usage: { count: () => undefined } }));
const {
  BACKUP_OFFER_GAP_MS,
  BACKUP_OFFER_STUDY_DAYS,
  BACKUP_OFFER_SYNCED_MS,
  LAST_BACKUP_KEY,
  backupOfferDue,
  markBackupOffered
} = await import('./backup-offer.ts');
const { STATE_KEY } = await import('./progress-log.ts');

const DAY_MS = 86_400_000;
const NOW = Date.parse('2026-12-14T12:00:00');

let accounts = 0;
/** A learner who rated a card on each of `days` days, the last one today */
async function learner(days: number): Promise<UserDb> {
  const db = await UserDb.open(`backup-offer-${++accounts}`);
  for (let i = days - 1; i >= 0; i--) {
    const at = NOW - i * DAY_MS;
    const day = new Date(at).toLocaleDateString('sv');
    for (const cardId of ['a', 'b'])
      await db.put('reviews', {
        cardId,
        grade: 3,
        at,
        day,
        before: null,
        early: false,
        durationMs: 4000
      } satisfies ReviewRecord);
  }
  return db;
}

describe('the backup offer on All done (decision 0089)', () => {
  it('waits for two weeks of study days without a backup', async () => {
    expect(await backupOfferDue(await learner(BACKUP_OFFER_STUDY_DAYS - 1), NOW)).toBe(false);
    expect(await backupOfferDue(await learner(BACKUP_OFFER_STUDY_DAYS), NOW)).toBe(true);
  });

  it('counts only the days after the last backup, and keeps quiet for 30 days after one', async () => {
    const db = await learner(40);
    await db.setMeta(LAST_BACKUP_KEY, NOW - 10 * DAY_MS);
    expect(await backupOfferDue(db, NOW)).toBe(false);
    await db.setMeta(LAST_BACKUP_KEY, NOW - 31 * DAY_MS);
    expect(await backupOfferDue(db, NOW)).toBe(true);
    // A month since the backup, but only ten days of study since then
    const lately = await learner(10);
    await lately.setMeta(LAST_BACKUP_KEY, NOW - 31 * DAY_MS);
    expect(await backupOfferDue(lately, NOW)).toBe(false);
  });

  it('keeps quiet while the progress syncs, and offers again when sync has not worked for a week (decision 0114)', async () => {
    const db = await learner(20);
    await db.setMeta(STATE_KEY, { cursor: 4, lastSyncedAt: NOW - 2 * DAY_MS });
    expect(await backupOfferDue(db, NOW)).toBe(false);
    await db.setMeta(STATE_KEY, { cursor: 4, lastSyncedAt: NOW - BACKUP_OFFER_SYNCED_MS });
    expect(await backupOfferDue(db, NOW)).toBe(true);
  });

  it('shows once in 30 days, whatever the answer', async () => {
    const db = await learner(20);
    await markBackupOffered(db, NOW);
    expect(await backupOfferDue(db, NOW + DAY_MS)).toBe(false);
    expect(await backupOfferDue(db, NOW + BACKUP_OFFER_GAP_MS)).toBe(true);
  });

  it('counts study days, not ratings', async () => {
    const db = await learner(1);
    expect(await db.studyDaysAfter('', 50)).toBe(1);
    expect(await (await learner(30)).studyDaysAfter('', BACKUP_OFFER_STUDY_DAYS)).toBe(BACKUP_OFFER_STUDY_DAYS);
  });
});
