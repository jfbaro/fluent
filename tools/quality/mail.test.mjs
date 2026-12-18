import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { learnerStores } from './support/learner-store.mjs';
import { drainMail, deliver } from '../../worker/src/mail.ts';
import { requestCode, verifyCode } from '../../worker/src/auth.ts';
import { unseal } from '../../worker/src/mail-envelope.ts';

let db, env, requests, respond;
const start = Date.UTC(2026, 11, 18, 11, 10);
const count = (sql) => db.prepare(sql).all();
const ok = () => new Response('{}');
const fail = (name, status = 429) => new Response(JSON.stringify({ name }), { status });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(start);
  db = migratedDatabase();
  env = {
    DB: d1(db),
    OTP_DELIVERY: 'email',
    MAIL_SLOTS: 7,
    OTP_PEPPER: crypto.randomUUID(),
    SESSION_PEPPER: crypto.randomUUID(),
    SENDER_EMAIL: 'codes@example.com',
    RESEND_API_KEY: 'test-only'
  };
  env.LEARNERS = learnerStores(env);
  requests = [];
  respond = ok;
  vi.stubGlobal('fetch', async (url, init) => {
    requests.push({ url, time: Date.now(), key: init.headers['Idempotency-Key'], body: JSON.parse(init.body) });
    return respond();
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  env.LEARNERS.close();
  db.close();
});
const note = (i, site = env) =>
  deliver(
    site,
    { to: 'admin@example.org', subject: 'Test', text: 'Test ' + i },
    { id: crypto.randomUUID(), addressMac: null, newAddress: false }
  );
const email = 'member@fixture.work';
const req = (code) =>
  new Request('https://fixture.invalid/api/v1/auth/request', { method: 'POST', body: JSON.stringify({ email, code }) });
const ask = () => requestCode(req(), env);
it('shares seven plus one slots across both sites even at a second boundary, and batches the overflow', async () => {
  const other = migratedDatabase();
  const staging = { ...env, DB: d1(other), MAIL_SLOTS: 1 };
  vi.setSystemTime(start + 999);
  const results = await Promise.all(Array.from({ length: 113 }, (_, i) => note(i, i < 2 ? staging : env)));
  expect(results.filter((r) => r.status === 'sent')).toHaveLength(8);
  expect(results.filter((r) => r.status === 'queued')).toHaveLength(105);
  vi.setSystemTime(start + 1001);
  expect((await note(115)).status).toBe('queued');
  expect(requests).toHaveLength(8);
  vi.setSystemTime(start + 2001);
  await Promise.all([drainMail(env), drainMail(env), drainMail(staging)]);
  expect(
    requests
      .filter((r) => r.url.endsWith('/batch'))
      .map((r) => r.body.length)
      .sort((a, b) => b - a)
  ).toEqual([100, 5]);
  for (const r of requests)
    expect(requests.filter((x) => x.time >= r.time && x.time < r.time + 1000).length).toBeLessThanOrEqual(8);
  expect(count('SELECT * FROM mail_queue')).toEqual([]);
  other.close();
});
it('keeps one sealed code during a long wait, then starts its ten minutes and allows one sign-in', async () => {
  respond = () => fail('rate_limit_exceeded');
  expect((await (await ask()).json()).waitSeconds).toBeGreaterThan(0);
  const row = count('SELECT * FROM mail_queue')[0];
  const first = requests[0];
  const code = first.body.subject.slice(0, 6);
  expect(row.envelope).not.toContain(email);
  await expect(unseal(env, 'different', row.envelope)).rejects.toThrow();
  await expect(verifyCode(req(code), env)).rejects.toMatchObject({ code: 'CODE_EXPIRED' });
  vi.setSystemTime(start + 630000);
  expect((await (await ask()).json()).waitSeconds).toBeGreaterThan(600);
  expect(count('SELECT * FROM otp_challenges')).toHaveLength(1);
  respond = ok;
  await drainMail(env);
  expect(requests[1].key).toBe(first.key);
  expect(count('SELECT * FROM mail_queue')).toEqual([]);
  expect(count('SELECT expires_at FROM otp_challenges')[0].expires_at).toBe(start + 1230000);
  vi.setSystemTime(start + 1229999);
  expect((await verifyCode(req(code), env)).ok).toBe(true);
  await expect(verifyCode(req(code), env)).rejects.toMatchObject({ code: 'CODE_EXPIRED' });
});
it('paces the header fallback, discards cancelled challenges, and records undelivered mail after an hour', async () => {
  respond = () => fail('invalid_parameter', 422);
  await ask();
  vi.setSystemTime(start + 3000);
  respond = ok;
  await drainMail(env);
  expect(requests[1].body.headers).toBeUndefined();
  expect(requests[1].key).toBe(requests[0].key + '/plain');
  vi.setSystemTime(start + 65000);
  respond = () => {
    throw Error('offline');
  };
  await ask();
  db.exec('UPDATE otp_challenges SET consumed_at=10');
  vi.setSystemTime(start + 70000);
  await drainMail(env);
  expect(requests.length).toBe(3);
  expect(count('SELECT * FROM mail_queue')).toEqual([]);
  await note(1);
  vi.setSystemTime(start + 3700000);
  await drainMail(env);
  expect(count("SELECT count FROM security_days WHERE event='email.expired'")[0].count).toBe(1);
});
it('holds an in-flight permit until a full second after the reply', async () => {
  env.MAIL_SLOTS = 1;
  let finish;
  respond = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const slow = note(1);
  await vi.waitFor(() => expect(finish).toBeDefined());
  vi.setSystemTime(start + 4500);
  expect((await note(2)).status).toBe('queued');
  finish(ok());
  await slow;
  vi.setSystemTime(start + 5499);
  expect((await note(3)).status).toBe('queued');
  expect(requests).toHaveLength(1);
});
it('a retry for somebody else never holds a new code back (R270)', async () => {
  respond = () => fail('internal_server_error', 500);
  expect((await note(1)).status).toBe('queued');
  vi.setSystemTime(start + 1001);
  respond = ok;
  expect(await note(2)).toEqual({ status: 'sent' });
  expect(requests).toHaveLength(2);
  expect(count('SELECT attempts FROM mail_queue')).toEqual([{ attempts: 1 }]);
});
it('answers as soon as Resend accepts the code, then records the delivery (R271)', async () => {
  const batch = env.DB.batch;
  let record;
  respond = () => {
    vi.spyOn(env.DB, 'batch').mockImplementationOnce(
      (statements) => new Promise((resolve) => (record = () => resolve(batch(statements))))
    );
    return ok();
  };
  const work = [];
  const answer = await requestCode(req(), env, { waitUntil: (promise) => work.push(promise) });
  expect(await answer.json()).toEqual({ accepted: true });
  expect(requests).toHaveLength(1);
  record();
  await Promise.all(work);
  expect(count('SELECT * FROM mail_queue')).toEqual([]);
  expect((await verifyCode(req(requests[0].body.subject.slice(0, 6)), env)).ok).toBe(true);
});
it('a delivery whose record was lost keeps its code under the same key', async () => {
  respond = () => {
    vi.spyOn(env.DB, 'batch').mockRejectedValueOnce(Error('D1_ERROR'));
    return ok();
  };
  const work = [];
  expect((await requestCode(req(), env, { waitUntil: (promise) => work.push(promise) })).ok).toBe(true);
  await Promise.all(work);
  respond = ok;
  vi.setSystemTime(start + 60000);
  await drainMail(env);
  // Resend delivers one email per key
  expect(requests).toHaveLength(2);
  expect(requests[1].key).toBe(requests[0].key);
  expect((await verifyCode(req(requests[0].body.subject.slice(0, 6)), env)).ok).toBe(true);
});
it('returns a retry time only for quota and shares it with the next caller', async () => {
  respond = () => fail('monthly_quota_exceeded');
  await expect(ask()).rejects.toMatchObject({ code: 'EMAIL_QUOTA_REACHED', retryAfter: 3600 });
  expect(await note(1)).toEqual({ status: 'later', reason: 'quota', retryAfterSeconds: 3600 });
  expect(requests).toHaveLength(1);
});

