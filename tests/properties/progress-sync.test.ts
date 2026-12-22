/**
 * Progress sync between phones as a property (decisions 0114, 0115 and 0233): three phones run the app's own progress
 * code on their own IndexedDB and sync through the real Worker endpoint and learner store. fast-check writes the
 * story: who studies what, Undo, hides, personal expressions, settings, clocks set wrong, requests lost or doubled,
 * two tabs at once, weeks offline that let the store fold old batches into a checkpoint, and the store restored from
 * an older backup. However the story goes, every phone and a new phone signing in at the end must agree, and hold
 * every rating that was given and not undone. A failing story shrinks to the fewest steps that still break it.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { openSession } from '../../worker/src/sign-in/auth.ts';
import { syncProgress } from '../../worker/src/progress/progress.ts';
import { seal } from '../../apps/learner/src/lib/progress/progress-merge.ts';
import { d1, migratedDatabase } from '../../tools/quality/support/d1-sqlite.mjs';
import { learnerStores } from '../../tools/quality/support/learner-store.mjs';
import { CARDS, DAY, Failure, MINUTE, Phone, World, expectConverged } from '../../tools/quality/support/phones.mjs';
import { runs, timeLimit } from './property-runs.ts';

const START = Date.UTC(2026, 11, 1, 9);
const PERSONAL = ['u-a', 'u-b'];
const FAULTS = ['none', 'none', 'none', 'request lost', 'answer lost', 'sent twice', 'refused'] as const;
/** A restore from an older backup takes back every table of the store, whatever it holds; sign-in is another matter */
const SIGN_IN_TABLES = new Set(['sessions', 'legacy_closed']);

const phone = fc.nat(2);
/** What learners do and what goes wrong on the way, with every phone's clock right */
const common = [
  { weight: 3, arbitrary: fc.record({ do: fc.constant('wait'), ms: fc.integer({ min: 1, max: 30 * MINUTE }) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('wait'), ms: fc.integer({ min: 1, max: 3 * DAY }) }) },
  // Weeks without a sync: the store may fold batches older than 35 days into a checkpoint (decision 0233)
  { weight: 1, arbitrary: fc.record({ do: fc.constant('wait'), ms: fc.integer({ min: 20 * DAY, max: 40 * DAY }) }) },
  {
    weight: 8,
    arbitrary: fc.record({
      do: fc.constant('rate'),
      phone,
      card: fc.constantFrom(...CARDS, ...PERSONAL),
      grade: fc.constantFrom(1, 3, 3, 4)
    })
  },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('undo'), phone }) },
  {
    weight: 2,
    arbitrary: fc.record({ do: fc.constant('hide'), phone, card: fc.constantFrom(...CARDS), hidden: fc.boolean() })
  },
  {
    weight: 2,
    arbitrary: fc.record({ do: fc.constant('edit'), phone, id: fc.constantFrom(...PERSONAL), note: fc.string() })
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('delete'), phone, id: fc.constantFrom(...PERSONAL) }) },
  {
    weight: 1,
    arbitrary: fc.record({ do: fc.constant('setting'), phone, value: fc.constantFrom(5, 10, 15, 20) })
  },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('snapshot'), phone, estimate: fc.nat(1000) }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('seal'), phone }) },
  { weight: 6, arbitrary: fc.record({ do: fc.constant('sync'), phone, fault: fc.constantFrom(...FAULTS) }) },
  // Two tabs of the app on one phone sync at the same moment
  { weight: 1, arbitrary: fc.record({ do: fc.constant('race'), phone }) }
] as const;
/** The phone's clock is set again: it may jump back or ahead */
const clock = {
  weight: 1,
  arbitrary: fc.record({ do: fc.constant('clock'), phone, skew: fc.integer({ min: -2 * DAY, max: 2 * DAY }) })
} as const;
/** The store is backed up, and later restored from its latest backup */
const restore = [
  { weight: 1, arbitrary: fc.record({ do: fc.constant('backup') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('restore') }) }
] as const;
const step = fc.oneof(...common, clock, ...restore);
const story = (...extra: (typeof clock | (typeof restore)[number])[]) =>
  fc.array(fc.oneof(...common, ...extra) as typeof step, { maxLength: 120, size: 'large' });

type Step = typeof step extends fc.Arbitrary<infer S> ? S : never;

/** One account on a fresh Worker and store, its phones, and what they did */
async function account(skews: readonly number[]) {
  const shared = migratedDatabase(['ana']);
  const env: Record<string, unknown> = { SESSION_PEPPER: 'fixture'.repeat(6), OTP_DELIVERY: 'dev-log', DB: d1(shared) };
  const stores = learnerStores(env);
  env.LEARNERS = stores;
  const world = new World({
    account: 'ana',
    start: START,
    // The store's clock is the world's: weeks pass for it too
    post: async (request: unknown) => {
      const send = async () => {
        const res = await syncProgress(
          new Request('http://fluent.test/api/v1/progress/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: cookie },
            body: JSON.stringify(request)
          }),
          env as never,
          world.time
        ).catch((err: { status?: number }) => {
          if (typeof err?.status === 'number') throw new Failure(err.status);
          throw err;
        });
        if (!res.ok) throw new Failure(res.status);
        return res.json();
      };
      try {
        return await send();
      } catch (err) {
        if (!(err instanceof Failure) || err.status !== 401) throw err;
        // Away for longer than a session lasts: the learner signs in again, and the same request goes
        cookie = await signIn();
        return send();
      }
    },
    check: (actual: unknown, wanted: unknown, label: string) => expect(actual, label).toEqual(wanted)
  });
  const signIn = async () => (await openSession(env as never, 'ana', world.time, 'code')).split(';')[0]!;
  let cookie = await signIn();
  const phones = [] as Phone[];
  for (const [i, skew] of skews.entries()) phones.push(await Phone.open(world, 'abc'[i]!, skew));
  const server = stores.sql('ana');
  return {
    world,
    phones,
    server,
    close() {
      stores.close();
      shared.close();
    }
  };
}

