// Cloudflare's own runtime, with the compatibility date both sites use. A fetch option it does not support throws
// there and nowhere else, so the stand-in fetch of the other tests cannot notice (decision 0262).
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { CERTIFICATES_LEFT_OUT } from '../release/sites.mjs';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { utcDay } from '@fluent/shared/time';
import { emptyDay } from '@fluent/shared/usage';

const workerRequire = createRequire(new URL('../../worker/package.json', import.meta.url));
const wrangler = workerRequire('wrangler');
const { Miniflare, convertV4MiniflareOptions } = createRequire(workerRequire.resolve('wrangler'))('miniflare');
const root = new URL('../../', import.meta.url);
const entry = `
import worker, { LearnerStore, UsageTally } from './worker/src/index.ts';
import { adminCounts } from './worker/src/usage/admin-analytics.ts';
import { listPeople } from './worker/src/admin/admin-lists.ts';
import { keepReport } from './worker/src/usage/fault-reports.ts';
import { notify } from './worker/src/operations/alerts.ts';
import { vapidKeys } from './worker/src/reminders/push-target.ts';
import { sendPush, vapidSigner } from './worker/src/reminders/web-push.ts';
import { openSession } from './worker/src/sign-in/sessions.ts';
import { usageReport } from './worker/src/usage/usage.ts';
export { LearnerStore, UsageTally };
export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === '/push') {
      const { target } = await request.json();
      return Response.json(await sendPush(target, { kind: 'reminder' }, vapidSigner(vapidKeys(env), Date.now()), 60));
    }
    if (pathname === '/sign-in') return new Response(await openSession(env, (await request.json()).id, Date.now(), 'code'));
    if (pathname === '/usage-report') return usageReport(env, new URL(request.url));
    if (pathname === '/telegram') await notify(env, { kind: 'server', count: 1, at: 0, active: true });
    else if (pathname === '/analytics') await adminCounts(env, 'overview');
    else if (pathname === '/fault-reports') {
      const { reports } = await request.json();
      await env.DB.batch(reports.map(([user, report]) => keepReport(env.DB, user, report, {}, Date.now())));
    } else if (pathname === '/people') return Response.json(await listPeople(env, new URL(request.url).searchParams));
    else return worker.fetch(request, env, ctx);
    return new Response();
  }
};`;

let local, db, parts, target, sent, respond;
beforeAll(async () => {
  const bundle = await build({
    stdin: { contents: entry, resolveDir: root.pathname, loader: 'ts' },
    bundle: true,
    format: 'esm',
    write: false,
    metafile: true,
    alias: CERTIFICATES_LEFT_OUT
  });
  parts = bundle.metafile.inputs;
  const { compatibility_date, compatibility_flags } = wrangler.unstable_readConfig({
    config: new URL('worker/wrangler.jsonc', root).pathname
  });
  const keys = async (name, usage) => {
    const pair = await crypto.subtle.generateKey({ name, namedCurve: 'P-256' }, true, usage);
    const raw = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
    return [raw, (await crypto.subtle.exportKey('jwk', pair.privateKey)).d];
  };
  const [VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY] = await keys('ECDSA', ['sign', 'verify']);
  target = {
    endpoint: 'https://web.push.apple.com/fixture',
    p256dh: (await keys('ECDH', ['deriveBits']))[0],
    auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url')
  };
  local = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      compatibilityDate: compatibility_date,
      compatibilityFlags: compatibility_flags,
      modules: true,
      script: bundle.outputFiles[0].text,
      bindings: {
        OTP_DELIVERY: 'email',
        MAIL_SLOTS: 1,
        OTP_PEPPER: crypto.randomUUID(),
        SESSION_PEPPER: crypto.randomUUID(),
        SENDER_EMAIL: 'codes@example.com',
        OWNER_EMAIL: 'owner@example.com',
        RESEND_API_KEY: 'test-only',
        TELEGRAM_BOT_TOKEN: 'test-only',
        TELEGRAM_CHAT_ID: 'test-only',
        ANALYTICS_ACCOUNT_ID: '0'.repeat(32),
        ANALYTICS_TOKEN: 'test-only',
        ADMIN_DATASET: 'fluent_staging_admin',
        VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY
      },
      d1Databases: ['DB'],
      analyticsEngineDatasets: { ADMIN_ANALYTICS: { dataset: 'fluent_fixture' } },
      durableObjects: {
        LEARNERS: { className: 'LearnerStore', useSQLite: true },
        USAGE_TALLY: { className: 'UsageTally', useSQLite: true }
      },
      outboundService: (request) => {
        sent.push(request.url);
        return respond();
      }
    })
  );
  db = await local.getD1Database('DB');
  const migrations = new URL('worker/migrations/', root);
  for (const file of readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .sort())
    for (const statement of wrangler.unstable_splitSqlQuery(
      readFileSync(new URL(file, migrations), 'utf8').replace(/--.*$/gm, '')
    ))
      await db.prepare(statement).run();
}, 60_000);
afterAll(() => local?.dispose());
beforeEach(() => {
  sent = [];
  respond = () => Response.json({ id: 'fixture' });
});

const call = (path, body, cookie = '') =>
  local.dispatchFetch('https://fixture.invalid' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://fixture.invalid', Cookie: cookie },
    body: JSON.stringify(body)
  });

