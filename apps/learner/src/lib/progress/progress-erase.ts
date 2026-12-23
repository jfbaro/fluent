/**
 * An administrator made this account start as new, on staging or a local Worker only (decision 0402). The phone forgets
 * everything it keeps for the account, once for each such request, so what comes next is what someone sees who has
 * never used Fluent here: the gesture demonstration, the default settings. Production never erases.
 *
 * Comes with progress sync, after the first card, or right after a sign-in that names a request. A file of its own
 * would be downloaded again at every release (0455).
 */
import { isTestSite } from '@fluent/shared/test-site';
import type { StoreName, UserDb } from '../storage/db.ts';
import { transactionDone } from '../storage/idb.ts';
import { writePrompts } from '../storage/device-prompts.ts';
import { removeLocal } from '../storage/local-record.ts';
import { APPEARANCE_KEY, pendingPrefsKey } from '../storage/local-prefs.ts';
import { clearAccount } from '../usage/usage-store.ts';
import { STATE_KEY } from './progress-log.ts';

const STORES: StoreName[] = ['cards', 'reviews', 'personal', 'outbox', 'snapshots', 'meta'];

/**
 * Empties this phone's database of the account for the request `erased`, in one transaction, unless the phone has
 * already applied it. False when it had, so what was studied since stays.
 */
export async function eraseCopy(
  db: UserDb,
  accountId: string,
  erased: string,
  hostname = location.hostname
): Promise<boolean> {
  if (!isTestSite(hostname)) throw new Error('An account starts as new on staging only');
  let erases = false;
  const tx = db.tx(STORES, 'readwrite');
  const state = tx.objectStore('meta').get(STATE_KEY);
  state.onsuccess = () => {
    if ((state.result as { erased?: string | null } | undefined)?.erased === erased) return;
    erases = true;
    for (const store of STORES) tx.objectStore(store).clear();
    // A fresh sync state that remembers this request: progress-merge.ts fills in the rest
    tx.objectStore('meta').put({ erased }, STATE_KEY);
  };
  await transactionDone(tx);
  if (!erases) return false;
  removeLocal(pendingPrefsKey(db));
  removeLocal(APPEARANCE_KEY);
  // What this phone has already been shown once. An install and a reminder are facts about the phone, so they stay.
  writePrompts({
    gestureDemoShown: false,
    shareInvited: false,
    assistanceNoted: false,
    installSnoozes: 0,
    installSnoozedUntil: 0
  });
  await clearAccount(accountId);
  return true;
}
