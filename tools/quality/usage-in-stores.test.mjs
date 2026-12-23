// Usage reports in each account's own store (decision 0570): the move out of D1, and what must hold at its edges. The
// stories where answers get lost, objects restart and the older Worker still writes are the property test's
// (tests/properties/usage-totals.test.ts); each test here is one situation it cannot meet, with its numbers worked out.
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import worker from '../../worker/src/index.ts';
import { usageReport } from '../../worker/src/usage/usage.ts';
import { sendChanges, settleNow } from '../../worker/src/usage/usage-tally.ts';
import { openSession } from '../../worker/src/sign-in/sessions.ts';
import { DAY_MS, HOUR_MS, utcDay } from '@fluent/shared/time';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { learnerStores } from './support/learner-store.mjs';

const NOW = Date.UTC(2026, 11, 23, 9);
const ORIGIN = 'https://fixture.invalid';
const PHONE = '00000000-0000-4000-8000-000000000001';
const TABLET = '00000000-0000-4000-8000-000000000002';
let db, env, cookies;

const ago = (n) => utcDay(Date.now() - n * DAY_MS);
/** A day's report as a phone writes it: one session and some answers, unless told otherwise */
const report = (day, counters = { 'session.count': 1, 'rate.knew': 10 }, more = {}) => ({
  schema: 1,
  day,
  counters,
  timings: {},
  context: { release: '12·a1b2c3d4', platform: 'ios' },
  errors: [],
  ...more
});

function site(database) {
  db = database;
  env = { DB: d1(db), SESSION_PEPPER: 'session'.repeat(5), OTP_PEPPER: 'otp'.repeat(12), OTP_DELIVERY: 'email' };
  env.LEARNERS = learnerStores(env);
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  site(migratedDatabase(['ana', 'rui']));
  cookies = {};
});
afterEach(() => {
  env.LEARNERS.close();
  env.USAGE_TALLY.close();
  db.close();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function upload(id, days, installId = PHONE, revision = 1) {
  cookies[id] ??= (await openSession(env, id, Date.now(), 'code')).split(';')[0];
  return worker.fetch(
    new Request(ORIGIN + '/api/v1/usage', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: cookies[id], 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: id, installId, days: days.map((data) => ({ day: data.day, revision, data })) })
    }),
    env,
    { waitUntil: () => {} }
  );
}
const accepted = async (...args) => {
  const answer = await upload(...args);
  expect(answer.status).toBe(200);
  return (await answer.json()).accepted.map(({ day }) => day);
};
const admin = async (days = 30) => (await usageReport(env, new URL(`${ORIGIN}/?days=${days}`))).json();
const group = (kind, day) =>
  JSON.parse(db.prepare('SELECT counts FROM admin_counts WHERE kind=? AND day=?').get(kind, day)?.counts ?? '{}');
const member = (id) => db.prepare('SELECT days,studied,uploaded FROM usage_members WHERE user_id=?').get(id);
/** A report the Worker before this one kept in D1, where triggers counted it */
const inDatabase = (id, install, data, revision = 1) =>
  db
    .prepare('INSERT INTO usage_days VALUES(?,?,?,?,?,?)')
    .run(id, install, data.day, revision, Date.parse(data.day) + 20 * HOUR_MS, JSON.stringify(data));

/** A database as the Worker before 0570 left it, then every migration since */
function movedFrom(fill) {
  env.LEARNERS.close();
  env.USAGE_TALLY.close();
  db.close();
  site(migratedDatabase(['ana', 'rui'], 21));
  fill();
  const migrations = new URL('../../worker/migrations/', import.meta.url);
  for (const name of readdirSync(migrations).sort())
    if (Number(name.slice(0, 4)) > 21) db.exec(readFileSync(new URL(name, migrations), 'utf8'));
}

it('a day the old cleanup had closed reads the same as the others', async () => {
  const counters = { 'session.count': 3, 'rate.knew': 20, 'study.done': 1 };
  const launchMs = [1, 0, 2];
  movedFrom(() =>
    db
      .prepare('INSERT INTO usage_totals VALUES(?,?,?,?,?)')
      .run(
        ago(40),
        2,
        JSON.stringify({ ios: { counters, timings: { launchMs } }, android: { counters: {}, timings: {} } }),
        JSON.stringify({ finished: 1, half: 1 }),
        '[]'
      )
  );
  expect(group('day', ago(40))).toEqual({
    learners: 2,
    finished: 1,
    half: 1,
    ios: 1,
    android: 1,
    'ios:session.count': 3,
    'ios:rate.knew': 20,
    'ios:study.done': 1,
    'ios:launchMs': 1,
    'ios:launchMs:0': 1,
    'ios:launchMs:2': 2
  });
  const { daily, totals, plans } = await admin(90);
  expect(daily).toEqual([{ day: ago(40), learners: 2, sessions: 3, activeMs: 0, reviews: 20 }]);
  expect(totals.counters).toEqual(counters);
  expect(totals.timings.launchMs.counts.slice(0, 3)).toEqual(launchMs);
  expect(plans).toMatchObject({ finished: 1, half: 1 });
});

