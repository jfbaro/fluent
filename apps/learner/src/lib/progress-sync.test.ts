import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProgressSyncRequest, ProgressSyncResponse } from '@fluent/shared/progress-sync';
import type { UserDb } from './db.ts';
import type { MergeHooks } from './progress-merge.ts';
import type { SyncHost, SyncReport } from './progress-sync.ts';

// The engine decides when a round runs; what a round does is tested in tools/quality/progress-sync-devices.test.mjs.
const merge = vi.hoisted(() => ({
  lastSyncedAt: null as number | null,
  request: null as ProgressSyncRequest | null,
  /** Each round waits for this, when set */
  gate: null as Promise<void> | null,
  again: [] as boolean[],
  needsUpdate: false,
  /** The phone could not read or write its own data in a round */
  error: null as Error | null
}));
const api = vi.hoisted(() => ({
  calls: [] as { request: ProgressSyncRequest; keepalive: boolean }[],
  fail: [] as Error[]
}));

vi.mock('./progress-merge.ts', () => ({
  readState: async () => ({
    cursor: 0,
    cursorId: null,
    reviewMark: 0,
    fullUntil: 0,
    lastSyncedAt: merge.lastSyncedAt,
    skipped: 0
  }),
  syncRound: async (_db: UserDb, accountId: string, send: (r: ProgressSyncRequest) => Promise<unknown>) => {
    if (merge.gate) await merge.gate;
    if (merge.error) throw merge.error;
    await send(merge.request ?? { accountId, cursor: 0, cursorId: null, push: [] });
    merge.lastSyncedAt = Date.now();
    return { again: merge.again.shift() ?? false, needsUpdate: merge.needsUpdate };
  }
}));
vi.mock('./api.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api.ts')>()),
  api: async (_path: string, init: { body: ProgressSyncRequest; keepalive?: boolean }) => {
    api.calls.push({ request: init.body, keepalive: init.keepalive === true });
    const failure = api.fail.shift();
    if (failure) throw failure;
    return { stored: [], pull: [], cursor: 0, cursorId: null, more: false } satisfies ProgressSyncResponse;
  }
}));

const { ApiFailure } = await import('./api.ts');
const { queued } = await import('./progress-log.ts');
const { SYNC_TIMES, SyncEngine } = await import('./progress-sync.ts');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const win = new EventTarget();
const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
const nav: { onLine: boolean; locks?: unknown } = { onLine: true };
const engines: InstanceType<typeof SyncEngine>[] = [];

const sent = () => api.calls.length;
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function hide(): void {
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
}

function show(): void {
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
}

function online(): void {
  nav.onLine = true;
  win.dispatchEvent(new Event('online'));
}

const touch = () => win.dispatchEvent(new Event('pointerdown'));

function phone(auto = true, withFault = false) {
  let autoOn = auto;
  const status: SyncReport = { running: false, lastSyncedAt: null, problem: null };
  const signedOut = vi.fn();
  const fault = vi.fn<NonNullable<SyncHost['fault']>>();
  const engine = new SyncEngine({
    db: {} as UserDb,
    accountId: 'account-1',
    auto: () => autoOn,
    hooks: {} as MergeHooks,
    report: (r) => Object.assign(status, r),
    signedOut,
    ...(withFault ? { fault } : {})
  });
  engines.push(engine);
  return {
    engine,
    status,
    signedOut,
    fault,
    setAuto(on: boolean) {
      autoOn = on;
      engine.autoChanged();
    }
  };
}

/** Another tab of the app, holding the round's lock until `release` */
class Locks {
  private held: Promise<void> | null = null;
  async request<T>(_name: string, options: { ifAvailable?: boolean }, work: (lock: object | null) => Promise<T>) {
    if (this.held && options.ifAvailable) return work(null);
    while (this.held) await this.held;
    let release!: () => void;
    this.held = new Promise((resolve) => (release = resolve));
    try {
      return await work({});
    } finally {
      this.held = null;
      release();
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 14, 9) });
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
  vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win));
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', nav);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  Object.assign(merge, { lastSyncedAt: null, request: null, gate: null, again: [], needsUpdate: false, error: null });
  Object.assign(api, { calls: [], fail: [] });
  doc.visibilityState = 'visible';
  nav.onLine = true;
  delete nav.locks;
});

