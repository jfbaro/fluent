import { it, expect, vi } from 'vitest';
import { STAGING_ORIGIN } from './policies.mjs';
import { setupWeekly } from './setup-weekly.mjs';

const accounts = { learner: 'student@example.invalid', admin: 'checks@example.invalid' };
const issued = 'test-id.' + 'b'.repeat(64) + '.' + 'e'.repeat(64);
const cookie = '__Host-fluent_session=' + issued;
const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
google.search = new URLSearchParams({
  redirect_uri: STAGING_ORIGIN + '/api/v1/auth/google/callback',
  prompt: 'select_account',
  response_type: 'code',
  scope: 'openid email'
}).toString();

function setup(role, options = {}) {
  const open = vi.fn(),
    send = vi.fn(),
    check = vi.fn(),
    wait = vi.fn();
  let pending = true;
  const user = { role, email: accounts[role], ...options.user };
  const session = cookie + '; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age=15552000';
  const request = vi.fn(async (url) => {
    if (url.endsWith('/start')) return Response.json({ url: options.url ?? google.href });
    if (url.endsWith('/collect')) {
      if (pending) {
        pending = false;
        return Response.json({ pending: true }, { status: 202 });
      }
      if (options.error) throw Error('private server error');
      const response = Response.json({ user }, { headers: { 'set-cookie': options.cookie ?? session } });
      response.headers.append('set-cookie', options.duplicate ? session : 'unrelated=private');
      return response;
    }
    if (url.endsWith('/me'))
      return Response.json(
        { user: options.changed ?? user, adminAccess: role === 'admin' && !options.denied },
        { status: options.status ?? 200, headers: { 'set-cookie': options.renewal ?? session } }
      );
    throw Error('unexpected request');
  });
  return { request, open, send, check, wait, accounts };
}

it('prepares only the affected hosted session through a separate sign-in (R490)', async () => {
  for (const role of ['learner', 'admin']) {
    const deps = setup(role);
    await setupWeekly(role, deps);
    expect(deps.check.mock.invocationCallOrder[0]).toBeLessThan(deps.request.mock.invocationCallOrder[0]);
    expect(deps.open.mock.calls).toEqual([[google.href]]);
    const calls = deps.request.mock.calls;
    expect(calls.map(([url]) => url)).toEqual(
      ['auth/google/start', 'auth/google/collect', 'auth/google/collect', 'me'].map(
        (path) => STAGING_ORIGIN + '/api/v1/' + path
      )
    );
    const { handoff } = JSON.parse(calls[0][1].body);
    expect(handoff).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse(calls[0][1].body)).toEqual({ handoff, returnTo: role });
    for (const [, options] of calls.slice(0, 3)) {
      expect(options).toMatchObject({ method: 'POST', redirect: 'error' });
      expect(options.headers.origin).toBe(STAGING_ORIGIN);
      expect(options.headers.cookie).toBeUndefined();
      expect(JSON.parse(options.body).handoff).toBe(handoff);
    }
    expect(calls[3][1]).toMatchObject({ method: 'GET', redirect: 'error', headers: { cookie } });
    expect(deps.send.mock.calls).toEqual([['staging-security', 'STAGING_' + role.toUpperCase() + '_SESSION', issued]]);
  }
});

it('never replaces a hosted session after an unverified sign-in or a different renewal', async () => {
  for (const options of [
    { user: { email: 'other@example.invalid' } },
    { user: { role: 'admin' } },
    { changed: { ...accounts, role: 'learner', email: 'other@example.invalid' } },
    { error: true },
    { cookie: 'unrelated=private' },
    { cookie: cookie + '; HttpOnly; Path=/' },
    { duplicate: true },
    { renewal: 'unrelated=private' },
    { status: 401 },
    { status: 403 },
    { status: 429 },
    { status: 503 },
    { denied: true }
  ]) {
    const role = options.denied ? 'admin' : 'learner';
    const deps = setup(role, options);
    const err = await setupWeekly(role, deps).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toContain(role);
    expect(err.message).not.toMatch(/private|@|test-id/);
    expect(deps.send).not.toHaveBeenCalled();
  }
});

it('does not open an unexpected provider or write outside the main-only environment', async () => {
  for (const url of [
    'https://other.invalid/',
    google.href.replace('staging.fluent', 'fluent'),
    google.href.replace('openid+email', 'openid+email+profile'),
    google.href.replace('select_account', 'none')
  ]) {
    const deps = setup('learner', { url });
    await expect(setupWeekly('learner', deps)).rejects.toThrow();
    expect(deps.open).not.toHaveBeenCalled();
    expect(deps.send).not.toHaveBeenCalled();
  }
  const deps = setup('admin');
  deps.check.mockImplementation(() => {
    throw Error('not main-only');
  });
  await expect(setupWeekly('admin', deps)).rejects.toThrow();
  await expect(setupWeekly('other', deps)).rejects.toThrow();
  expect(deps.request).not.toHaveBeenCalled();
  expect(deps.send).not.toHaveBeenCalled();
});