async function play(steps: readonly Step[], skews: readonly number[]) {
  const { world, phones, server, close } = await account(skews);
  const opened: Phone[] = [...phones];
  let backup: Record<string, unknown[]> | null = null;
  /** The times each phone's clock showed when it did something: a phone never does two things in one millisecond */
  const used = new Map<Phone, Set<number>>(phones.map((p) => [p, new Set()]));
  try {
    for (const s of steps) {
      // Time passes between any two things that happen; two phones never act in the same millisecond
      world.time += 1;
      const p = 'phone' in s ? phones[s.phone]! : null;
      if (p) {
        while (used.get(p)!.has(p.now())) world.time += 1;
        used.get(p)!.add(p.now());
      }
      try {
        switch (s.do) {
          case 'wait':
            world.time += s.ms;
            break;
          case 'rate':
            await p!.rate(s.card, s.grade);
            break;
          case 'undo':
            await p!.undo();
            break;
          case 'hide':
            await p!.setHidden(s.card, s.hidden);
            break;
          case 'edit':
            await p!.savePersonal(s.id, { note: s.note });
            break;
          case 'delete':
            await p!.deletePersonal(s.id);
            break;
          case 'setting':
            await p!.setSetting('newPerDay', s.value);
            break;
          case 'snapshot':
            await p!.snapshot(s.estimate / 10);
            break;
          case 'seal':
            await seal(p!.db);
            break;
          case 'sync':
            await p!.sync(s.fault);
            break;
          case 'race': {
            const tab = new Phone(world, `${p!.name}, second tab`, p!.db, p!.skew);
            const results = await Promise.allSettled([p!.sync(), tab.sync()]);
            for (const r of results) if (r.status === 'rejected' && !(r.reason instanceof Failure)) throw r.reason;
            break;
          }
          case 'clock':
            p!.skew = s.skew;
            break;
          case 'backup':
            backup = Object.fromEntries(
              (server.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[])
                .filter(({ name }) => !SIGN_IN_TABLES.has(name))
                .map(({ name }) => [name, server.prepare(`SELECT * FROM ${name}`).all()])
            );
            break;
          case 'restore':
            if (!backup) break;
            for (const [table, rows] of Object.entries(backup)) {
              server.exec(`DELETE FROM ${table}`);
              for (const row of rows as Record<string, unknown>[]) {
                const columns = Object.keys(row);
                server
                  .prepare(`INSERT INTO ${table}(${columns}) VALUES (${columns.map(() => '?')})`)
                  .run(...(Object.values(row) as never[]));
              }
            }
            break;
        }
      } catch (err) {
        if (!(err instanceof Failure)) throw err;
      }
    }
    const folded = (server.prepare('SELECT COUNT(*) AS n FROM checkpoint').get() as { n: number }).n > 0;
    await expectConverged(world, phones, {
      // After a checkpoint a phone that was away holds only the ratings the account kept for it
      folded,
      restored: folded ? phones : [],
      open: async () => {
        const fresh = await Phone.open(world, 'new phone');
        opened.push(fresh);
        return fresh;
      }
    });
  } finally {
    for (const p of opened) await p.discard();
    close();
  }
}

describe('progress sync between phones (decisions 0114, 0115 and 0233)', () => {
  it(
    'ends with every phone agreeing, whatever they did and whatever went wrong on the way (C-SYNC-02)',
    async () => {
      await fc.assert(
        fc.asyncProperty(story(), async (steps) => {
          await play(steps, [0, 0, 0]);
        }),
        runs(40)
      );
    },
    timeLimit(120_000)
  );

  it(
    'ends with every phone agreeing when their clocks are wrong or set again',
    async () => {
      const skews = fc.tuple(
        fc.constantFrom(0, 3 * MINUTE + 17, -5 * MINUTE),
        fc.constantFrom(0, -2 * MINUTE - 5, 7 * 3_600_000),
        fc.constantFrom(0, -DAY, 2 * DAY)
      );
      await fc.assert(
        fc.asyncProperty(story(clock), skews, async (steps, phoneSkews) => {
          await play(steps, phoneSkews);
        }),
        runs(30)
      );
    },
    timeLimit(120_000)
  );

  it(
    'ends with every phone agreeing after the store is restored from an older backup',
    async () => {
      await fc.assert(
        fc.asyncProperty(story(...restore), async (steps) => {
          await play(steps, [0, 0, 0]);
        }),
        runs(30)
      );
    },
    timeLimit(120_000)
  );
});