it('reports kept in D1 come along once: the totals stay, corrections apply, and the older Worker cannot change them', async () => {
  movedFrom(() => {
    for (const n of [3, 2, 1]) inDatabase('ana', PHONE, report(ago(n)));
  });
  expect(await accepted('ana', [report(ago(0))])).toEqual([ago(0)]);
  await settleNow(env);
  for (const n of [3, 2, 1, 0]) expect(group('day', ago(n))).toMatchObject({ learners: 1, 'ios:rate.knew': 10 });
  expect(member('ana')).toEqual({ days: 4, studied: ago(0), uploaded: ago(0) });

  // The phone corrects a day it had sent before the move
  await accepted('ana', [report(ago(1), { 'session.count': 2, 'rate.knew': 30 })], PHONE, 2);
  await settleNow(env);
  expect(group('day', ago(1))).toMatchObject({ learners: 1, ios: 1, 'ios:rate.knew': 30 });
  expect(member('ana').days).toBe(4);

  expect(() => inDatabase('ana', TABLET, report(ago(0)))).toThrow('These reports are in the learner store');
  // Someone whose phone has not reported since the move is still counted the old way
  inDatabase('rui', TABLET, report(ago(0)));
  expect(group('day', ago(0))).toMatchObject({ learners: 2, 'ios:rate.knew': 20 });
});

it('a phone two accounts shared counts for both of them once each has moved', async () => {
  movedFrom(() => {
    inDatabase('ana', PHONE, report(ago(2)));
    inDatabase('rui', PHONE, report(ago(1)));
  });
  const phones = () => [2, 1, 0].map((n) => group('phone', ago(n))['health:phones'] ?? 0);
  expect(phones()).toEqual([0, 1, 0]);
  await accepted('ana', [report(ago(0))]);
  await accepted('rui', [report(ago(0))]);
  await settleNow(env);
  expect(phones()).toEqual([0, 0, 2]);
});

it('an account with more reports than one request may copy goes on where it stopped', async () => {
  movedFrom(() => {
    db.exec('BEGIN');
    for (let phone = 0; phone < 36; phone++)
      for (let n = 1; n <= 30; n++)
        inDatabase('ana', `00000000-0000-4000-8000-0000000001${String(phone).padStart(2, '0')}`, report(ago(n)));
    db.exec('COMMIT');
  });
  const first = await upload('ana', [report(ago(0))]);
  expect(first.status).toBe(503);
  expect(Number(first.headers.get('Retry-After'))).toBeGreaterThan(0);
  await accepted('ana', [report(ago(0))]);
  await settleNow(env);
  expect(group('day', ago(1))).toMatchObject({ learners: 1, ios: 36 });
  expect(member('ana').days).toBe(31);
});

it('takes 48 uploads a day from one account, says when to come back, and takes more the next day', async () => {
  for (let i = 1; i <= 48; i++) await accepted('ana', [report(ago(0), { 'session.count': i })], PHONE, i);
  const refused = await upload('ana', [report(ago(0), { 'session.count': 99 })], PHONE, 99);
  expect(refused.status).toBe(429);
  expect(refused.headers.get('Retry-After')).toBe(String(DAY_MS / 1000));
  vi.setSystemTime(NOW + DAY_MS);
  await accepted('ana', [report(ago(1), { 'session.count': 99 })], PHONE, 99);
  await settleNow(env);
  expect(group('day', ago(1))).toMatchObject({ learners: 1, 'ios:session.count': 99 });
});

it('answers for a day outside the month, so the phone lets go of it, and counts nothing', async () => {
  expect(await accepted('ana', [report(ago(45)), report(ago(-3)), report(ago(0))])).toEqual([ago(45), ago(-3), ago(0)]);
  await settleNow(env);
  expect(group('day', ago(45))).toEqual({});
  expect(group('day', ago(-3))).toEqual({});
  expect(member('ana')).toEqual({ days: 1, studied: ago(0), uploaded: ago(0) });
});

