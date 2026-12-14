/**
 * The reminder to save a backup, on the All done card after a finished session (decision 0089). Learning history
 * lives only on the phone (decision 0002): a lost phone or a deleted Home Screen app takes it along. Once the learner
 * has studied on 14 days since their last backup (or ever) and has saved none for 30 days, All done offers Save
 * backup. Shown, it waits 30 days whatever the answer; Settings › Account & backup always has the button.
 */
import type { UserDb } from './db.ts';
import { dayKey } from './scheduler.ts';
import { usage } from './usage.ts';

/** Days with at least one rating since the last backup before the offer shows */
export const BACKUP_OFFER_STUDY_DAYS = 14;
/** Quiet time after a backup, and after the offer was shown */
export const BACKUP_OFFER_GAP_MS = 30 * 86_400_000;
/** When the learner last saved a backup (epoch ms), written by saveBackup() */
export const LAST_BACKUP_KEY = 'lastBackupAt';
const OFFERED_KEY = 'backupOfferedAt';

/** Whether All done offers a backup now. The review log is read only when both quiet times are over. */
export async function backupOfferDue(db: UserDb, now = Date.now()): Promise<boolean> {
  const [last, offered] = await Promise.all([db.meta<number>(LAST_BACKUP_KEY), db.meta<number>(OFFERED_KEY)]);
  if ((last && now - last < BACKUP_OFFER_GAP_MS) || (offered && now - offered < BACKUP_OFFER_GAP_MS)) return false;
  const days = await db.studyDaysAfter(last ? dayKey(last) : '', BACKUP_OFFER_STUDY_DAYS);
  return days >= BACKUP_OFFER_STUDY_DAYS;
}

/** The offer is on screen: it waits 30 days, whatever the answer */
export async function markBackupOffered(db: UserDb, now = Date.now()): Promise<void> {
  usage.count('backup.offered');
  await db.setMeta(OFFERED_KEY, now).catch(() => undefined);
}
