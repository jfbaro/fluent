/**
 * Sessions (decision 0235): a 180-day cookie routed to the account's own store, signed so only the Worker can make
 * one, and renewed as it is used.
 */
import { clipCookie } from '../release/clip-pass.ts';
import { DAY_MS, HOUR_MS } from '@fluent/shared/time';
import type { Env, User } from '../env.ts';
import { hmac, randomToken, safeEqual } from '../crypto.ts';
import { fail, HttpError, json, readCookie, setCookie } from '../http.ts';
import { sendToStore } from '../learner-store/store-client.ts';

export const SESSION_TTL_MS = 180 * DAY_MS;
export const SESSION_COOKIE = 'fluent_session';
const passes = new WeakMap<Request, string>();
const TOKEN = /^[0-9a-f]{64}$/;
const ROUTED = /^([a-zA-Z0-9_-]{1,80})\.([0-9a-f]{64})\.([0-9a-f]{64})$/;
const renewals = new WeakMap<Request, string>();
const cookie = (env: Env, value: string) =>
  setCookie(env, SESSION_COOKIE, value, { maxAgeS: value ? SESSION_TTL_MS / 1000 : 0, sameSite: 'Lax' });

const signature = (env: Env, id: string, token: string) => hmac(env.SESSION_PEPPER, 'session:' + id + ':' + token);
async function routed(env: Env, id: string, token: string) {
  return cookie(env, id + '.' + token + '.' + (await signature(env, id, token)));
}

/** `key`: the passkey that opened it, which must still exist when the session is written (decision 0534) */
export async function openSession(env: Env, id: string, now: number, method: User['via'], key?: string) {
  const token = randomToken();
  const result = await sendToStore(env, id, 'open', undefined, now, {
    mac: await hmac(env.SESSION_PEPPER, token),
    via: method ?? 'code',
    ...(key ? { key } : {})
  });
  if (!result.ok) throw new HttpError(result.status, 'SIGNED_OUT', 'Sign in to continue.');
  return routed(env, id, token);
}

/** /me renews a valid cookie daily. Other requests can carry the hourly renewal too. */
export function renewedSessionCookie(request: Request, env: Env): string | null {
  const value = readCookie(request, env, SESSION_COOKIE);
  return renewals.get(request) ?? (value && (ROUTED.test(value) || TOKEN.test(value)) ? cookie(env, value) : null);
}
export function attachRenewal(request: Request, response: Response) {
  const value = renewals.get(request);
  if (value && !response.headers.has('Set-Cookie')) response.headers.set('Set-Cookie', value);
  const pass = passes.get(request);
  if (pass) response.headers.append('Set-Cookie', pass);
  return response;
}

async function credentials(request: Request, env: Env, now: number) {
  const value = readCookie(request, env, SESSION_COOKIE);
  if (!value) return null;
  const parts = ROUTED.exec(value);
  if (parts) {
    const [, id, token, tag] = parts;
    if (!safeEqual(tag!, await signature(env, id!, token!))) return null;
    return { id: id!, token: token!, mac: await hmac(env.SESSION_PEPPER, token!), legacy: false };
  }
  if (!TOKEN.test(value)) return null;
  const mac = await hmac(env.SESSION_PEPPER, value);
  const row = await env.DB.prepare(
    'SELECT user_id,last_seen_at FROM sessions WHERE token_mac=? AND revoked_at IS NULL AND expires_at>?'
  )
    .bind(mac, now)
    .first<{ user_id: string; last_seen_at: number }>();
  return row ? { id: row.user_id, token: value, mac, legacy: true, due: now - row.last_seen_at >= HOUR_MS } : null;
}

/** The actions that carry the phone's own body to its store. `extra` is what the Worker adds for them. */
const WITH_BODY = ['sync', 'usage'];

export async function withSession(
  request: Request,
  env: Env,
  action: 'sync' | 'usage' | 'check' | 'logout' | 'logout-all',
  now = Date.now(),
  extra: Record<string, string> = {}
) {
  const auth = await credentials(request, env, now);
  if (!auth) return fail(401, 'SIGNED_OUT', 'Sign in to continue.');
  const carries = WITH_BODY.includes(action);
  const result = await sendToStore(env, auth.id, action, carries ? request : undefined, now, {
    ...extra,
    mac: auth.mac,
    legacy: auth.legacy ? '1' : '0',
    fresh: /^\/api\/v1\/(?:admin\/|me$)/.test(new URL(request.url).pathname) ? '1' : '0'
  });
  if (result.ok && (carries || action === 'check')) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/audio/') || path === '/api/v1/me' || action === 'sync') {
      passes.set(request, await clipCookie(env, readCookie(request, env, SESSION_COOKIE)!, now));
    }
  }
  if (result.headers.has('renew') || (auth.legacy && auth.due && result.ok && (carries || action === 'check'))) {
    renewals.set(request, await routed(env, auth.id, auth.token));
    const clean = new Response(result.body, result);
    clean.headers.delete('renew');
    return clean;
  }
  return result;
}
export async function getUser(request: Request, env: Env): Promise<User | null> {
  const result = await withSession(request, env, 'check');
  if (result.status === 401) return null;
  if (!result.ok) throw new HttpError(503, 'SESSION_UNAVAILABLE');
  return result.json<User>();
}

export async function signOut(request: Request, env: Env, everywhere: boolean) {
  const result = await withSession(request, env, everywhere ? 'logout-all' : 'logout');
  if (!result.ok && result.status !== 401) throw new HttpError(503, 'SESSION_UNAVAILABLE');
  const answer = json({ signedOut: true }, 200, { 'Set-Cookie': cookie(env, '') });
  answer.headers.append('Set-Cookie', await clipCookie(env, '', Date.now()));
  return answer;
}
