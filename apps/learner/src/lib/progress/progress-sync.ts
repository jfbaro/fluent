/**
 * Progress sync's engine (decision 0114): when a round runs and what a failed one waits for. Loaded after the first
 * card by sync-status.svelte.ts; nothing here is on the way to it, and study never waits for it.
 *
 * Automatic rounds run 3 seconds after the app opens, at most 4 minutes after a change is queued (so a change
 * reaches the server within 5 minutes while the phone is online), every 5 minutes while the learner uses the app,
 * 2 seconds after the phone is back online or the app back on screen, and as the app leaves the screen, when a
 * request can still go out. With automatic sync off, only Sync now runs one. Changes stay queued on the phone
 * whatever happens: offline, signed out or refused, they go out with a later round.
 *
 * A run goes on while more waits to go out or come in, up to 20 rounds. A long history (the first upload of two
 * years of study is about 30 rounds) goes in several runs, 10 seconds apart on screen. Sync now never stops at 20: it
 * goes on until nothing is left, and says it did not finish rather than that it saved.
 */
import type { ProgressSyncRequest, ProgressSyncResponse } from '@fluent/shared/progress-sync';
import { ApiFailure, api } from '../api.ts';
import type { UserDb } from '../storage/db.ts';
import { onQueued } from './progress-log.ts';
import { readSaveState, syncRound, type MergeHooks } from './progress-merge.ts';
import { MINUTE_MS, HOUR_MS } from '@fluent/shared/time';

// The level is rebuilt after a merge, and an account can start as new at sign-in (0402). One lazy entry keeps them all in
// the same download (0455).
export { levelFromStore } from './progress-merge.ts';
export { eraseCopy } from './progress-erase.ts';

export const SYNC_TIMES = {
  afterStart: 3_000,
  /** A change waits at most this long to go out: with the request, within the 5-minute recovery point */
  afterChange: 4 * MINUTE_MS,
  /** Rounds while the learner uses the app, for what other phones send */
  whileUsed: 5 * MINUTE_MS,
  /** The learner counts as using the app this long after a touch, a key or a change */
  usedFor: 10 * MINUTE_MS,
  /** After the phone is back online or the app back on screen; iOS refuses a request sent at once (Load failed) */
  afterReturn: 2_000,
  firstRetry: 30_000,
  longestRetry: 15 * MINUTE_MS,
  /** After the Worker refused a batch as not valid: a fixed release is needed, so no hurry */
  refusedRetry: HOUR_MS,
  /** After a run that used its rounds with more still waiting (a long history), on screen */
  nextRun: 10_000
} as const;

/** A request that still goes out if the page goes away must stay under the browser's 64 KiB for such requests */
const KEEPALIVE_BYTES = 60_000;
/** Rounds in a row in an automatic run; a long history goes in several runs */
const ROUNDS_PER_RUN = 20;
/** Runs in a row that used all their rounds before the usual 5 minutes are waited again: a bug must not make a loop */
const RUNS_IN_A_ROW = 20;
/** Rounds Sync now makes at most: far past any history, so it cannot loop */
const ROUNDS_FOR_SYNC_NOW = 500;
const PATH = '/api/v1/progress/sync';

/** What keeps progress from syncing now, shown in Settings */
export type SyncProblem = 'offline' | 'signedOut' | 'update' | 'failed' | null;

export interface SyncReport {
  running: boolean;
  pending: boolean;
  lastSyncedAt: number | null;
  problem: SyncProblem;
}

export interface SyncHost {
  db: UserDb;
  accountId: string;
  /** Automatic sync is on (Settings) */
  auto(): boolean;
  hooks: MergeHooks;
  report(report: Partial<SyncReport>): void;
  /** The Worker said this phone's session has ended */
  signedOut(): void;
}

type Post = (request: ProgressSyncRequest, keepalive: boolean) => Promise<ProgressSyncResponse>;

const encoder = new TextEncoder();

const post: Post = (request, keepalive) =>
  api<ProgressSyncResponse>(PATH, {
    body: request,
    timeoutMs: 30_000,
    keepalive: keepalive && encoder.encode(JSON.stringify(request)).length <= KEEPALIVE_BYTES
  });

