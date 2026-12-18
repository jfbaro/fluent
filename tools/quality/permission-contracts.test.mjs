import { learnerStores } from './support/learner-store.mjs';
import { beforeEach, afterEach, expect, it } from 'vitest';
import { openSession, getUser, signOut } from '../../worker/src/auth.ts';
import { handleAdmin } from '../../worker/src/admin.ts';
import { exceededLimit } from '../../worker/src/protection.ts';
import { d1, migratedDatabase } from './support/d1-sqlite.mjs';

// In-memory requests, no server, external account or deployed site.
let db, env;
beforeEach(() => {
  db = migratedDatabase(['ana', 'ben', 'owner']);
  db.exec("UPDATE users SET role='admin' WHERE id='owner'");
  env = { DB: d1(db), OTP_DELIVERY: 'dev-log', SESSION_PEPPER: 'test-only'.repeat(5) };
  env.LEARNERS = learnerStores(env);
});
afterEach(() => {
  env.LEARNERS.close();
  db.close();
});
async function phone(id) {
  const cookie = (await openSession(env, id, Date.now(), 'google')).split(';')[0];
  return new Request('https://fixture.invalid/', { headers: { cookie } });
}
it('requires an administrator at every Admin read boundary, even with a valid learner session', async () => {
  const learner = await phone('ana');
  const signedOut = new Request('https://fixture.invalid/');
  for (const section of [
    'overview',
    'users',
    'security',
    'sign-in-codes',
    'submissions',
    'publications',
    'promotion',
    'support',
    'health',
    'alerts',
    'usage',
    'usage/learners',
    'audit'
  ]) {
    const path = '/api/v1/admin/' + section;
    await expect(handleAdmin(signedOut, env, path), section).rejects.toMatchObject({ status: 401 });
    await expect(handleAdmin(learner, env, path), section).rejects.toMatchObject({ status: 403 });
  }
  expect((await handleAdmin(await phone('owner'), env, '/api/v1/admin/overview')).status).toBe(200);
});
it('signing out here or everywhere revokes just the intended sessions', async () => {
  const first = await phone('ana'),
    second = await phone('ana'),
    third = await phone('ana'),
    other = await phone('ben');
  expect(await getUser(first, env)).toMatchObject({ id: 'ana' });
  await signOut(first, env, false);
  expect(await getUser(first, env)).toBeNull();
  expect(await getUser(second, env)).toMatchObject({ id: 'ana' });
  await signOut(second, env, true);
  expect(await getUser(second, env)).toBeNull();
  expect(await getUser(third, env)).toBeNull();
  expect(await getUser(other, env)).toMatchObject({ id: 'ben' });
});
it('a revoked role takes effect while the same session is open', async () => {
  const owner = await phone('owner');
  db.exec("UPDATE users SET role='learner' WHERE id='owner'");
  await expect(handleAdmin(owner, env, '/api/v1/admin/users')).rejects.toMatchObject({ status: 403 });
});
it('a spent allowance stays spent until the window ends', async () => {
  const limit = [{ bucket: 'fixture', max: 1, windowMs: 10000 }];
  const start = 1000000;
  expect(await exceededLimit(env, limit, start)).toBeNull();
  expect(await exceededLimit(env, limit, start + 1)).toMatchObject({ retryAfter: 10 });
  expect(await exceededLimit(env, limit, start + 9999)).toMatchObject({ retryAfter: 1 });
  expect(await exceededLimit(env, limit, start + 10000)).toBeNull();
});

