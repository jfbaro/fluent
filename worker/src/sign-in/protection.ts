/**
 * Abuse protection for sign-in (docs/decisions/0014): network keys, the in-memory edge limiter, durable limits
 * in D1, the human check (Cloudflare Turnstile), the sign-up settings and the daily security counters.
 *
 * Order on a code request: edge limiter (no storage) → human check (no storage) → D1 limits → send.
 * A flood is turned away before it costs a database write or an email.
 */
import type { SignUpChoice, SignUpMode } from '@fluent/shared/api';
import { utcDay } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { hmac, randomId, safeEqual } from '../crypto.ts';
import { HttpError, readCookie, setCookie } from '../http.ts';

/**
 * The network a request comes from: an IPv4 address, or the /64 prefix of an IPv6 address (one home or
 * phone connection holds a whole /64, so limiting single IPv6 addresses would limit nothing).
 */
export function networkKey(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head = '', tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * Network key for limits, or null when no network limit applies. Local development (dev-log) limits only
 * requests that name a test network in X-Fluent-Test-Network, so tests can exercise the limits and everyday
 * local work is never slowed. dev-log is local only: setup-cloudflare.mjs never deploys it.
 */
export function limitedNetwork(request: Request, env: Env): string | null {
  if (env.OTP_DELIVERY === 'dev-log') return request.headers.get('X-Fluent-Test-Network')?.slice(0, 64) || null;
  return networkKey(request.headers.get('CF-Connecting-IP') ?? 'unknown');
}

/** Same rule for per-address limits: off in local development unless the request names a test network. */
export function limitsApply(request: Request, env: Env): boolean {
  return env.OTP_DELIVERY !== 'dev-log' || request.headers.has('X-Fluent-Test-Network');
}

/**
 * First line: the Workers Rate Limiting binding, counted in memory at each Cloudflare location, so a flood
 * is refused without touching D1. Approximate by design; the exact limits follow in D1.
 */
export async function edgeAllows(limiter: RateLimit | undefined, key: string | null): Promise<boolean> {
  if (!limiter || !key) return true;
  const { success } = await limiter.limit({ key });
  return success;
}

/**
 * The first check of every sign-in step: the network behind the request, once the edge limiter lets it through.
 * Answers 429 with a minute's wait otherwise. Returns the network for the exact limits that follow in D1.
 */
export async function signInNetwork(
  request: Request,
  env: Env,
  message = 'Too many attempts. Try again later.'
): Promise<string | null> {
  const network = limitedNetwork(request, env);
  if (!(await edgeAllows(env.AUTH_LIMITER, network))) throw new HttpError(429, 'RATE_LIMITED', message, 60);
  return network;
}

export interface Limit {
  bucket: string;
  max: number;
  windowMs: number;
}

/**
 * Fixed-window limits stored in D1, all counted in one batch. A counter stops one above its maximum, so a
 * refused flood cannot push a window further. Returns the first exceeded limit with seconds until it resets.
 */
export async function exceededLimit(
  env: Env,
  limits: Limit[],
  now = Date.now()
): Promise<{ limit: Limit; retryAfter: number } | null> {
  if (limits.length === 0) return null;
  const rows = await env.DB.batch<{ count: number; window_start: number }>(
    limits.map((l) =>
      env.DB.prepare(
        `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?1, ?2, 1)
         ON CONFLICT(bucket) DO UPDATE SET
           count = CASE WHEN rate_limits.window_start <= ?2 - ?3 THEN 1 ELSE MIN(rate_limits.count + 1, ?4 + 1) END,
           window_start = CASE WHEN rate_limits.window_start <= ?2 - ?3 THEN ?2 ELSE rate_limits.window_start END
         RETURNING count, window_start`
      ).bind(l.bucket, now, l.windowMs, l.max)
    )
  );
  for (let i = 0; i < limits.length; i++) {
    const row = rows[i]?.results[0];
    const limit = limits[i]!;
    if (row && row.count > limit.max)
      return { limit, retryAfter: Math.max(1, Math.ceil((row.window_start + limit.windowMs - now) / 1000)) };
  }
  return null;
}

// ---------- Browser key: a limit per browser (decision 0014) ----------

const BROWSER_COOKIE = 'fluent_browser';
/** Chromium keeps a cookie at most 400 days */
const BROWSER_COOKIE_DAYS = 400;

/**
 * The browser's key, from a cookie the Worker signed. Only the Worker can make one, and only for a request
 * that passed the human check, so a browser that throws its key away has to pass the check again to get
 * another. Null when the cookie is missing or not signed by this Worker.
 */
export async function browserKey(request: Request, env: Env): Promise<string | null> {
  const value = readCookie(request, env, BROWSER_COOKIE);
  const [id, mac] = value?.split('.') ?? [];
  if (!id || !mac || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const expected = (await hmac(env.OTP_PEPPER, `browser:${id}`)).slice(0, 32);
  return safeEqual(expected, mac) ? id : null;
}

/** A new browser key and the Set-Cookie header that stores it */
export async function newBrowserKey(env: Env): Promise<{ id: string; cookie: string }> {
  const id = randomId();
  const mac = (await hmac(env.OTP_PEPPER, `browser:${id}`)).slice(0, 32);
  return {
    id,
    cookie: setCookie(env, BROWSER_COOKIE, `${id}.${mac}`, {
      maxAgeS: BROWSER_COOKIE_DAYS * 86_400,
      sameSite: 'Strict'
    })
  };
}

/**
 * Two addresses per browser, then a wait measured from the second (decision 0014). A code to an address this
 * browser already got a code for, in the last half hour, is not counted: resending to your own address never
 * meets this limit (the per-address limits cover resends). An address that was refused never becomes known.
 * One batch, two statements: the browser's count goes up only for an address it has not used yet, and the
 * address becomes known only when that count allowed it. Returns the wait when the browser must wait.
 */
export async function browserAllows(
  env: Env,
  browser: string,
  emailMac: string,
  { maxAddresses, waitMs }: { maxAddresses: number; waitMs: number },
  now = Date.now()
): Promise<{ retryAfter: number } | null> {
  const key = `code-browser:${browser}`;
  const known = `code-browser-address:${browser}:${emailMac}`;
  // The wait after the second address ends at most two waits after the first, so an address stays known that long.
  const knownMs = 2 * waitMs;
  const [counted] = await env.DB.batch<{ count: number; window_start: number }>([
    env.DB.prepare(
      `INSERT INTO rate_limits (bucket, window_start, count)
         SELECT ?1, ?2, 1 WHERE NOT EXISTS (SELECT 1 FROM rate_limits WHERE bucket = ?5 AND window_start > ?2 - ?6)
       ON CONFLICT(bucket) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start <= ?2 - ?3 THEN 1 ELSE MIN(rate_limits.count + 1, ?4 + 1) END,
         window_start = CASE
           WHEN rate_limits.window_start <= ?2 - ?3 THEN ?2
           WHEN rate_limits.count + 1 = ?4 THEN ?2
           ELSE rate_limits.window_start END
       RETURNING count, window_start`
    ).bind(key, now, waitMs, maxAddresses, known, knownMs),
    env.DB.prepare(
      `INSERT INTO rate_limits (bucket, window_start, count)
         SELECT ?1, ?2, 1 WHERE (SELECT count FROM rate_limits WHERE bucket = ?3 AND window_start > ?2 - ?4) <= ?5
       ON CONFLICT(bucket) DO UPDATE SET window_start = ?2, count = 1 WHERE rate_limits.window_start <= ?2 - ?6`
    ).bind(known, now, key, waitMs, maxAddresses, knownMs)
  ]);
  const row = counted?.results[0];
  if (!row || row.count <= maxAddresses) return null;
  return { retryAfter: Math.max(1, Math.ceil((row.window_start + waitMs - now) / 1000)) };
}

export type HumanCheck = 'passed' | 'failed' | 'unavailable' | 'off';

/** Cloudflare's published Turnstile test secrets and the token their test widgets produce */
const TEST_SECRETS: Record<string, boolean | 'spent'> = {
  '1x0000000000000000000000000000000AA': true,
  '2x0000000000000000000000000000000AA': false,
  '3x0000000000000000000000000000000AA': 'spent'
};
const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

export function humanCheckEnabled(env: Env): boolean {
  return !!(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);
}

/**
 * Validates a Turnstile token once with siteverify. 'unavailable' means Cloudflare could not be asked; the
 * caller decides what that allows. In local development with a test secret, the documented test behaviour
 * is reproduced without the network, so tests are the same everywhere.
 */
export async function verifyHumanCheck(
  env: Env,
  token: unknown,
  ip: string | null,
  fetchFn: typeof fetch = fetch
): Promise<HumanCheck> {
  if (!humanCheckEnabled(env)) return 'off';
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) return 'failed';
  const secret = env.TURNSTILE_SECRET_KEY!;
  const test = TEST_SECRETS[secret];
  if (env.OTP_DELIVERY === 'dev-log' && test !== undefined)
    return test === true && token === DUMMY_TOKEN ? 'passed' : 'failed';
  const form = new FormData();
  form.set('secret', secret);
  form.set('response', token);
  if (ip) form.set('remoteip', ip);
  form.set('idempotency_key', randomId());
  try {
    const res = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(5000)
    });
    if (res.status >= 500) return 'unavailable';
    const out = (await res.json()) as { success?: boolean; action?: string; 'error-codes'?: string[] };
    if (out['error-codes']?.includes('internal-error')) return 'unavailable';
    return out.success === true && (!out.action || out.action === 'sign-in') ? 'passed' : 'failed';
  } catch {
    return 'unavailable';
  }
}