it('turns on only above one minute, keeps fifteen quiet minutes, and respects the owner', async () => {
  const { mailLoad } = await import('../../worker/src/mail.ts');
  respond = () => fail('rate_limit_exceeded');
  await ask();
  expect(await mailLoad(env, start + 60000)).toMatchObject({ mode: 'automatic', active: false });
  expect((await mailLoad(env, start + 60001)).active).toBe(true);
  vi.setSystemTime(start + 70000);
  respond = ok;
  await drainMail(env);
  expect((await mailLoad(env, start + 969999)).active).toBe(true);
  expect((await mailLoad(env, start + 970000)).active).toBe(false);
  db.exec("INSERT INTO app_settings VALUES('highLoad','off',0,null)");
  expect((await mailLoad(env, start + 71000)).active).toBe(false);
  db.exec("UPDATE app_settings SET value='on' WHERE key='highLoad'");
  expect((await mailLoad(env, start + 990000)).active).toBe(true);
  vi.setSystemTime(start + 80000);
  await expect(ask()).rejects.toMatchObject({ status: 429, retryAfter: 40 });
});

it('uses only the site switch on a relay day and shares the answer across requests to the same learner store', async () => {
  const { currentLoad, backgroundLoad } = await import('../../worker/src/high-load.ts');
  env.OTP_DELIVERY = 'admin-relay';
  db.exec("INSERT INTO app_settings VALUES('highLoad','on',0,null)");
  const query = vi.spyOn(env.DB, 'prepare');
  expect(await currentLoad(env, start)).toMatchObject({ mode: 'on', active: true, waitSeconds: 0 });
  const ctx = { waitUntil: vi.fn() };
  expect(backgroundLoad({ ...env }, ctx)).toBe(true);
  expect(ctx.waitUntil).not.toHaveBeenCalled();
  expect(query.mock.calls.flat().join(' ')).not.toMatch(/mail_queue|mail_state/);
});

it('keeps two live codes through a refused reservation and retires the oldest on the next issue', async () => {
  const key = 'test';
  const { keepPrevious, challenge } = await import('../../worker/src/code-mail.ts');
  const issue = (id, when, ticket = null) =>
    env.DB.batch([keepPrevious(env, key, when, ticket), challenge(env, id, key, null, id, null, when, null, !!ticket)]);
  await issue('one', start);
  await issue('two', start + 1);
  const live = () =>
    count('SELECT id FROM otp_challenges WHERE consumed_at IS NULL ORDER BY created_at').map((r) => r.id);
  await issue('missing', start + 2, 'missing');
  expect(live()).toEqual(['one', 'two']);
  await issue('three', start + 3);
  expect(live()).toEqual(['two', 'three']);
});