afterEach(() => {
  for (const engine of engines.splice(0)) engine.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('when progress syncs (decision 0114)', () => {
  it('syncs 3 seconds after the app opens, then every 5 minutes while the learner uses it', async () => {
    phone().engine.start();
    await tick(SYNC_TIMES.afterStart - 1);
    expect(sent()).toBe(0);
    await tick(1);
    expect(sent()).toBe(1);
    for (let round = 2; round <= 4; round++) {
      touch();
      await tick(SYNC_TIMES.whileUsed);
      expect(sent()).toBe(round);
    }
    // Left alone, it looks once more and then waits for the learner to come back
    await tick(24 * HOUR);
    expect(sent()).toBe(5);
    touch();
    show();
    await tick(SYNC_TIMES.afterReturn);
    expect(sent()).toBe(6);
  });

  it('sends a change within 4 minutes, so a connected phone loses at most 5 minutes of progress', async () => {
    phone().engine.start();
    await tick(SYNC_TIMES.afterStart);
    queued();
    await tick(MINUTE);
    // A later change does not push the round later
    queued();
    await tick(SYNC_TIMES.afterChange - MINUTE - 1);
    expect(sent()).toBe(1);
    await tick(1);
    expect(sent()).toBe(2);
  });

  it('never syncs on its own while automatic sync is off; Sync now still sends once', async () => {
    const { engine } = phone(false);
    engine.start();
    queued();
    touch();
    online();
    hide();
    win.dispatchEvent(new Event('pagehide'));
    show();
    await tick(24 * HOUR);
    expect(sent()).toBe(0);

    await expect(engine.now()).resolves.toBe(true);
    expect(sent()).toBe(1);
    queued();
    await tick(24 * HOUR);
    expect(sent()).toBe(1);

    // A Sync now that fails is not tried again on its own either
    api.fail.push(new ApiFailure(503, 'UNAVAILABLE', 'down'));
    await expect(engine.now()).resolves.toBe(false);
    await tick(24 * HOUR);
    expect(sent()).toBe(2);
  });

  it('syncs within seconds when automatic sync is switched on, and drops the round that was due when it is switched off', async () => {
    const p = phone(false);
    p.engine.start();
    await tick(HOUR);
    p.setAuto(true);
    await tick(SYNC_TIMES.afterReturn);
    expect(sent()).toBe(1);
    queued();
    p.setAuto(false);
    hide();
    await tick(24 * HOUR);
    expect(sent()).toBe(1);
  });

  it('syncs 2 seconds after the phone is back online or the app back on screen, not at once (iOS refuses that)', async () => {
    phone().engine.start();
    await tick(SYNC_TIMES.afterStart);
    online();
    await tick(SYNC_TIMES.afterReturn - 1);
    expect(sent()).toBe(1);
    await tick(1);
    expect(sent()).toBe(2);
    hide();
    await tick(HOUR);
    show();
    await tick(SYNC_TIMES.afterReturn);
    expect(sent()).toBe(3);
  });

  it('sends what changed as the app leaves the screen, in a request that outlives the page; with nothing new, nothing', async () => {
    phone().engine.start();
    await tick(SYNC_TIMES.afterStart);
    expect(api.calls[0]?.keepalive).toBe(false);
    hide();
    win.dispatchEvent(new Event('pagehide'));
    await tick(0);
    expect(sent()).toBe(1);

    show();
    await tick(SYNC_TIMES.afterReturn);
    queued();
    hide();
    await tick(0);
    expect(sent()).toBe(3);
    expect(api.calls[2]?.keepalive).toBe(true);

    // Past 60 KB a request would be refused as the page goes: it goes as a plain one
    merge.request = { accountId: 'account-1', cursor: 0, cursorId: null, push: [] };
    merge.request.cursorId = 'x'.repeat(61_000);
    show();
    await tick(SYNC_TIMES.afterReturn);
    queued();
    hide();
    await tick(0);
    expect(sent()).toBe(5);
    expect(api.calls[4]?.keepalive).toBe(false);
  });

  it('a change made during a round goes out in one more round when the app leaves the screen', async () => {
    phone().engine.start();
    let open!: () => void;
    merge.gate = new Promise((resolve) => (open = resolve));
    await tick(SYNC_TIMES.afterStart);
    await tick(100);
    queued();
    hide();
    expect(sent()).toBe(0);
    merge.gate = null;
    open();
    await tick(0);
    expect(sent()).toBe(2);
    expect(api.calls[1]?.keepalive).toBe(true);
  });

  it('Sync now during a round waits for it, then sends what changed since', async () => {
    const { engine } = phone();
    engine.start();
    let open!: () => void;
    merge.gate = new Promise((resolve) => (open = resolve));
    await tick(SYNC_TIMES.afterStart);
    const now = engine.now();
    merge.gate = null;
    open();
    await expect(now).resolves.toBe(true);
    expect(sent()).toBe(2);
  });

  it('keeps going while more waits to go out or come in: 20 rounds in a row, and the next run 10 seconds later', async () => {
    phone().engine.start();
    merge.again = [true, true];
    await tick(SYNC_TIMES.afterStart);
    expect(sent()).toBe(3);
    // A long history: the first upload of two years of study is about 30 rounds
    merge.again = Array.from({ length: 29 }, () => true);
    online();
    await tick(SYNC_TIMES.afterReturn);
    expect(sent()).toBe(23);
    await tick(SYNC_TIMES.nextRun - 1);
    expect(sent()).toBe(23);
    await tick(1);
    expect(sent()).toBe(33); // the 9 rounds left, and the one that finds nothing more
    await tick(SYNC_TIMES.whileUsed - 1);
    expect(sent()).toBe(33);
  });

  it('does not chain runs forever: after 20 runs that used all their rounds it waits the usual 5 minutes', async () => {
    phone().engine.start();
    merge.again = Array.from({ length: 10_000 }, () => true);
    await tick(SYNC_TIMES.afterStart);
    for (let run = 1; run <= 20; run++) await tick(SYNC_TIMES.nextRun);
    const before = sent();
    expect(before).toBe(20 * 21);
    await tick(SYNC_TIMES.nextRun * 3);
    expect(sent()).toBe(before);
    await tick(SYNC_TIMES.whileUsed);
    expect(sent()).toBeGreaterThan(before);
  });

  it('leaves the next run of a long history to the learner’s return when the app is off screen', async () => {
    phone().engine.start();
    await tick(SYNC_TIMES.afterStart);
    queued();
    merge.again = Array.from({ length: 50 }, () => true);
    hide();
    await tick(0);
    expect(sent()).toBe(21);
    await tick(SYNC_TIMES.whileUsed);
    expect(sent()).toBe(21);
    show();
    await tick(SYNC_TIMES.afterReturn);
    expect(sent()).toBe(41);
  });

  it('Sync now goes on until nothing is left, however many rounds that takes, and never says saved when it stopped short (R131)', async () => {
    const { status, engine } = phone(false);
    merge.again = Array.from({ length: 45 }, () => true);
    await expect(engine.now()).resolves.toBe(true);
    expect(sent()).toBe(46);
    merge.again = Array.from({ length: 600 }, () => true);
    await expect(engine.now()).resolves.toBe(false);
    expect(sent()).toBe(46 + 500);
    expect(status.problem).toBe('failed');
  });

  it('shows the last sync, and says when the phone needs an update to read what other phones sent', async () => {
    const { status, engine } = phone();
    merge.lastSyncedAt = Date.UTC(2026, 11, 13, 20);
    engine.start();
    await tick(0);
    expect(status.lastSyncedAt).toBe(Date.UTC(2026, 11, 13, 20));
    merge.needsUpdate = true;
    await tick(SYNC_TIMES.afterStart);
    expect(status).toEqual({ running: false, lastSyncedAt: Date.now(), problem: 'update' });
  });
});

describe('when a round fails (decision 0114)', () => {
  it('waits 30 seconds, then twice as long each time, at most 15 minutes, and keeps the last sync shown', async () => {
    const { status, engine } = phone();
    api.fail = Array.from({ length: 8 }, (_, i) =>
      i === 0 ? new ApiFailure(0, 'NETWORK', 'Load failed') : new ApiFailure(503, 'UNAVAILABLE', 'down')
    );
    engine.start();
    await tick(SYNC_TIMES.afterStart);
    expect(status).toEqual({ running: false, lastSyncedAt: null, problem: 'failed' });
    for (const wait of [30_000, 60_000, 120_000, 240_000, 480_000, 900_000, 900_000]) {
      const before = sent();
      await tick(wait - 1);
      expect(sent()).toBe(before);
      await tick(1);
      expect(sent()).toBe(before + 1);
    }
    await tick(15 * MINUTE);
    expect(status.problem).toBeNull();
    expect(status.lastSyncedAt).toBe(Date.now());
  });

  it('waits as long as the Worker asks when it limits uploads, and at least a minute, on screen or off', async () => {
    const { engine } = phone();
    api.fail = [new ApiFailure(429, 'RATE_LIMITED', 'slow down', 600), new ApiFailure(429, 'RATE_LIMITED', 'slow', 5)];
    engine.start();
    await tick(SYNC_TIMES.afterStart);
    queued();
    hide();
    show();
    online();
    await tick(600_000 - 1);
    expect(sent()).toBe(1);
    await tick(1);
    expect(sent()).toBe(2);
    await tick(MINUTE - 1);
    expect(sent()).toBe(2);
    await tick(1);
    expect(sent()).toBe(3);
  });

  it('waits an hour after the Worker refuses a batch, for a release that fixes it', async () => {
    const { engine } = phone();
    api.fail = [new ApiFailure(400, 'INVALID_BATCH', 'Batch 1 is not valid.')];
    engine.start();
    await tick(SYNC_TIMES.afterStart);
    await tick(HOUR - 1);
    expect(sent()).toBe(1);
    await tick(1);
    expect(sent()).toBe(2);
  });

  it('stops automatic rounds when the session has ended, until the learner signs in again', async () => {
    const { status, engine, signedOut } = phone();
    api.fail = [new ApiFailure(401, 'UNAUTHENTICATED', 'Sign in again')];
    engine.start();
    await tick(SYNC_TIMES.afterStart);
    expect(status.problem).toBe('signedOut');
    expect(signedOut).toHaveBeenCalledOnce();
    queued();
    touch();
    online();
    hide();
    show();
    await tick(24 * HOUR);
    expect(sent()).toBe(1);

    engine.resume();
    await tick(SYNC_TIMES.afterReturn);
    expect(sent()).toBe(2);
    expect(status.problem).toBeNull();
  });

  it('sends nothing offline, says so, and syncs 2 seconds after the connection returns', async () => {
    const { status, engine } = phone();
    nav.onLine = false;
    engine.start();
    await tick(SYNC_TIMES.afterStart);
    queued();
    await tick(HOUR);
    expect(sent()).toBe(0);
    expect(status.problem).toBe('offline');
    await expect(engine.now()).resolves.toBe(false);
    expect(sent()).toBe(0);

    online();
    await tick(SYNC_TIMES.afterReturn);
    expect(sent()).toBe(1);
    expect(status.problem).toBeNull();
  });

  it('a request cut off as the phone goes offline waits for the connection, not for a retry', async () => {
    const { status, engine } = phone();
    engine.start();
    api.fail = [new ApiFailure(0, 'NETWORK', 'The network connection was lost.')];
    const round = engine.now();
    // The request went out online; the phone lost the network before the answer
    nav.onLine = false;
    await expect(round).resolves.toBe(false);
    expect(status.problem).toBe('offline');
    await tick(HOUR);
    expect(sent()).toBe(1);
    online();
    await tick(SYNC_TIMES.afterReturn);
    expect(sent()).toBe(2);
  });
});

describe('when a round fails, the owner hears why (decision 0141)', () => {
  it('names the reason in one word: the Worker refused the batch, limited the uploads, or failed itself', async () => {
    const { engine, fault } = phone(true, true);
    api.fail = [
      new ApiFailure(503, 'UNAVAILABLE', 'D1 is down'),
      new ApiFailure(500, 'INTERNAL', 'broke'),
      new ApiFailure(429, 'RATE_LIMITED', 'slow down', 600),
      new ApiFailure(400, 'INVALID_BATCH', 'Batch 1 is not valid.'),
      new ApiFailure(413, 'TOO_LARGE', 'too big'),
      new ApiFailure(404, 'NOT_FOUND', 'no such path')
    ];
    for (let i = 0; i < 6; i++) await expect(engine.now()).resolves.toBe(false);
    // The error itself stays here: the owner needs the reason, not a message that may hold anything
    expect(fault.mock.calls).toEqual([
      ['server', undefined],
      ['server', undefined],
      ['limit', undefined],
      ['refused', undefined],
      ['refused', undefined],
      ['refused', undefined]
    ]);
  });

  it('a request that fails by itself is a bad connection: only the third round in a row says so, once', async () => {
    const { engine, fault } = phone(true, true);
    api.fail = Array.from({ length: 5 }, () => new ApiFailure(0, 'NETWORK', 'Load failed'));
    await engine.now();
    await engine.now();
    expect(fault).not.toHaveBeenCalled();
    await engine.now();
    expect(fault.mock.calls).toEqual([['network', undefined]]);
    await engine.now();
    await engine.now();
    expect(fault).toHaveBeenCalledOnce();

    // A round that works ends the run of failures: the next three say so again
    await engine.now();
    api.fail = Array.from({ length: 3 }, () => new ApiFailure(0, 'NETWORK', 'Load failed'));
    await engine.now();
    await engine.now();
    await engine.now();
    expect(fault.mock.calls).toEqual([
      ['network', undefined],
      ['network', undefined]
    ]);
  });

  it('a failure of the phone itself carries the error, as the browser names it', async () => {
    const { engine, fault, status } = phone(true, true);
    const full = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    merge.error = full;
    await expect(engine.now()).resolves.toBe(false);
    expect(fault.mock.calls).toEqual([['local', full]]);
    expect(status.problem).toBe('failed');
  });

  it('says nothing about being offline, being signed out, or a batch that needs a newer release', async () => {
    const { engine, fault, status } = phone(true, true);
    nav.onLine = false;
    await engine.now();
    nav.onLine = true;
    api.fail = [new ApiFailure(0, 'NETWORK', 'The network connection was lost.')];
    const round = engine.now();
    nav.onLine = false;
    await round;
    nav.onLine = true;
    api.fail = [new ApiFailure(401, 'UNAUTHENTICATED', 'Sign in again')];
    await engine.now();
    expect(status.problem).toBe('signedOut');
    merge.needsUpdate = true;
    await engine.now();
    expect(status.problem).toBe('update');
    expect(fault).not.toHaveBeenCalled();
  });

  it('saves the same whether the owner is told, no one is, or telling throws', async () => {
    const answer = async (host: 'told' | 'silent' | 'throws') => {
      const { engine, fault, status } = phone(true, host !== 'silent');
      if (host === 'throws')
        fault.mockImplementation(() => {
          throw new Error('usage statistics are broken');
        });
      api.fail = [new ApiFailure(503, 'UNAVAILABLE', 'down')];
      engine.start();
      const before = sent();
      await tick(SYNC_TIMES.afterStart);
      const failedAt = status.problem;
      await tick(SYNC_TIMES.firstRetry);
      const result = {
        failedAt,
        sentAfter: sent() - before,
        problem: status.problem,
        saved: status.lastSyncedAt !== null
      };
      engine.stop();
      return result;
    };
    const told = await answer('told');
    expect(told).toEqual({ failedAt: 'failed', sentAfter: 2, problem: null, saved: true });
    expect(await answer('silent')).toEqual(told);
    expect(await answer('throws')).toEqual(told);
  });
});

describe('with the app open in two tabs (decision 0114)', () => {
  it('runs one round at a time: an automatic one leaves it to the other tab, Sync now waits for it', async () => {
    const locks = new Locks();
    nav.locks = locks;
    let open!: () => void;
    const otherTab = locks.request('fluent-progress-sync:account-1', {}, () => new Promise<void>((r) => (open = r)));
    const { engine, status } = phone();
    engine.start();
    await tick(SYNC_TIMES.afterStart);
    expect(sent()).toBe(0);
    expect(status.running).toBe(false);

    const now = engine.now();
    await tick(0);
    expect(sent()).toBe(0);
    open();
    await otherTab;
    await expect(now).resolves.toBe(true);
    expect(sent()).toBe(1);
  });

  it('keeps looking every 5 minutes while the other tab had the round', async () => {
    const locks = new Locks();
    nav.locks = locks;
    let open!: () => void;
    void locks.request('fluent-progress-sync:account-1', {}, () => new Promise<void>((r) => (open = r)));
    phone().engine.start();
    await tick(SYNC_TIMES.afterStart);
    expect(sent()).toBe(0);
    open();
    touch();
    await tick(SYNC_TIMES.whileUsed);
    expect(sent()).toBe(1);
  });
});

describe('after sign-out (decision 0114)', () => {
  it('sends nothing more once sync stops', async () => {
    const { engine } = phone();
    engine.start();
    engine.stop();
    queued();
    touch();
    online();
    hide();
    show();
    await tick(24 * HOUR);
    expect(sent()).toBe(0);
  });
});