export interface SignUpSettings {
  /** The admin's sign-up switch (decision 0045) */
  chosen: SignUpChoice;
  /** What applies to email codes: sign-up needs emailed codes, so the admin-relay delivery mode is always invitation only */
  mode: SignUpMode;
  dailyCap: number;
  signUpPace?: number;
}

export async function signUpSettings(env: Env): Promise<SignUpSettings> {
  const { results } = await env.DB.prepare(
    `SELECT key, value FROM app_settings WHERE key IN ('signUp', 'signUpDailyCap','signUpPace')`
  ).all<{ key: string; value: string }>();
  const values = Object.fromEntries(results.map((r) => [r.key, r.value]));
  const chosen = signUpChoice(values.signUp);
  const cap = Number(values.signUpDailyCap);
  const pace = Number(values.signUpPace);
  return {
    chosen,
    mode: env.OTP_DELIVERY === 'admin-relay' ? 'invite' : chosen,
    ...(pace > 0 && Number.isInteger(pace) ? { signUpPace: pace } : {}),
    dailyCap: Number.isInteger(cap) && cap >= 0 ? cap : 200
  };
}

/** Security events counted per UTC day for the admin Overview (names in SECURITY_EVENTS, packages/shared/src/api.ts) */
export async function countEvent(env: Env, event: string, now = Date.now()): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO security_days (day, event, count) VALUES (?, ?, 1) ON CONFLICT(day, event) DO UPDATE SET count = count + 1`
  )
    .bind(utcDay(now), event)
    .run();
}

function signUpChoice(value: string | undefined): SignUpChoice {
  // Before decision 0045 the admin could also choose 'invite', which turned new people away exactly like 'paused'.
  return value === 'invitations' ? 'invitations' : value === 'paused' || value === 'invite' ? 'paused' : 'open';
}

/** The first sign-in screen never displays caps or needs their counts. */
export async function signUpOptions(env: Env): Promise<Pick<SignUpSettings, 'chosen' | 'mode'>> {
  const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key='signUp'").first<{ value: string }>();
  const chosen = signUpChoice(row?.value);
  return { chosen, mode: env.OTP_DELIVERY === 'admin-relay' ? 'invite' : chosen };
}
