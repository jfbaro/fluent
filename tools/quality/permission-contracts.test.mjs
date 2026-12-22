/** Verify the Worker's account and access contracts on synthetic data only (0245, 0432). */
import { readFileSync } from 'node:fs';
import { permissions, fixturePath } from './support/permissions.mjs';
import { learnerStores } from './support/learner-store.mjs';
import worker from '../../worker/src/index.ts';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { openSession, getUser, signOut } from '../../worker/src/sign-in/auth.ts';
import { handleAdmin } from '../../worker/src/admin/admin.ts';
import { exceededLimit } from '../../worker/src/sign-in/protection.ts';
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
  vi.useRealTimers();
  env.LEARNERS.close();
  db.close();
});
async function phone(id, method = 'google') {
  const cookie = (await openSession(env, id, Date.now(), method)).split(';')[0];
  return new Request('https://fixture.invalid/', { headers: { cookie } });
}
it('requires an administrator at every Admin read boundary, even with a valid learner session', async () => {
  const learner = await phone('ana');
  const signedOut = new Request('https://fixture.invalid/');
  for (const section of [
    'invitations',
    'users/ben/invitations',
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
    'usage/export',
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
it('keeps a separate weekly session for a year of reads and respects revocation and inactivity', async () => {
  const start = Date.now();
  const day = 86_400_000;
  vi.useFakeTimers({ toFake: ['Date'] });
  const local = await phone('ana');
  const learner = await phone('ana');
  const admin = await phone('owner');
  await signOut(local, env, false);
  async function check(account) {
    const cookie = account.headers.get('cookie');
    const request = new Request('https://fixture.invalid/api/v1/me', { headers: { cookie } });
    const result = await worker.fetch(request, env, {});
    if (result.ok) expect(result.headers.get('set-cookie').split(';')[0]).toBe(cookie);
    return result.status;
  }
  for (let week = 1; week <= 53; week++) {
    vi.setSystemTime(start + week * 7 * day);
    expect(await check(learner)).toBe(200);
    expect(await check(admin)).toBe(200);
  }
  await signOut(learner, env, true);
  expect(await check(learner)).toBe(401);
  expect(await check(admin)).toBe(200);
  vi.setSystemTime(Date.now() + 181 * day);
  expect(await check(admin)).toBe(401);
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
  const { expireSessions } = await import('../../worker/src/learner-store/store-sessions.ts');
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

// Go through the router too. No request leaves this process, even for a sign-in.
async function api(path, { phone, method = 'GET', body, headers } = {}) {
  const origin = 'https://fixture.invalid';
  const request = new Request(origin + '/api/v1/' + path, {
    method,
    headers: { origin, cookie: phone?.headers.get('cookie') ?? '', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  return worker.fetch(request, env);
}

it('requires both the current role and an approved sign-in before any Admin write', async () => {
  const learner = await phone('ana');
  const byCode = await phone('owner', 'code');
  for (const [method, path] of [
    ['POST', 'users'],
    ['PATCH', 'users/ben'],
    ['PATCH', 'settings'],
    ['POST', 'invitations'],
    ['PATCH', 'invitations/1'],
    ['DELETE', 'invitations/1'],
    ['POST', 'submissions/1/resolve'],
    ['POST', 'publications/1/republish'],
    ['POST', 'promotion'],
    ['POST', 'alerts'],
    ['PUT', 'alerts'],
    ['DELETE', 'alerts']
  ]) {
    for (const [caller, status, error] of [
      [undefined, 401, 'SIGNED_OUT'],
      [learner, 403, 'FORBIDDEN'],
      [byCode, 403, 'ADMIN_NEEDS_GOOGLE']
    ]) {
      const response = await api('admin/' + path, { phone: caller, method, body: { status: 'blocked' } });
      expect(response.status, method + ' ' + path).toBe(status);
      expect((await response.json()).error).toBe(error);
    }
  }
  expect(db.prepare("SELECT status FROM users WHERE id='ben'").get().status).toBe('active');
});

it('keeps messages separate from taps, checks the account and confirms only exact retries', async () => {
  const ana = await phone('ana');
  const ben = await phone('ben');
  const id = crypto.randomUUID();
  const post = (body, session = ana) => api('issue-reports', { phone: session, method: 'POST', body });
  const draft = { id, accountId: 'ana', message: '  Nothing plays  ', note: 'never store this' };
  expect((await post(draft, ben)).status).toBe(409);
  for (const message of ['', ' \n', 'x'.repeat(1601), 1, null, {}]) {
    expect((await post({ ...draft, message })).status).toBe(400);
  }
  expect((await post({ ...draft, id: 'bad' })).status).toBe(400);
  expect((await api('issue-attempts', { method: 'POST', body: { id, message: 'not a report' } })).status).toBe(200);
  expect((await post(draft)).status).toBe(200);
  expect((await post({ ...draft, message: 'different' })).status).toBe(409);
  expect((await post({ ...draft, accountId: 'ben' }, ben)).status).toBe(409);
  expect((await post(draft)).status).toBe(200);
  expect(db.prepare('SELECT user_id,details FROM issue_attempts').all()).toEqual([{ user_id: null, details: null }]);
  expect(db.prepare('SELECT id,user_id,message FROM issue_reports').all()).toEqual([
    { id, user_id: 'ana', message: 'Nothing plays' }
  ]);
  const { reportsPage } = await import('../../worker/src/usage/issue-reports.ts');
  const { recentAttempts } = await import('../../worker/src/usage/issue-attempts.ts');
  const reports = async () => (await reportsPage(env, null)).reports;
  expect(await reports()).toEqual([
    { id, at: expect.any(Number), email: expect.any(String), message: 'Nothing plays', picture: false, details: null }
  ]);
  // A screenshot must look like a JPEG, goes with its report in one step, and a retry must match what was kept (0523)
  const jpeg = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9));
  const withPicture = { ...draft, id: crypto.randomUUID(), message: 'See the picture', picture: jpeg };
  for (const picture of ['', 'not base64!', btoa('plain text, not a picture'), 42])
    expect((await post({ ...withPicture, picture })).status, String(picture)).toBe(400);
  expect(
    (await post({ ...withPicture, details: { platform: 'ios', release: '3·deadbeef', note: 'private' } })).status
  ).toBe(200);
  expect((await post({ ...withPicture, picture: undefined })).status).toBe(409);
  const stored = db.prepare('SELECT has_picture, details FROM issue_reports WHERE id=?').get(withPicture.id);
  expect(stored.has_picture).toBe(1);
  expect(JSON.parse(stored.details)).toMatchObject({ platform: 'ios', release: '3·deadbeef' });
  expect(stored.details).not.toContain('private');
  expect(db.prepare('SELECT jpeg FROM issue_report_pictures WHERE report_id=?').get(withPicture.id).jpeg).toBe(jpeg);
  const listed = (await reportsPage(env, null)).reports.find((r) => r.id === withPicture.id);
  expect(listed).toMatchObject({ picture: true, details: { platform: 'ios' } });
  expect(await recentAttempts(env, '2001-01-01')).toEqual([
    { at: expect.any(Number), email: null, details: null, total: 1 }
  ]);
  for (let n = 0; n < 3; n++) expect((await post({ ...draft, id: crypto.randomUUID() })).status).toBe(200);
  expect((await post({ ...draft, id: crypto.randomUUID() })).status).toBe(429);
  expect((await post(draft)).status).toBe(200);
  expect(await reports()).toHaveLength(5);
  // A report older than 13 months is no longer shown, before the cleanup removes it (0491)
  db.exec('UPDATE issue_reports SET received_at=1 WHERE id = (SELECT id FROM issue_reports LIMIT 1)');
  expect(await reports()).toHaveLength(4);
  db.exec("DELETE FROM users WHERE id='ana'");
  expect(await reports()).toHaveLength(0);
  expect(db.prepare('SELECT COUNT(*) AS n FROM issue_reports').get().n).toBe(0);
  // Deleting the account deletes the screenshot with its report (0523)
  expect(db.prepare('SELECT COUNT(*) AS n FROM issue_report_pictures').get().n).toBe(0);
  expect(db.prepare('SELECT COUNT(*) AS n FROM issue_attempts').get().n).toBe(1);
});

it('isolates matching submission IDs, including when one learner withdraws', async () => {
  const ana = await phone('ana'),
    ben = await phone('ben');
  const mine = async (phone) => (await (await api('submissions/mine', { phone })).json()).submissions;
  for (const [phone, term] of [
    [ana, 'first'],
    [ben, 'second']
  ]) {
    const response = await api('submissions', { phone, method: 'POST', body: { clientId: 'same', term } });
    expect(response.status).toBe(201);
  }
  expect((await api('submissions/same/withdraw', { phone: ben, method: 'POST' })).status).toBe(200);
  expect(await mine(ana)).toMatchObject([{ term: 'first', status: 'with_editor' }]);
  expect(await mine(ben)).toMatchObject([{ term: 'second', status: 'withdrawn' }]);
});

it('rejects a damaged session and a signed-out session without writing or issuing a cookie', async () => {
  const first = await phone('ana'),
    second = await phone('ana');
  const cookie = first.headers.get('cookie');
  const changed = cookie.slice(0, -1) + (cookie.endsWith('0') ? '1' : '0');
  const submit = (phone) => api('submissions', { phone, method: 'POST', body: { clientId: 'one', term: 'unchanged' } });
  const denied = async (phone) => {
    const result = await submit(phone);
    expect(result.status).toBe(401);
    expect(result.headers.has('set-cookie')).toBe(false);
    expect(db.prepare('SELECT COUNT(*) AS n FROM submissions').get().n).toBe(0);
  };
  await denied(new Request(first, { headers: { cookie: changed } }));
  expect((await api('auth/logout', { phone: first, method: 'POST' })).status).toBe(200);
  await denied(first);
  expect((await submit(second)).status).toBe(201);
});

it('rejects malformed and oversized settings without changing the saved rules', async () => {
  const owner = await phone('owner');
  const settings = () => db.prepare('SELECT * FROM app_settings ORDER BY key').all();
  const before = settings();
  for (const [body, status] of [
    ['{"dailyCap":0', 400],
    ['[]', 400],
    [' '.repeat(16385), 413]
  ]) {
    const response = await api('admin/settings', { phone: owner, method: 'PATCH', body });
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error: status === 413 ? 'BODY_TOO_LARGE' : 'INVALID_JSON' });
    expect(settings()).toEqual(before);
  }
});

const email = 'ana@example.com';
const ask = (address = email, headers) => api('auth/request', { method: 'POST', body: { email: address }, headers });
const verify = (code) => api('auth/verify', { method: 'POST', body: { email, code } });
async function relayCodes() {
  env.OTP_DELIVERY = 'admin-relay';
  env.OTP_PEPPER = crypto.randomUUID();
  vi.useFakeTimers({ toFake: ['Date'] });
  expect((await ask()).status).toBe(200);
  vi.setSystemTime(Date.now() + 61000);
  expect((await ask()).status).toBe(200);
  const codes = db
    .prepare('SELECT relay_code FROM otp_challenges ORDER BY created_at')
    .all()
    .map((row) => row.relay_code);
  expect(codes).toHaveLength(2);
  expect(codes.every((code) => /^\d{6}$/.test(code))).toBe(true);
  return codes;
}
it('the final wrong entry spends the remaining attempt on both live codes', async () => {
  const codes = await relayCodes();
  db.exec('UPDATE otp_challenges SET attempts=4');
  const wrong = ['000000', '111111', '222222'].find((code) => !codes.includes(code));
  const refused = await verify(wrong);
  expect(refused.status).toBe(401);
  expect((await refused.json()).error).toBe('INVALID_CODE');
  for (const code of codes) {
    const response = await verify(code);
    expect(response.status).toBe(401);
    expect((await response.json()).error).toBe('CODE_EXPIRED');
    expect(response.headers.has('set-cookie')).toBe(false);
  }
  expect(db.prepare('SELECT count(*) AS n FROM otp_challenges WHERE attempts=5').get().n).toBe(2);
});
it('simultaneous confirmations issue one session and neither code can be reused', async () => {
  const codes = await relayCodes();
  const results = await Promise.all(codes.map(verify));
  expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  expect(results.filter((r) => r.headers.has('set-cookie'))).toHaveLength(1);
  for (const code of codes) expect((await verify(code)).status).toBe(401);
  expect(env.LEARNERS.sql('ana').prepare('SELECT count(*) AS n FROM sessions').get().n).toBe(1);
});
it('a new browser and different email casing share the same resend wait', async () => {
  await relayCodes();
  const response = await ask(' ANA@EXAMPLE.COM ', { 'X-Fluent-Test-Network': 'fixture' });
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('60');
  expect(await response.json()).toMatchObject({ error: 'RATE_LIMITED', retryAfter: 60 });
  expect(db.prepare('SELECT COUNT(*) AS n FROM otp_challenges').get().n).toBe(2);
});
it('keeps the network allowance across browsers on the same IPv6 network', async () => {
  await relayCodes();
  const request = (address, ip) => ask(address, { 'CF-Connecting-IP': ip });
  expect((await request('ben@example.com', '2001:db8:1:2::1')).status).toBe(200);
  db.exec("UPDATE rate_limits SET count=30 WHERE bucket LIKE 'code-network-hour:%'");
  const blocked = await request('owner@example.com', '2001:db8:1:2::2');
  expect(blocked.status).toBe(429);
  expect(await blocked.json()).toMatchObject({ error: 'RATE_LIMITED', retryAfter: 3600 });
  expect(db.prepare("SELECT count(*) AS n FROM otp_challenges WHERE user_id='owner'").get().n).toBe(0);
});
it('counts sign-in options and sign-out against the request limiter, and sign-in codes against their own (R308)', async () => {
  const asked = [];
  const limiter = (name) => ({ limit: async () => (asked.push(name), { success: false }) });
  Object.assign(env, { REQUEST_LIMITER: limiter('request'), AUTH_LIMITER: limiter('auth') });
  const call = (path, method = 'GET') =>
    worker.fetch(
      new Request('https://fixture.invalid' + path, {
        method,
        headers: {
          'X-Fluent-Test-Network': 'n',
          Origin: 'https://fixture.invalid',
          'Content-Type': 'application/json'
        },
        ...(method === 'POST' ? { body: JSON.stringify({ email: 'ana@example.com' }) } : {})
      }),
      env,
      { waitUntil: () => undefined }
    );
  for (const [path, method] of [
    ['/api/v1/auth/options', 'GET'],
    ['/api/v1/auth/logout', 'POST'],
    ['/api/v1/auth/logout-all', 'POST']
  ]) {
    asked.length = 0;
    const response = await call(path, method);
    expect(response.status, path).toBe(429);
    expect(asked, path).toEqual(['request']);
  }
  asked.length = 0;
  expect((await call('/api/v1/auth/request', 'POST')).status).toBe(429);
  expect(asked).toEqual(['auth']);
});

it('keeps the documented access matrix in step with the router and Admin sections', () => {
  const operations = permissions();
  const router = readFileSync('worker/src/index.ts', 'utf8');
  const admin = readFileSync('worker/src/admin/admin.ts', 'utf8');
  const includes = (prefix, method) =>
    operations.some(
      (entry) => (entry.path === prefix || entry.path.startsWith(prefix + '/')) && (!method || entry.method === method)
    );
  for (const [, prefix, method] of router.matchAll(
    /path(?: === |\.startsWith\()['"]\/api\/v1\/([^'"]+)['"]\)?(?: && method === '([A-Z]+)')?/g
  )) {
    expect(includes(prefix.replace(/\/$/, ''), method), prefix).toBe(true);
  }
  for (const [, section, method] of admin.matchAll(/section === '([^']+)'(?: && method === '([A-Z]+)')?/g)) {
    expect(includes('admin/' + section, method), section).toBe(true);
  }
  expect(operations.length).toBeGreaterThan(50);
  expect(new Set(operations.map((op) => op.method + ' ' + fixturePath(op))).size).toBe(operations.length);
});

/** Admin routes whose documented access is narrower than every administrator (0081, 0261, 0402) */
const ADMIN_POLICIES = {
  'admin/alerts': 'Owner, by Google or passkey',
  'admin/promotion': 'Admin, staging only',
  'admin/users/:id/start-as-new': 'Admin, staging and local only'
};

it('enforces the declared account, publisher, origin and Admin boundaries in memory', async () => {
  const learner = await phone('ana');
  for (const op of permissions()) {
    const path = fixturePath(op);
    const { method, policy } = op;
    const label = method + ' ' + path;
    expect(policy, label).toBeTruthy();
    if (path.startsWith('publish/')) {
      expect(policy, label).toMatch(/publish(er)? token/i);
      expect((await api(path, { method, phone: learner })).status, label).toBe(
        path === 'publish/reset-check-account' ? 404 : 401
      );
      continue;
    }
    if (path.startsWith('webhooks/')) {
      expect(policy, label).toBe('Ko-fi verification token');
      continue;
    }
    if (method !== 'GET') {
      const wrongOrigin = await api(path, { phone: learner, method, headers: { origin: 'https://other.invalid' } });
      expect(wrongOrigin.status, label).toBe(403);
      expect((await wrongOrigin.json()).error, label).toBe('BAD_ORIGIN');
    }
    if (path.startsWith('admin/')) {
      expect(policy, label).toBe(ADMIN_POLICIES[path.replace(/^admin\/users\/[^/]+\//, 'admin/users/:id/')] ?? 'Admin');
      expect((await api(path, { phone: learner, method })).status, label).toBe(403);
    } else if (path.startsWith('auth/') || ['health', 'issue-attempts', 'push-key'].includes(path)) {
      expect(policy, label).toMatch(/^(Public|Google return|Original handoff|Local stand-in|Same origin|Session)/);
      continue;
    } else {
      expect(policy, label).toMatch(/^(Session|Member)/);
    }
    const refused = await api(path, { method });
    expect(refused.status, label).toBe(401);
    expect(refused.headers.get('cache-control'), label).toContain('no-store');
  }
});
