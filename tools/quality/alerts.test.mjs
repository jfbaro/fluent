import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';
import { newVapidKeys } from '../release/vapid.mjs';
import { handleAlerts, alertReport, signal } from '../../worker/src/operations/alerts.ts';
import { checkAlerts } from '../../worker/src/operations/alert-checks.ts';
import { probe } from './uptime.mjs';
import { publisher } from '../release/publisher.mjs';

const owner = { id: 'owner', role: 'admin', email: 'owner@example.com', via: 'google' };
const now = Date.UTC(2026, 11, 17, 23, 50);
const tick = 600000;
let db, env, requests;
const t = { TELEGRAM_BOT_TOKEN: 'fake', TELEGRAM_CHAT_ID: '7', WATCH_ORIGIN: 'https://example.com' };
const send = (body, method = 'PUT', user = owner) =>
  handleAlerts(
    new Request('https://example.com/api/v1/admin/alerts', { method, body: JSON.stringify(body) }),
    env,
    user
  );
const subscription = (i) => ({
  endpoint: 'https://web.push.apple.com/test' + i,
  p256dh: newVapidKeys().publicKey,
  auth: 'BTBZMqHH6r4Tts7J_aSIgg'
});
function enable() {
  const { publicKey, privateKey } = newVapidKeys();
  Object.assign(env, {
    ...t,
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    ADMIN_DATASET: 'fluent_staging_admin'
  });
}
beforeEach(() => {
  db = migratedDatabase(['owner']);
  db.exec("UPDATE users SET role='admin' WHERE id='owner'");
  env = { DB: d1(db), OWNER_EMAIL: owner.email, PUBLIC_ORIGIN: t.WATCH_ORIGIN, OTP_DELIVERY: 'email' };
  requests = [];
  vi.stubGlobal('fetch', async (url, init) => {
    requests.push({ url, init });
    return Response.json({ ok: true });
  });
});
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
});

it('keeps incidents visible without configured channels and discloses no devices', async () => {
  await signal(env, { load: 1 }, now);
  expect(await alertReport(env, owner)).toEqual({
    pushKey: null,
    incidents: [{ active: true, at: now, count: 1, kind: 'load' }]
  });
  expect(await alertReport(env, { ...owner, email: 'other@example.com' })).not.toHaveProperty('pushKey');
  await expect(send(subscription(1))).rejects.toMatchObject({ status: 404 });
  expect(requests).toHaveLength(0);
});

it('requires the Google owner, trusted push services and at most three devices even on concurrent enrolment', async () => {
  enable();
  const a = subscription(1);
  await expect(send(a, 'PUT', { ...owner, via: 'code' })).rejects.toMatchObject({ status: 403 });
  await expect(send(a, 'PUT', { ...owner, email: 'another@example.com' })).rejects.toMatchObject({ status: 403 });
  await expect(send({ ...a, endpoint: 'https://example.com' })).rejects.toMatchObject({ status: 400 });
  const results = await Promise.allSettled([a, subscription(2), subscription(3), subscription(4)].map((d) => send(d)));
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
  expect((await send(a, 'POST')).status).toBe(200);
  expect(JSON.stringify(await alertReport(env, owner))).not.toContain(a.endpoint);
  await send(a, 'DELETE');
  expect(await (await send(a, 'POST')).json()).toEqual({ enabled: false });
});

it('claims one warning per hour and one recovery, with only aggregate counts in a staging message', async () => {
  enable();
  await Promise.all([signal(env, { delay: 310 }, now), signal(env, { delay: 310 }, now)]);
  await signal(env, { delay: 311 }, now + 3599999);
  await signal(env, { delay: 312 }, now + 3600000);
  await signal(env, { delay: 0 }, now + 3600010);
  await signal(env, { delay: 0 }, now + 3600020);
  expect(requests).toHaveLength(3);
  const texts = requests.map(({ init }) => JSON.parse(init.body).text);
  expect(texts[0]).toBe('Staging · Fluent · Mail waiting over five minutes · 310\nhttps://example.com/admin/#health');
  expect(texts[2]).toContain('Back to normal');
  expect(texts.join('')).not.toContain('@');
});

it('sends encrypted push despite Telegram failure and removes an expired subscription with a separate prompt', async () => {
  enable();
  const device = subscription(1);
  await send(device);
  const messages = [];
  vi.stubGlobal('fetch', async (url, init) => {
    if (url === 'https://api.telegram.org/botfake/sendMessage') {
      messages.push(JSON.parse(init.body).text);
      if (messages.length === 1) throw new Error('offline');
      return new Response('{}');
    }
    requests.push({ url, init });
    return new Response(null, { status: 410 });
  });
  await signal(env, { cap: 1 }, now);
  expect(requests).toHaveLength(1);
  expect(requests[0].init.headers['Content-Encoding']).toBe('aes128gcm');
  expect(messages[1]).toContain('Turn alerts on again');
  expect(await (await send(device, 'POST')).json()).toEqual({ enabled: false });
});

it('compares ten minutes and one hour across UTC midnight without reading learner history', async () => {
  await checkAlerts(env, now);
  db.exec(
    "INSERT INTO security_days VALUES('2026-12-17','email.failed',2),('2026-12-18','email.failed',3),('2026-12-18','code.sentNew',50),('2026-12-18','verify.signedIn',14),('2026-12-18','account.created',12),('2026-12-18','email.expired',1)"
  );
  await checkAlerts(env, now + tick);
  const active = async () => (await alertReport(env, owner)).incidents.filter((a) => a.active).map((a) => a.kind);
  expect(await active()).toEqual(expect.arrayContaining(['mail', 'spike', 'expired', 'cleanup']));
  for (let i = 2; i <= 6; i++) await checkAlerts(env, now + i * tick);
  expect(await active()).toContain('unused');
  expect(await active()).not.toContain('mail');
});

it('keeps the outside watcher dormant with missing secrets and uses one outage message and a recovery', async () => {
  expect(await probe({}, {}, now)).toBeUndefined();
  let offline = true;
  const get = async (url, init) => {
    if (init.method === 'POST') return fetch(url, init);
    if (url.endsWith('health')) return new Response(JSON.stringify({ ok: !offline }));
    return new Response('<html>');
  };
  const state = await probe(t, {}, now, get);
  expect(state.down).toBe(true);
  expect(await probe(t, state, now + tick, get)).toBeUndefined();
  offline = false;
  expect((await probe(t, state, now + 2 * tick, get)).down).toBe(false);
  expect(requests).toHaveLength(2);
});

it('reports only the gate outcome through the authenticated publisher route', async () => {
  await publisher(t.WATCH_ORIGIN, 'x'.repeat(32)).reportCheck(false);
  expect(requests[0].url).toBe('https://example.com/api/v1/publish/check');
  expect(JSON.parse(requests[0].init.body)).toEqual({ passed: false });
  expect(requests[0].init.redirect).toBe('error');
});
