// Study reminders in bulk (decision 0572): every one that is due goes out within its minute, none twice, and a run that
// Cloudflare cuts short never bothers anyone again. The push services are stand-ins; the database is the real schema.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import worker from '../../worker/src/index.ts';
import { sendDueReminders } from '../../worker/src/reminders/reminders.ts';
import { DAY_MS, HOUR_MS, MINUTE_MS } from '@fluent/shared/time';
import { newVapidKeys } from '../release/vapid.mjs';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';

const NOW = Date.UTC(2026, 11, 23, 21);
const apple = (n) => 'https://web.push.apple.com/' + n;
const google = (n) => 'https://fcm.googleapis.com/fcm/send/' + n;
let db, env, phone, sent, answer, log;

beforeAll(() => {
  // Any P-256 key and 16 bytes do as a phone's; the same ones for all keeps this quick
  phone = { p256dh: newVapidKeys().publicKey, auth: Buffer.alloc(16, 7).toString('base64url') };
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  db = migratedDatabase(['ana']);
  const vapid = newVapidKeys();
  env = {
    DB: d1(db),
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    OWNER_EMAIL: 'owner@example.com'
  };
  sent = [];
  answer = () => new Response(null, { status: 201 });
  vi.stubGlobal('fetch', async (endpoint, init) => {
    const response = await answer(endpoint, init);
    sent.push(endpoint);
    return response;
  });
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const remind = (endpoint, { nextAt = NOW - MINUTE_MS, frequency = 'daily', failures = 0 } = {}) =>
  db
    .prepare('INSERT INTO push_subscriptions VALUES(?,?,?,?,?,?,?,NULL,0,0)')
    .run(endpoint, 'ana', phone.p256dh, phone.auth, frequency, nextAt, failures);
const row = (endpoint) =>
  db.prepare('SELECT next_at,failures,last_sent_at FROM push_subscriptions WHERE endpoint=?').get(endpoint);
const due = () => db.prepare('SELECT count(*) AS n FROM push_subscriptions WHERE next_at<=?').get(Date.now()).n;

it('sends every reminder that is due in one run, signs once per push service and keeps each one’s time of day', async () => {
  for (let i = 0; i < 90; i++) remind(i % 2 ? apple(i) : google(i), { nextAt: NOW - i * 1000 });
  remind(apple('weekly'), { frequency: 'weekly' });
  remind(apple('later'), { nextAt: NOW + 1000 });
  const sign = vi.spyOn(crypto.subtle, 'sign');
  expect(await sendDueReminders(env)).toEqual({ sent: 91, removed: 0, failed: 0 });
  expect(sent).toHaveLength(91);
  expect(new Set(sent).size).toBe(91);
  expect(sent).not.toContain(apple('later'));
  expect(sign).toHaveBeenCalledTimes(2);
  expect(row(apple(31))).toEqual({ next_at: NOW - 31_000 + DAY_MS, failures: 0, last_sent_at: NOW });
  expect(row(apple('weekly')).next_at).toBe(NOW - MINUTE_MS + 7 * DAY_MS);
  // Two short waits for the database for each 40 phones, and one to see that none is left
  expect(env.DB.counts.trips).toBeLessThanOrEqual(6);
});

it('with nothing due it asks once and says nothing', async () => {
  remind(apple('later'), { nextAt: NOW + 1000 });
  await sendDueReminders(env);
  expect([env.DB.counts.trips, sent, log.mock.calls]).toEqual([1, [], []]);
});

it('where a run may make only 50 requests, the rest stay due as they were and go the next minute', async () => {
  for (let i = 0; i < 75; i++) remind(apple(i), { nextAt: NOW - i * 1000, failures: 4 });
  let left = 50;
  answer = () => {
    if (--left < 0) throw new Error('Too many subrequests.');
    return new Response(null, { status: 201 });
  };
  expect(await sendDueReminders(env)).toEqual({ sent: 50, removed: 0, failed: 0 });
  expect(due()).toBe(25);
  const waiting = db.prepare('SELECT endpoint,next_at,failures FROM push_subscriptions WHERE next_at<=?').all(NOW);
  for (const { endpoint, next_at, failures } of waiting)
    expect([next_at, failures]).toEqual([NOW - Number(endpoint.split('/').at(-1)) * 1000, 4]);
  vi.setSystemTime(NOW + MINUTE_MS);
  left = 50;
  expect((await sendDueReminders(env)).sent).toBe(25);
  expect(new Set(sent).size).toBe(75);
  expect(sent).toHaveLength(75);
});

it('two runs at the same time share the reminders and never send one twice', async () => {
  for (let i = 0; i < 130; i++) remind(apple(i));
  const [a, b] = await Promise.all([sendDueReminders(env), sendDueReminders(env)]);
  expect(a.sent + b.sent).toBe(130);
  expect(Math.min(a.sent, b.sent)).toBeGreaterThan(0);
  expect(new Set(sent).size).toBe(130);
  expect(sent).toHaveLength(130);
});

it('a run that stops before it writes the outcome reminds nobody again until tomorrow', async () => {
  for (let i = 0; i < 10; i++) remind(apple(i));
  const { batch } = env.DB;
  let batches = 0;
  env.DB.batch = async (list) => {
    if (++batches === 2) throw new Error('stopped');
    return batch(list);
  };
  await expect(sendDueReminders(env)).rejects.toThrow('stopped');
  expect(sent).toHaveLength(10);
  vi.setSystemTime(NOW + MINUTE_MS);
  expect((await sendDueReminders(env)).sent).toBe(0);
  vi.setSystemTime(NOW + DAY_MS);
  expect((await sendDueReminders(env)).sent).toBe(10);
});

it('forgets an address that is gone, tries a failed one in an hour and gives up after five', async () => {
  remind(apple('gone'));
  remind(apple('down'), { failures: 1 });
  remind(apple('dead'), { failures: 4 });
  remind(apple('unreachable'));
  answer = (endpoint) => {
    if (endpoint.endsWith('unreachable')) throw new TypeError('network');
    return new Response(null, { status: endpoint.endsWith('gone') ? 410 : 500 });
  };
  expect(await sendDueReminders(env)).toEqual({ sent: 0, removed: 2, failed: 2 });
  expect([row(apple('gone')), row(apple('dead'))]).toEqual([undefined, undefined]);
  expect(row(apple('down'))).toEqual({ next_at: NOW + HOUR_MS, failures: 2, last_sent_at: null });
  expect(row(apple('unreachable'))).toEqual({ next_at: NOW + HOUR_MS, failures: 1, last_sent_at: null });
});

it('a learner who studies or turns reminders off while one is on its way keeps that choice', async () => {
  for (const name of ['studied', 'off', 'gone-then-back']) remind(apple(name));
  answer = (endpoint) => {
    if (endpoint.endsWith('off')) db.exec(`DELETE FROM push_subscriptions WHERE endpoint='${endpoint}'`);
    else db.exec(`UPDATE push_subscriptions SET next_at=${NOW + 3 * DAY_MS} WHERE endpoint='${endpoint}'`);
    return new Response(null, { status: endpoint.endsWith('back') ? 410 : 201 });
  };
  await sendDueReminders(env);
  expect(row(apple('studied')).next_at).toBe(NOW + 3 * DAY_MS);
  expect(row(apple('off'))).toBeUndefined();
  expect(row(apple('gone-then-back')).next_at).toBe(NOW + 3 * DAY_MS);
});

it('stops taking more before the next minute’s run is due', async () => {
  for (let i = 0; i < 200; i++) remind(apple(i));
  answer = () => {
    vi.advanceTimersByTime(700);
    return new Response(null, { status: 201 });
  };
  expect((await sendDueReminders(env)).sent).toBe(80);
  expect(due()).toBe(120);
});

it('the minute’s run sends them after the mail, also when the mail fails, and the ten-minute run does not', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  remind(apple('one'));
  env.OTP_DELIVERY = 'email';
  const { prepare } = env.DB;
  env.DB.prepare = (sql) => {
    if (sql.includes('UPDATE mail_state SET consumer')) throw new Error('mail');
    return prepare(sql);
  };
  const run = async (cron) => {
    let work;
    await worker.scheduled({ cron, scheduledTime: NOW }, env, { waitUntil: (p) => (work = p) });
    await work;
  };
  await run('*/10 * * * *').catch(() => undefined);
  expect(sent).toEqual([]);
  await expect(run('* * * * *')).rejects.toThrow('mail');
  expect(sent).toEqual([apple('one')]);
});
