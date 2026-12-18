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
});
afterEach(() => db.close());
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
    'usage',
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
