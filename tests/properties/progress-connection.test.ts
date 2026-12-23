/**
 * Saving to the account when the browser is wrong about the connection (decision 0594). The app's own engine decides
 * when to save, asks the server through the app's own `api()`, and the real Worker endpoint and learner store answer.
 * What the browser says (`navigator.onLine` and its events) and whether requests arrive change apart from each other,
 * so the browser is right, or says offline with a connection, or says online without one. Requests also get lost on
 * the way, are answered with nobody left to hear it, arrive twice or are refused. fast-check writes the story: who
 * studies, waits, taps Save now, leaves the app or opens it again.
 */
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connection } from '../../apps/learner/src/lib/platform/connection.ts';
import { queued } from '../../apps/learner/src/lib/progress/progress-log.ts';
import { SyncEngine, type SyncReport } from '../../apps/learner/src/lib/progress/progress-sync.ts';
import { CARDS, Failure, MINUTE, expectConverged } from '../../tools/quality/support/phones.mjs';
import { START, progressAccount } from './progress-account.ts';
import { runs, timeLimit } from './property-runs.ts';

const FAULTS = ['request lost', 'answer lost', 'sent twice', 'refused', 'connection lost before the answer'] as const;

const step = fc.oneof(
  {
    weight: 8,
    arbitrary: fc.record({
      do: fc.constant('rate'),
      card: fc.constantFrom(...CARDS),
      grade: fc.constantFrom(1, 3, 3, 4)
    })
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('undo') }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('wait'), ms: fc.integer({ min: 1, max: 30 * MINUTE }) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('browser says'), online: fc.boolean() }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('connection'), up: fc.boolean() }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('fault'), next: fc.constantFrom(...FAULTS) }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('save now') }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('leave and return') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('open again') }) }
);
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never;

const win = new EventTarget();
const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const nav = { onLine: true };