/** One round at a time for an account, across tabs: a tab that finds the lock taken leaves the round to the other */
async function locked<T>(accountId: string, wait: boolean, work: () => Promise<T>): Promise<T | null> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks) return work();
  return locks.request(`fluent-progress-sync:${accountId}`, { ifAvailable: !wait }, (lock) => (lock ? work() : null));
}

export class SyncEngine {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dueAt = Infinity;
  private running: Promise<boolean> | null = null;
  private failures = 0;
  private stopped = false;
  /** Signed out: no automatic round until the learner signs in again or asks */
  private blocked = false;
  private usedAt = Date.now();
  /** When a change was last queued, and when the last round that worked began: what is newer is not sent yet */
  private changedAt = 0;
  private syncedFrom = 0;
  private flushAfter = false;
  private flushing = false;
  /** The Worker asked for a pause (too many uploads today, or a batch it refused): no automatic round before then */
  private quietUntil = 0;
  /** Runs in a row that used all their rounds with more waiting */
  private longRuns = 0;

  constructor(
    private readonly host: SyncHost,
    private readonly send: Post = post
  ) {}

  // A confirmation covers only changes already queued when its request began.
  private revision = 0;

  start(): void {
    addEventListener('online', this.onOnline);
    addEventListener('pagehide', this.onLeave);
    addEventListener('pointerdown', this.onUse, { capture: true, passive: true });
    addEventListener('keydown', this.onUse, { capture: true, passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    onQueued(this.onChange);
    const revision = this.revision;
    void readSaveState(this.host.db)
      .then(({ lastSyncedAt, pending, skipped }) => {
        this.host.report({ lastSyncedAt, pending: this.revision !== revision || pending || !!skipped });
      })
      .catch(() => undefined);
    this.soon(SYNC_TIMES.afterStart);
  }

  stop(): void {
    this.stopped = true;
    removeEventListener('online', this.onOnline);
    removeEventListener('pagehide', this.onLeave);
    removeEventListener('pointerdown', this.onUse, { capture: true });
    removeEventListener('keydown', this.onUse, { capture: true });
    document.removeEventListener('visibilitychange', this.onVisibility);
    onQueued(null);
    this.clear();
  }

  /** Automatic sync was switched on or off in Settings */
  autoChanged(): void {
    if (this.host.auto()) this.soon(SYNC_TIMES.afterReturn);
    else this.clear();
  }

  /** Signed in again: automatic rounds go on */
  resume(): void {
    this.blocked = false;
    this.failures = 0;
    this.soon(SYNC_TIMES.afterReturn);
  }

  /**
   * Sync now, from Settings: runs with automatic sync off too, and waits for another tab's round. `connected` when the
   * Worker has just answered, as right after signing in, whatever the browser says of the connection (R602).
   */
  now(connected?: boolean): Promise<boolean> {
    this.blocked = false;
    return this.run(true, connected);
  }

  private onChange = (): void => {
    this.revision++;
    this.host.report({ pending: true });
    this.usedAt = this.changedAt = Date.now();
    this.soon(SYNC_TIMES.afterChange);
  };

  private onUse = (): void => {
    this.usedAt = Date.now();
  };

  private onOnline = (): void => this.soon(SYNC_TIMES.afterReturn);

  private onVisibility = (): void => {
    if (document.visibilityState === 'visible') {
      this.usedAt = Date.now();
      this.soon(SYNC_TIMES.afterReturn);
    } else {
      // Off screen the app is not in use: what changed goes now, and the next look waits for the learner's return
      this.clear();
      this.flush();
    }
  };

  private onLeave = (): void => this.flush();

  /**
   * The app leaves the screen: a change not sent yet goes out now, with a request that outlives the page when it is
   * small enough. A change queued while a round runs goes with one more round after it.
   */
  private flush(): void {
    if (this.stopped || this.blocked || !this.host.auto() || !navigator.onLine) return;
    if (this.changedAt < this.syncedFrom || Date.now() < this.quietUntil) return;
    if (this.running) {
      this.flushAfter = true;
      return;
    }
    this.flushing = true;
    void this.run(false).finally(() => (this.flushing = false));
  }

  private clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.dueAt = Infinity;
  }

  /** A round at the latest in `ms`, unless one is due sooner, and not before a pause the Worker asked for */
  private soon(ms: number): void {
    if (this.stopped || this.blocked || !this.host.auto()) return;
    const wait = Math.max(ms, this.quietUntil - Date.now());
    const at = Date.now() + wait;
    if (at >= this.dueAt) return;
    this.clear();
    this.dueAt = at;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.dueAt = Infinity;
      void this.run(false);
    }, wait);
  }

  private run(manual: boolean, connected?: boolean): Promise<boolean> {
    if (this.running) return manual ? this.running.then(() => this.run(true, connected)) : this.running;
    const run = this.rounds(manual, connected).finally(() => {
      this.running = null;
      if (this.flushAfter && document.visibilityState === 'hidden') this.flush();
      this.flushAfter = false;
    });
    this.running = run;
    return run;
  }

  private async rounds(manual: boolean, connected = navigator.onLine): Promise<boolean> {
    const { db, accountId, hooks } = this.host;
    if (!connected) {
      this.host.report({ problem: 'offline' });
      return false;
    }
    this.host.report({ running: true });
    const startedAt = Date.now();
    let revision = this.revision;
    let confirmed = false;
    let needsUpdate = false;
    let more = false;
    let waitSeconds = 0;
    try {
      const done = await locked(accountId, manual, async () => {
        const send = async (request: ProgressSyncRequest) => {
          const answer = await this.send(request, this.flushing);
          waitSeconds = answer.automaticWaitSeconds ?? 0;
          return answer;
        };
        const limit = manual ? ROUNDS_FOR_SYNC_NOW : ROUNDS_PER_RUN;
        for (let i = 0; i < limit && !this.stopped; i++) {
          revision = this.revision;
          const round = await syncRound(
            db,
            accountId,
            send,
            hooks,
            Date.now,
            () => !this.stopped && !this.flushing && (manual || this.host.auto())
          );
          needsUpdate ||= round.needsUpdate;
          more = round.again;
          if (!more) break;
        }
        return true;
      });
      // Another tab of the app had the round: it syncs for both, and this one looks again later
      if (done !== null) {
        this.failures = 0;
        this.quietUntil = !more && waitSeconds === 900 ? Date.now() + 900_000 : 0;
        if (this.quietUntil) this.clear();
        this.syncedFrom = startedAt;
        const state = await readSaveState(db);
        const pending = more || state.pending || !!state.skipped || this.revision !== revision;
        confirmed = !pending && !needsUpdate && !this.stopped;
        this.host.report({
          lastSyncedAt: state.lastSyncedAt,
          pending,
          problem: needsUpdate ? 'update' : state.skipped ? 'failed' : null
        });
      }
      more &&= !this.stopped;
      if (more && manual) {
        // Never say saved when something is left
        this.host.report({ problem: 'failed' });
        return false;
      }
      if (more && this.longRuns++ < RUNS_IN_A_ROW) {
        // A long history goes in several runs; off screen the next look waits for the learner's return
        if (document.visibilityState === 'visible') this.soon(SYNC_TIMES.nextRun);
      } else {
        this.longRuns = 0;
        if (Date.now() - this.usedAt < SYNC_TIMES.usedFor && document.visibilityState === 'visible')
          this.soon(SYNC_TIMES.whileUsed);
      }
      return confirmed;
    } catch (err) {
      this.failed(err);
      return false;
    } finally {
      this.host.report({ running: false });
    }
  }

  private failed(err: unknown): void {
    const status = err instanceof ApiFailure ? err.status : -1;
    if (status === 401) {
      this.blocked = true;
      this.host.report({ problem: 'signedOut' });
      this.host.signedOut();
      return;
    }
    if (status === 0 && !navigator.onLine) {
      this.host.report({ problem: 'offline' });
      return;
    }
    if (status !== 0) console.warn('progress sync failed', err);
    this.host.report({ problem: 'failed' });
    this.failures++;
    const asked =
      status === 429
        ? Math.max(60_000, ((err as ApiFailure).retryAfter ?? 60) * 1000)
        : status === 400 || status === 409 || status === 413
          ? SYNC_TIMES.refusedRetry
          : 0;
    this.quietUntil = asked ? Date.now() + asked : 0;
    this.soon(asked || Math.min(SYNC_TIMES.longestRetry, SYNC_TIMES.firstRetry * 2 ** (this.failures - 1)));
  }
}
