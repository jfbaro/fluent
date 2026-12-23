import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { learnerStores } from './support/learner-store.mjs';
import { drainMail, deliver } from '../../worker/src/mail/mail.ts';
import { requestCode, verifyCode } from '../../worker/src/sign-in/auth.ts';
import { unseal } from '../../worker/src/mail/mail-envelope.ts';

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
  vi.restoreAllMocks();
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
it('a code that could not leave at once leaves by itself a moment later, without the minute tick (0240)', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout'], now: start });
  respond = () => fail('internal_server_error', 500);
  const work = [];
  const answer = await requestCode(req(), env, { waitUntil: (promise) => work.push(promise) });
  expect((await answer.json()).waitSeconds).toBeGreaterThan(0);
  respond = ok;
  await vi.advanceTimersByTimeAsync(5000);
  await Promise.all(work);
  expect(requests).toHaveLength(2);
  expect(count('SELECT * FROM mail_queue')).toEqual([]);
});
it('a retry for somebody else never holds a new code back (R270)', async () => {
  // Hold the retry until 1,500 ms. The real delay can be as short as 1,000 ms (0298).
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  respond = () => fail('internal_server_error', 500);
  expect((await note(1)).status).toBe('queued');
  vi.setSystemTime(start + 1001);
  respond = ok;
  expect(await note(2)).toEqual({ status: 'sent' });
  expect(requests).toHaveLength(2);
  expect(count('SELECT attempts FROM mail_queue')).toEqual([{ attempts: 1 }]);
});
it('a retry keeps its place as soon as it is due (R299)', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  respond = () => fail('internal_server_error', 500);
  expect((await note(1)).status).toBe('queued');
  expect(count('SELECT due_at FROM mail_queue')).toEqual([{ due_at: start + 1000 }]);
  respond = ok;
  vi.setSystemTime(start + 999);
  expect(await note(2)).toEqual({ status: 'sent' });
  vi.setSystemTime(start + 1000);
  expect((await note(3)).status).toBe('queued');
  expect(requests).toHaveLength(2);
  expect(count('SELECT attempts FROM mail_queue ORDER BY attempts')).toEqual([{ attempts: 0 }, { attempts: 1 }]);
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
it('sends a batch whose reply was lost again unchanged, under its own key, apart from newer mail (R273)', async () => {
  vi.setSystemTime(start + 999);
  await Promise.all(Array.from({ length: 12 }, (_, i) => note(i)));
  expect(requests).toHaveLength(7);
  vi.setSystemTime(start + 2001);
  // Tried before, so its next try is due after this consumer's run ends
  db.exec('UPDATE mail_queue SET attempts=3');
  respond = () => {
    throw Error('Reply lost after Resend took the batch');
  };
  await drainMail(env);
  const lost = requests.at(-1);
  expect(lost.body).toHaveLength(5);
  // Newer mail waits in line, due before the lost batch's retry
  vi.setSystemTime(start + 2002);
  respond = ok;
  await Promise.all(Array.from({ length: 13 }, (_, i) => note(20 + i)));
  vi.setSystemTime(start + 60000);
  await drainMail(env);
  const carried = (r, text) => (Array.isArray(r.body) ? r.body : [r.body]).some((m) => m.text === text);
  const sent = ({ url, key, body }) => ({ url, key, body });
  const later = requests.slice(requests.indexOf(lost) + 1);
  for (const { text } of lost.body) expect(later.filter((r) => carried(r, text)).map(sent)).toEqual([sent(lost)]);
  expect(count('SELECT * FROM mail_queue')).toEqual([]);
});
it('sends a code whose reply was lost again on its own, never inside a batch', async () => {
  respond = () => {
    throw Error('Reply lost after Resend took the code');
  };
  await ask();
  const lost = requests[0];
  vi.setSystemTime(start + 999);
  respond = ok;
  await Promise.all(Array.from({ length: 12 }, (_, i) => note(i)));
  vi.setSystemTime(start + 60000);
  await drainMail(env);
  const sent = ({ url, key, body }) => ({ url, key, body });
  const again = requests.filter((r) => r !== lost && JSON.stringify(r.body).includes(lost.body.subject));
  expect(again.map(sent)).toEqual([sent(lost)]);
  expect((await verifyCode(req(lost.body.subject.slice(0, 6)), env)).ok).toBe(true);
});
it('signs in with a code that arrived before Resend answered, and keeps its batch whole (R274)', async () => {
  const asks = ['one', 'two', 'three'].map((name) => `${name}@fixture.work`);
  const codeFor = (to) => {
    const sent = requests.flatMap((r) => (Array.isArray(r.body) ? r.body : [r.body])).find((m) => m.to === to);
    return sent.subject.slice(0, 6);
  };
  const verifyAs = (to, code) =>
    verifyCode(
      new Request('https://fixture.invalid/api/v1/auth/verify', {
        method: 'POST',
        body: JSON.stringify({ email: to, code })
      }),
      env
    );
  vi.setSystemTime(start + 999);
  await Promise.all(Array.from({ length: 7 }, (_, i) => note(i)));
  for (const to of asks)
    await requestCode(new Request(req().url, { method: 'POST', body: JSON.stringify({ email: to }) }), env);
  expect(requests).toHaveLength(7);
  vi.setSystemTime(start + 2001);
  db.exec('UPDATE mail_queue SET attempts=3');
  respond = () => {
    throw Error('Reply lost after Resend took the batch');
  };
  await drainMail(env);
  const lost = requests.at(-1);
  expect(lost.body.map((m) => m.to)).toEqual(expect.arrayContaining(asks));
  // The email is in the person's inbox: the code works before Resend's answer is known
  expect((await verifyAs(asks[0], codeFor(asks[0]))).ok).toBe(true);
  vi.setSystemTime(start + 60000);
  respond = ok;
  await drainMail(env);
  const sent = ({ url, key, body }) => ({ url, key, body });
  expect(requests.slice(requests.indexOf(lost) + 1).map(sent)).toEqual([sent(lost)]);
  expect(count('SELECT * FROM mail_queue')).toEqual([]);
  expect((await verifyAs(asks[1], codeFor(asks[1]))).ok).toBe(true);
});
it('never signs in with a code Resend refused, and lets refused or waiting mail join any batch', async () => {
  respond = () => fail('rate_limit_exceeded');
  await ask();
  await expect(verifyCode(req(requests[0].body.subject.slice(0, 6)), env)).rejects.toMatchObject({
    code: 'CODE_EXPIRED'
  });
  db.exec('UPDATE mail_permits SET ready_at=' + (start + 60000));
  vi.setSystemTime(start + 3000);
  respond = ok;
  const other = 'waiting@fixture.work';
  await requestCode(new Request(req().url, { method: 'POST', body: JSON.stringify({ email: other }) }), env);
  expect(count('SELECT lease FROM mail_queue WHERE address_mac IS NOT NULL')).toEqual([
    { lease: null },
    { lease: null }
  ]);
});
it('returns a retry time only for quota and shares it with the next caller', async () => {
  respond = () => fail('monthly_quota_exceeded');
  await expect(ask()).rejects.toMatchObject({ code: 'EMAIL_QUOTA_REACHED', retryAfter: 3600 });
  expect(await note(1)).toEqual({ status: 'later', reason: 'quota', retryAfterSeconds: 3600 });
  expect(requests).toHaveLength(1);
});

it('turns on only above one minute, keeps fifteen quiet minutes, and respects the owner', async () => {
  const { mailLoad } = await import('../../worker/src/mail/mail.ts');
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
  const { currentLoad, backgroundLoad } = await import('../../worker/src/operations/high-load.ts');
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
  const { keepPrevious, challenge } = await import('../../worker/src/sign-in/code-mail.ts');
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
