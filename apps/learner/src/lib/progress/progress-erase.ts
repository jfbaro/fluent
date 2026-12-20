/**
 * An administrator reset this account's progress (decision 0402). Each phone erases its own copy once: every answer,
 * card schedule, hidden card, own expression, Progress estimate, the level, the day's plan, Listen's place and what
 * waits to be saved. The learner's preferences stay, and so do the photo, the backup dates and the invitations this
 * phone knows of. Nothing erased here is sent again: the queue goes with it, and the store refuses what a phone sends
 * before it has erased (worker/src/progress/progress.ts).
 *
 * Loaded only when it is needed: by the sync round whose answer names a reset, or right after a sign-in that names
 * one. Never on the way to the first card of a phone that is already signed in.
 */
import type { UserDb } from '../storage/db.ts';
import { transactionDone } from '../storage/idb.ts';
import { STATE_KEY } from './progress-log.ts';

/**
 * The meta keys an erase keeps: the settings, the photo (AVATAR_PHOTO_KEY), the backup dates (LAST_BACKUP_KEY and
 * OFFERED_KEY), the last sign-in check (SIGN_IN_CHECKED_KEY) and the invitations. Written out, not imported, so this
 * module pulls nothing more into the scripts at sign-in; progress-erase.test.ts holds them to their constants.
 * Everything else there is study or its bookkeeping (the plan, the level, Listen's place, the sync queue and its
 * markers), so a key added later is erased unless it is named here.
 */
export const KEPT_META: ReadonlySet<string> = new Set([
  'settings',
  'avatarPhoto',
  'lastBackupAt',
  'backupOfferedAt',
  'signInCheckedAt',
  'invitationInfo',
  'invitationShown'
]);

/** The study stores, emptied whole */
const STUDY = ['cards', 'reviews', 'personal', 'outbox', 'snapshots'] as const;

/**
 * Erases this phone's copy of the account's progress for the reset `erased`, in one transaction, unless the phone has
 * already applied it. True when the copy held study, so the learner is told why it is gone. The next round starts
 * from nothing and sends the preferences that sync.
 */
export async function eraseCopy(db: UserDb, erased: string): Promise<boolean> {
  const tx = db.tx([...STUDY, 'meta'], 'readwrite');
  const meta = tx.objectStore('meta');
  const held: IDBRequest<number>[] = [];
  const state = meta.get(STATE_KEY);
  state.onsuccess = () => {
    if ((state.result as { erased?: string | null } | undefined)?.erased === erased) return;
    for (const store of ['cards', 'reviews', 'personal'] as const) held.push(tx.objectStore(store).count());
    for (const store of STUDY) tx.objectStore(store).clear();
    const keys = meta.getAllKeys();
    keys.onsuccess = () => {
      for (const key of keys.result) if (!KEPT_META.has(String(key))) meta.delete(key);
      // A fresh sync state that remembers this reset: progress-merge.ts fills in the rest
      meta.put({ erased }, STATE_KEY);
      // Listen opens again only once there are misses to play, as for someone new (decision 0050)
      const settings = meta.get('settings');
      settings.onsuccess = () => {
        if (settings.result) meta.put({ ...settings.result, listenStarted: false }, 'settings');
      };
    };
  };
  await transactionDone(tx);
  return held.some((count) => count.result > 0);
}
