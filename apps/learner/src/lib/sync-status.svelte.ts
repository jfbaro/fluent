/**
 * Progress sync as Settings shows it (decision 0114): when this phone's progress last reached the server and what
 * keeps it from syncing now, with Sync now. Small and on the launch path: the engine (progress-sync.ts) and the
 * merge load after the first card, or on a new phone right after sign-in.
 */
import type { SyncEngine, SyncHost, SyncProblem } from './progress-sync.ts';

class SyncStatus {
  pending = $state(false);
  running = $state(false);
  lastSyncedAt = $state<number | null>(null);
  problem = $state<SyncProblem>(null);
}

export const syncStatus = new SyncStatus();

let engine: Promise<SyncEngine | null> | null = null;
let engineDb: unknown = null;

/** Starts progress sync for an open account, unless it already runs for this database */
export function startSync(host: Omit<SyncHost, 'report'>): Promise<SyncEngine | null> {
  if (engine && engineDb === host.db) return engine;
  stopSync();
  engineDb = host.db;
  const starting = import('./progress-sync.ts').then(
    ({ SyncEngine }) => {
      if (engine !== starting) return null;
      const started = new SyncEngine({
        ...host,
        report: (r) => {
          if (engine === starting) Object.assign(syncStatus, r);
        }
      });
      started.start();
      return started;
    },
    () => null
  );
  engine = starting;
  return starting;
}

/** Stops it: the account signed out, or another one opens */
export function stopSync(): void {
  const stopping = engine;
  engine = null;
  engineDb = null;
  void stopping?.then((e) => e?.stop());
  Object.assign(syncStatus, { running: false, pending: false, lastSyncedAt: null, problem: null });
}

/** Sync now: one round with automatic sync on or off. False when it failed or sync is not running. */
export async function syncNow(): Promise<boolean> {
  const e = await engine;
  return e ? e.now() : false;
}

/** Automatic sync was switched on or off */
export function autoSyncChanged(): void {
  void engine?.then((e) => e?.autoChanged());
}

/** Signed in again after the session ended: automatic rounds go on */
export function resumeSync(): void {
  void engine?.then((e) => e?.resume());
}