function browserSays(online: boolean): void {
  if (nav.onLine === online) return;
  nav.onLine = online;
  win.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

function screen(state: 'visible' | 'hidden'): void {
  doc.visibilityState = state;
  doc.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  // The engine's waits pass at once; IndexedDB's own work (setImmediate) stays real
  vi.useFakeTimers({ now: START, toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
  vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win));
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', nav);
  // Refused requests are part of the story, and the app logs each of them
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  connection.watch();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function play(steps: readonly Step[]) {
  vi.setSystemTime(START);
  browserSays(true);
  const { world, phones, server, close } = await progressAccount([0]);
  Object.defineProperty(world, 'time', { get: () => Date.now() });
  const phone = phones[0]!;
  let up = true;
  let fault: (typeof FAULTS)[number] | null = null;

  /** The network between the phone and the Worker */
  vi.stubGlobal('fetch', async (path: string, init: { body?: string }) => {
    const now = fault;
    fault = null;
    if (!up || now === 'request lost') throw new TypeError('Load failed');
    if (now === 'refused') return Response.json({}, { status: 503 });
    if (path !== '/api/v1/progress/sync') return Response.json({});
    const ask = () =>
      world.post(JSON.parse(init.body!), phone).then(
        (answer: unknown) => Response.json(answer),
        (err: unknown) => {
          if (err instanceof Failure) return Response.json({}, { status: err.status });
          throw err;
        }
      );
    const answer = await ask();
    if (now === 'sent twice') return ask();
    if (now === 'answer lost') throw new TypeError('Load failed');
    if (now === 'connection lost before the answer') {
      up = false;
      browserSays(false);
    }
    return answer;
  });

  let status: SyncReport;
  let engine: SyncEngine;
  function open(): void {
    // The app starts with what the browser says, not with what it knew before
    win.dispatchEvent(new Event(nav.onLine ? 'online' : 'offline'));
    const mine: SyncReport = { running: false, pending: false, lastSyncedAt: null, problem: null };
    status = mine;
    engine = new SyncEngine({
      db: phone.db,
      accountId: world.account,
      auto: () => true,
      hooks: phone.hooks,
      report: (r) => Object.assign(mine, r),
      signedOut: () => undefined
    });
    engine.start();
  }

  /** Lets the work under way finish, with no time passing */
  async function finish<T>(work: Promise<T>): Promise<T> {
    let done = false;
    const ended = () => (done = true);
    work.then(ended, ended);
    while (!done) {
      await vi.advanceTimersByTimeAsync(0);
      await new Promise(setImmediate);
    }
    return work;
  }
  const settled = () =>
    finish(
      (async () => {
        do await new Promise(setImmediate);
        while (status.running);
      })()
    );
  async function wait(ms: number): Promise<void> {
    let over = false;
    setTimeout(() => (over = true), ms);
    while (!over) {
      await settled();
      await vi.advanceTimersToNextTimerAsync();
    }
    await settled();
  }

  /** Every rating and Undo in the store's batches, as often as it is there */
  const stored = () => {
    const changes = (server.prepare('SELECT changes FROM progress_batches').all() as { changes: string }[]).flatMap(
      (row) => JSON.parse(row.changes) as { k: string; card: string; at: number }[]
    );
    const of = (kind: string) => changes.filter(({ k }) => k === kind).map(({ card, at }) => `${card}@${at}`);
    return { ratings: of('review').sort(), undone: new Set(of('undo')) };
  };
  /** The account holds every answer once. One taken back before it was sent never went; one taken back later has its Undo. */
  function expectAllStored(when: string): void {
    const { ratings, undone } = stored();
    expect(
      ratings.filter((key) => !undone.has(key)),
      when
    ).toEqual([...world.given.keys()].filter((key) => !world.undone.has(key)).sort());
  }

  async function saveNow(): Promise<boolean> {
    const before = { up, fault };
    const saved = await finish(engine.now());
    // Whatever the browser says: with a connection it saves, and it never says so when an answer is still on the phone
    if (before.up && !before.fault) expect(saved, 'Save now with a connection').toBe(true);
    if (!before.up) expect(saved, 'Save now without a connection').toBe(false);
    if (saved) expectAllStored('after Save now said that all is saved');
    return saved;
  }

  open();
  try {
    for (const s of steps) {
      await wait(1);
      switch (s.do) {
        case 'rate':
          if (await phone.rate(s.card, s.grade)) queued();
          break;
        case 'undo':
          if (await phone.undo()) queued();
          break;
        case 'wait':
          await wait(s.ms);
          break;
        case 'browser says':
          browserSays(s.online);
          break;
        case 'connection':
          up = s.up;
          break;
        case 'fault':
          fault = s.next;
          break;
        case 'save now':
          await saveNow();
          break;
        case 'leave and return':
          screen('hidden');
          await settled();
          screen('visible');
          break;
        case 'open again':
          engine!.stop();
          open();
          break;
      }
      await settled();
      const { ratings } = stored();
      expect(ratings, 'no answer is in the account twice').toEqual([...new Set(ratings)]);
      // What Settings needs to say "Progress saved" (screens/Settings.svelte)
      const { pending, problem, lastSyncedAt } = status!;
      if (!pending && !problem && lastSyncedAt) expectAllStored('while Settings says that the progress is saved');
    }
    // The connection is back and the browser says what it last said, right or wrong
    up = true;
    fault = null;
    await saveNow();
    expect(status!).toMatchObject({ pending: false, problem: null });
    engine!.stop();
    const { newPhone } = await expectConverged(world, phones);
    await newPhone.discard();
  } finally {
    engine!.stop();
    await phone.discard();
    close();
  }
}

const rate = (card: string): Step => ({ do: 'rate', card, grade: 3 }) as Step;
/** The browser says offline from the start, with a connection: saved by Save now, then by itself */
const WRONGLY_OFFLINE: Step[] = [
  { do: 'browser says', online: false },
  rate(CARDS[0]!),
  { do: 'save now' },
  rate(CARDS[1]!),
  { do: 'wait', ms: 5 * MINUTE },
  { do: 'fault', next: 'answer lost' },
  rate(CARDS[2]!),
  { do: 'save now' }
];
/** The browser says online with no connection: nothing arrives, and nothing is lost */
const WRONGLY_ONLINE: Step[] = [
  { do: 'connection', up: false },
  rate(CARDS[0]!),
  { do: 'save now' },
  rate(CARDS[1]!),
  { do: 'wait', ms: 30 * MINUTE },
  { do: 'leave and return' },
  { do: 'open again' }
];

describe('saving to the account when the browser is wrong about the connection (0594)', () => {
  it(
    'keeps every answer once, and says that all is saved only when it is (C-SYNC-03)',
    async () => {
      const parameters: fc.Parameters<[Step[]]> = { ...runs(60), examples: [[WRONGLY_OFFLINE], [WRONGLY_ONLINE]] };
      await fc.assert(fc.asyncProperty(fc.array(step, { maxLength: 60, size: 'large' }), play), parameters);
    },
    timeLimit(120_000)
  );
});