it('a sign-in code leaves at once and works when it arrives (R269)', async () => {
  const answer = await call('/api/v1/auth/request', { email: 'member@fixture.work' });
  expect(await answer.json()).toEqual({ accepted: true });
  expect(sent).toEqual(['https://api.resend.com/emails']);
  await expect.poll(async () => (await db.prepare('SELECT id FROM mail_queue').all()).results).toEqual([]);
  expect((await db.prepare('SELECT expires_at FROM otp_challenges').first()).expires_at).toBeGreaterThan(Date.now());
});

it('reminders, owner alerts and Admin totals reach their services', async () => {
  respond = () => new Response('{}', { status: 201 });
  expect(await (await call('/push', { target })).json()).toBe(201);
  await call('/telegram');
  await call('/analytics');
  expect(sent.map((url) => new URL(url).hostname)).toEqual([
    'web.push.apple.com',
    'api.telegram.org',
    'api.cloudflare.com'
  ]);
});

it('never follows a redirect with a key or a code in hand', async () => {
  respond = () => new Response(null, { status: 302, headers: { Location: 'https://elsewhere.invalid/' } });
  expect(await (await call('/push', { target })).json()).toBe(302);
  await call('/telegram');
  await call('/analytics');
  expect(sent).toHaveLength(3);
});

it('Admin › People finds part of a long address on D1, whose LIKE patterns stop at 50 bytes (0401)', async () => {
  const email = 'a-rather-long-address-for-a-search-' + '%_'.repeat(4) + '@an-even-longer-domain.example.com';
  await db
    .prepare(`INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES('long',?,'learner','active',1,1)`)
    .bind(email)
    .run();
  const find = async (q) => {
    const answer = await local.dispatchFetch('https://fixture.invalid/people?q=' + encodeURIComponent(q));
    expect(answer.status).toBe(200);
    return (await answer.json()).users.map((u) => u.id);
  };
  expect(await find(email.toUpperCase())).toEqual(['long']);
  expect(await find('%_%_@')).toEqual(['long']);
  expect(await find('%x')).toEqual([]);
});

it('keeps at most 20 reports of one fault a day on D1, and marks one sent again with Report an issue (0481)', async () => {
  const people = Array.from({ length: 22 }, (_, i) => 'fault-' + i);
  for (const id of people)
    await db
      .prepare(`INSERT INTO users(id,email,role,status,created_at,updated_at) VALUES(?,?,'learner','active',1,1)`)
      .bind(id, id + '@example.com')
      .run();
  const report = { kind: 'script', name: 'TypeError', where: 'a.js:1:2', generation: 1, at: Date.now() };
  const reports = { message: '', frames: [], trail: [] };
  const send = (list) =>
    call('/fault-reports', { reports: list.map(([id, more]) => [id, { ...report, ...reports, ...more }]) });
  await send(people.slice(0, 21).map((id) => [id, {}]));
  await send([
    ['fault-21', { reported: true }],
    ['fault-0', { reported: true }]
  ]);
  const { results } = await db.prepare('SELECT user_id,reported FROM fault_reports').all();
  expect(results).toHaveLength(21);
  expect(
    results
      .filter((r) => r.reported)
      .map((r) => r.user_id)
      .sort()
  ).toEqual(['fault-0', 'fault-21']);
});

it('two phones’ reports go through their stores and the tally to Admin’s totals in D1, once each (0570)', async () => {
  const day = utcDay(Date.now());
  const report = async (id, revision, counters) => {
    await db
      .prepare(
        `INSERT OR IGNORE INTO users(id,email,role,status,created_at,updated_at) VALUES(?,?,'learner','active',1,1)`
      )
      .bind(id, id + '@example.com')
      .run();
    const cookie = (await (await call('/sign-in', { id })).text()).split(';')[0];
    const installId = `00000000-0000-4000-8000-00000000000${id.at(-1)}`;
    const data = { ...emptyDay(day), counters, context: { release: '12·a1b2c3d4', platform: 'ios' } };
    const answer = await call('/api/v1/usage', { accountId: id, installId, days: [{ day, revision, data }] }, cookie);
    expect(await answer.json()).toMatchObject({ accepted: [{ day, revision }] });
  };
  await report('phone-1', 1, { 'session.count': 1, 'rate.knew': 4 });
  await report('phone-2', 1, { 'session.count': 1, 'rate.knew': 7 });
  const totals = async () => (await call('/usage-report?days=7')).json();
  expect(await totals()).toMatchObject({ sharing: 2, activeLearners: 2, installs: 2, daily: [{ day, reviews: 11 }] });
  await report('phone-1', 2, { 'session.count': 2, 'rate.knew': 5 });
  await report('phone-1', 2, { 'session.count': 2, 'rate.knew': 5 });
  expect(await totals()).toMatchObject({
    installs: 2,
    daily: [{ day, learners: 2, sessions: 3, reviews: 12 }],
    learners: [
      { email: 'phone-2@example.com', reviews: 7 },
      { email: 'phone-1@example.com', reviews: 5 }
    ]
  });
});

it('starts the passkey library for a passkey request only, so no other one waits for it (0536)', () => {
  const importers = (wanted) =>
    Object.entries(parts).flatMap(([path, { imports }]) =>
      imports.filter((i) => i.path.includes(wanted)).map((i) => [path, i.kind])
    );
  const [door, ...others] = importers('@simplewebauthn/server/').filter(([path]) => !path.includes('node_modules'));
  expect([door, others]).toEqual([['worker/src/sign-in/webauthn.ts', 'import-statement'], []]);
  expect(importers(door[0])).toEqual([['worker/src/sign-in/passkeys.ts', 'dynamic-import']]);
});
