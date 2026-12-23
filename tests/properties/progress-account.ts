/** The account that the properties of progress sync share: the Worker's endpoint and learner store, in memory. */
import { expect } from 'vitest';
import { openSession } from '../../worker/src/sign-in/auth.ts';
import { syncProgress } from '../../worker/src/progress/progress.ts';
import { d1, migratedDatabase } from '../../tools/quality/support/d1-sqlite.mjs';
import { learnerStores } from '../../tools/quality/support/learner-store.mjs';
import { Failure, Phone, World } from '../../tools/quality/support/phones.mjs';

export const START = Date.UTC(2026, 11, 1, 9);

/** One account on a fresh Worker and store, its phones, and what they did */
export async function progressAccount(skews: readonly number[]) {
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
