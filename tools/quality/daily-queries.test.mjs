// How often a learner's ordinary day waits for the one database everyone shares (decision 0571). At a million learners
// a month that is what fills first, so each step's number is written down here and may only change on purpose.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import worker from '../../worker/src/index.ts';
import { openSession } from '../../worker/src/sign-in/sessions.ts';
import { emptyDay } from '@fluent/shared/usage';
import { PROGRESS_FORMAT } from '@fluent/shared/progress-sync';
import { DAY_MS, HOUR_MS, utcDay } from '@fluent/shared/time';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { learnerStores } from './support/learner-store.mjs';

const YESTERDAY = Date.UTC(2026, 11, 22, 21);
const MORNING = Date.UTC(2026, 11, 23, 8);
const ORIGIN = 'https://fixture.invalid';
let db, env, cookies;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: YESTERDAY });
  db = migratedDatabase(['ana', 'rui']);
  env = {
    DB: d1(db),
    SESSION_PEPPER: 'session'.repeat(5),
    OTP_PEPPER: 'otp'.repeat(12),
    OTP_DELIVERY: 'email',
    VAPID_PUBLIC_KEY: 'public',
    VAPID_PRIVATE_KEY: 'private',
    VAPID_SUBJECT: 'mailto:owner@example.com'
  };
  env.LEARNERS = learnerStores(env);
  cookies = {};
  for (const id of ['ana', 'rui']) {
    cookies[id] = (await openSession(env, id, YESTERDAY, 'code')).split(';')[0];
    await sync(id);
    await usage(id);
  }
});
afterEach(() => {
  env.LEARNERS.close();
  db.close();
  vi.useRealTimers();
});

async function send(id, method, path, body) {
  const after = [];
  const answer = await worker.fetch(
    new Request(ORIGIN + path, {
      method,
      headers: { Origin: ORIGIN, Cookie: cookies[id], 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {})
    }),
    env,
    { waitUntil: (work) => after.push(work) }
  );
  await Promise.all(after);
  expect([path, answer.status]).toEqual([path, 200]);
}
const sync = (id) => send(id, 'POST', '/api/v1/progress/sync', { accountId: id, v: PROGRESS_FORMAT, cursor: 0 });
const me = (id) => send(id, 'GET', '/api/v1/me');
let revision = 0;
const usage = (id) => {
  const day = utcDay(Date.now());
  const data = { ...emptyDay(day), counters: { 'session.count': 1, 'rate.knew': 20 } };
  const installId = `00000000-0000-4000-8000-${id === 'ana' ? '000000000001' : '000000000002'}`;
  return send(id, 'POST', '/api/v1/usage', { accountId: id, installId, days: [{ day, revision: ++revision, data }] });
};
const reminder = (id) =>
  send(id, 'PUT', '/api/v1/push-subscriptions', {
    endpoint: 'https://web.push.apple.com/' + id,
    p256dh: 'B' + 'A'.repeat(86),
    auth: 'A'.repeat(22),
    frequency: 'daily',
    nextAt: Date.now() + DAY_MS
  });

/** Trips to D1 for each step, on a Worker that other learners keep busy: what it keeps for a minute is there */
async function trips(...steps) {
  const counted = [];
  for (const step of steps) {
    await sync('rui');
    await usage('rui');
    const before = env.DB.counts.trips;
    await step('ana');
    counted.push(env.DB.counts.trips - before);
  }
  return counted;
}

it('a normal day waits for it three times, four with a reminder', async () => {
  vi.setSystemTime(MORNING);
  // The day's first save looks the account up and notes the visit. The daily account check looks again.
  expect(await trips(sync, me, usage, sync, sync, reminder)).toEqual([2, 1, 0, 0, 0, 1]);
});

it('coming back later in the day adds one', async () => {
  vi.setSystemTime(MORNING);
  await trips(sync, me, usage);
  vi.setSystemTime(MORNING + 3 * HOUR_MS);
  expect(await trips(sync, usage, sync)).toEqual([1, 0, 0]);
  const seen = db.prepare("SELECT last_seen_at AS at,invitation_day AS day FROM users WHERE id='ana'").get();
  expect(seen).toEqual({ at: MORNING + 3 * HOUR_MS, day: Math.floor(MORNING / DAY_MS) });
});
