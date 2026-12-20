/**
 * The reminder to save a backup, on the All done card after a finished session (decision 0089). Progress that has not
 * reached the server lives only on the phone (decision 0114): with sync off, or a sync that has not worked for a week,
 * a lost phone or a deleted Home Screen app takes it along. Once the learner has studied on 14 days since their last
 * backup (or ever) and has saved none for 30 days, All done offers Save backup, unless the progress synced in the last
 * 7 days. Shown, it waits 30 days whatever the answer; Settings › Account & data always has the button.
 */
import type { UserDb } from '../storage/db.ts';
import { STATE_KEY } from './progress-log.ts';
import { dayKey } from '../local-day.ts';
import { usage } from '../usage/usage.ts';
import { DAY_MS } from '@fluent/shared/time';

/** Days with at least one rating since the last backup before the offer shows */
export const BACKUP_OFFER_STUDY_DAYS = 14;
/** Quiet time after a backup, and after the offer was shown */
export const BACKUP_OFFER_GAP_MS = 30 * DAY_MS;
/** A sync this recent keeps the progress on the server too, so no offer (decision 0114) */
export const BACKUP_OFFER_SYNCED_MS = 7 * DAY_MS;
/** When the learner last saved a backup (epoch ms), written by saveBackup() */
export const LAST_BACKUP_KEY = 'lastBackupAt';
export const OFFERED_KEY = 'backupOfferedAt';

/** Whether All done offers a backup now. The review log is read only when every quiet time is over. */
export async function backupOfferDue(db: UserDb, now = Date.now()): Promise<boolean> {
  const [last, offered, sync] = await Promise.all([
    db.meta<number>(LAST_BACKUP_KEY),
    db.meta<number>(OFFERED_KEY),
    db.meta<{ lastSyncedAt?: number | null }>(STATE_KEY)
  ]);
  if ((last && now - last < BACKUP_OFFER_GAP_MS) || (offered && now - offered < BACKUP_OFFER_GAP_MS)) return false;
  if (sync?.lastSyncedAt && now - sync.lastSyncedAt < BACKUP_OFFER_SYNCED_MS) return false;
  const days = await db.studyDaysAfter(last ? dayKey(last) : '', BACKUP_OFFER_STUDY_DAYS);
  return days >= BACKUP_OFFER_STUDY_DAYS;
}

/** The offer is on screen: it waits 30 days, whatever the answer */
export async function markBackupOffered(db: UserDb, now = Date.now()): Promise<void> {
  usage.count('backup.offered');
  await db.setMeta(OFFERED_KEY, now).catch(() => undefined);
}