async function legacyPhone(id, hours) {
  const { hmac, randomToken } = await import('../../worker/src/crypto.ts');
  const token = randomToken();
  const now = Date.now();
  db.prepare(
    `INSERT INTO sessions(token_mac,user_id,created_at,expires_at,last_seen_at,method) VALUES(?,?,?,?,?,?)`
  ).run(await hmac(env.SESSION_PEPPER, token), id, now - 86400000, now + 86400000, now - hours * 3600000, 'code');
  return new Request('https://fixture.invalid/api/v1/me', { headers: { cookie: 'fluent_session=' + token } });
}
it('adopts an old token at renewal, survives a lost cookie and rejects forged routes and cross-account saves', async () => {
  const { default: worker } = await import('../../worker/src/index.ts');
  const recent = await legacyPhone('ana', 0);
  expect((await worker.fetch(recent, env, {})).headers.get('Set-Cookie')).toContain(recent.headers.get('cookie'));
  const old = await legacyPhone('ana', 2);
  const reply = await worker.fetch(old, env, {});
  expect(reply.status).toBe(200);
  const renewed = reply.headers.get('Set-Cookie').split(';')[0];
  expect(renewed).toMatch(/^fluent_session=ana\.[0-9a-f]{64}\.[0-9a-f]{64}$/);
  expect(await getUser(old, env)).toMatchObject({ id: 'ana' });
  const retry = new Request(old);
  expect((await worker.fetch(retry, env, {})).headers.get('Set-Cookie')).toContain(renewed);
  const routed = new Request('https://fixture.invalid/', { headers: { cookie: renewed } });
  expect(await getUser(routed, env)).toMatchObject({ id: 'ana' });
  expect(await getUser(new Request(routed, { headers: { cookie: renewed.replace('ana.', 'ben.') } }), env)).toBeNull();
  const save = (accountId) =>
    worker.fetch(
      new Request('https://fixture.invalid/api/v1/progress/sync', {
        method: 'POST',
        headers: { Origin: 'https://fixture.invalid', cookie: renewed },
        body: JSON.stringify({ accountId, cursor: 0, push: [] })
      }),
      env,
      {}
    );
  expect((await save('ben')).status).toBe(409);
  expect((await save('ana')).status).toBe(200);
  const before = env.DB.counts.queries;
  expect((await save('ana')).status).toBe(200);
  expect(env.DB.counts.queries).toBe(before);
  await signOut(routed, env, false);
  expect(await getUser(old, env)).toBeNull();
  expect((await save('ana')).status).toBe(401);
  expect(await getUser(recent, env)).toMatchObject({ id: 'ana' });
});
it('blocking and logout-all include untouched legacy cookies and cannot be undone by unblocking', async () => {
  const owner = await phone('owner');
  const patch = async (status) =>
    handleAdmin(
      new Request(owner, { method: 'PATCH', body: JSON.stringify({ status }) }),
      env,
      '/api/v1/admin/users/ana'
    );
  const old = await legacyPhone('ana', 2);
  const first = await phone('ana');
  await signOut(first, env, true);
  expect(await getUser(old, env)).toBeNull();
  const older = await legacyPhone('ana', 1);
  const second = await phone('ana');
  expect((await patch('blocked')).ok).toBe(true);
  await expect(openSession(env, 'ana', Date.now(), 'google')).rejects.toMatchObject({ status: 401 });
  expect((await patch('active')).ok).toBe(true);
  expect(await getUser(older, env)).toBeNull();
  expect(await getUser(second, env)).toBeNull();
  expect(await getUser(await phone('ana'), env)).toMatchObject({ id: 'ana' });
});
it('alarms remove only long-ended sessions and keep the next expiry scheduled', async () => {
  const { expireSessions } = await import('../../worker/src/store-sessions.ts');
  const first = await phone('ana');
  await phone('ana');
  await signOut(first, env, false);
  const { storage, db: local } = env.LEARNERS.get('ana');
  const firstExpiry = storage.alarm;
  await expireSessions(storage, firstExpiry - 1);
  expect(local.prepare('SELECT COUNT(*) AS n FROM sessions').get().n).toBe(2);
  await expireSessions(storage, firstExpiry);
  expect(local.prepare('SELECT COUNT(*) AS n FROM sessions').get().n).toBe(1);
  expect(storage.alarm).toBeGreaterThan(firstExpiry);
});

it('losing the legacy write cannot restore an untouched cookie after logout-all', async () => {
  const old = await legacyPhone('ana', 2);
  const current = await phone('ana');
  const batch = env.DB.batch;
  env.DB.batch = async () => {
    throw Error('D1 unavailable');
  };
  await expect(signOut(current, env, true)).rejects.toMatchObject({ status: 503 });
  env.DB.batch = batch;
  expect(await getUser(old, env)).toBeNull();
  expect(await getUser(current, env)).toBeNull();
});