it('reports go after their month without the phone, and what they counted stays', async () => {
  await accepted('ana', [report(ago(1)), report(ago(0))]);
  await settleNow(env);
  const first = ago(1);
  const { storage, ring } = env.LEARNERS.get('ana');
  const due = storage.alarm;
  // Nothing new to wait for, so the alarm is not written again
  const set = storage.alarmsSet;
  await accepted('ana', [report(ago(0))]);
  expect([storage.alarm, storage.alarmsSet]).toEqual([due, set]);

  vi.setSystemTime(due);
  await ring(due);
  expect(storage.sql.exec('SELECT day FROM usage_days').toArray()).toEqual([{ day: utcDay(NOW) }]);
  await accepted('ana', [report(ago(0))]);
  await settleNow(env);
  expect(group('day', first)).toMatchObject({ learners: 1, 'ios:rate.knew': 10 });
  expect(member('ana')).toEqual({ days: 3, studied: ago(0), uploaded: ago(0) });
});

it('with the tally away the phone is still answered, and its store brings the numbers within the hour', async () => {
  const tally = env.USAGE_TALLY;
  env.USAGE_TALLY = { idFromName: (name) => name, get: () => ({ fetch: async () => Promise.reject(Error('away')) }) };
  await accepted('ana', [report(ago(0))]);
  env.USAGE_TALLY = tally;
  await settleNow(env);
  expect(group('day', ago(0))).toEqual({});
  const { storage, ring } = env.LEARNERS.get('ana');
  expect(storage.alarm).toBe(NOW + HOUR_MS);
  vi.setSystemTime(storage.alarm);
  await ring(storage.alarm);
  await settleNow(env);
  expect(group('day', utcDay(NOW))).toMatchObject({ learners: 1, 'ios:rate.knew': 10 });
});

it('brings the reports of 1,200 phones to D1 in three trips', async () => {
  const change = [1, [['day', ago(0), { learners: 1, 'ios:rate.knew': 10 }]], [1, ago(0), ago(0)]];
  for (let i = 0; i < 1200; i++) await sendChanges(env, { account: `phone-${i}`, changes: JSON.stringify([change]) });
  const { counts } = env.DB;
  const before = counts.trips;
  await settleNow(env);
  expect(counts.trips - before).toBe(3);
  expect(group('day', ago(0))).toEqual({ learners: 1200, 'ios:rate.knew': 12_000 });
});

it('goes on counting after D1 is brought back to an earlier moment', async () => {
  await accepted('ana', [report(ago(0))]);
  await settleNow(env);
  const earlier = { ...db.prepare('SELECT through FROM usage_settled').get(), counts: group('day', ago(0)) };
  await accepted('ana', [report(ago(0), { 'session.count': 2, 'rate.knew': 15 })], PHONE, 2);
  await settleNow(env);
  db.prepare('UPDATE usage_settled SET through=?').run(earlier.through);
  db.prepare("UPDATE admin_counts SET counts=? WHERE kind='day' AND day=?").run(JSON.stringify(earlier.counts), ago(0));
  await accepted('rui', [report(ago(0))], TABLET);
  await settleNow(env);
  expect(group('day', ago(0))).toMatchObject({ learners: 2, 'ios:rate.knew': 20 });
});

it('a group keeps its 3,000 largest counts, so made-up names cannot grow it past what Admin can read', async () => {
  const names = (area, from) =>
    Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`${area}.count${from + i}`, 1]));
  for (let i = 0; i < 12; i++)
    await accepted(
      'ana',
      [report(ago(0), { 'session.count': 5, ...names('made', i * 300) })],
      `00000000-0000-4000-8000-0000000002${String(i).padStart(2, '0')}`
    );
  await settleNow(env);
  const kept = group('day', ago(0));
  expect(Object.keys(kept)).toHaveLength(3000);
  expect(kept).toMatchObject({ ios: 12, 'ios:session.count': 60, 'ios:made.count0': 1 });
});

it('forgets a deleted account everywhere, and keeps the anonymous totals of its days', async () => {
  await accepted('ana', [report(ago(0))]);
  await settleNow(env);
  const seen = () => env.USAGE_TALLY.sql('tally').prepare('SELECT count(*) AS n FROM seen').get().n;
  expect(seen()).toBe(1);
  db.exec("DELETE FROM users WHERE id='ana'");
  expect(db.prepare('SELECT count(*) AS n FROM store_removals').get().n).toBe(1);
  let work;
  await worker.scheduled({ cron: '*/10 * * * *', scheduledTime: Date.now() }, env, { waitUntil: (p) => (work = p) });
  await work;
  expect(db.prepare('SELECT count(*) AS n FROM store_removals').get().n).toBe(0);
  expect(seen()).toBe(0);
  expect(member('ana')).toBeUndefined();
  expect(group('day', ago(0))).toMatchObject({ learners: 1, 'ios:rate.knew': 10 });
  expect(env.LEARNERS.get('ana').storage.sql.exec('SELECT 1 FROM usage_state').toArray()).toEqual([]);
});
