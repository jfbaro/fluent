import { signal } from './alerts.ts';
import { inspectInvitation } from './invitation-access.ts';
/**
 * Sign in with Google (decision 0022), next to email codes.
 *
 * The app that starts an attempt keeps a random handoff secret and sends only that to `start`. Google's answer
 * reaches `callback`, which records who signed in against the attempt but sets no cookie, because on an installed
 * iPhone app Google's pages, and so the callback, can open in a separate browser sheet that does not share the
 * app's cookies. The app then calls `collect` with its handoff secret and gets the session there. A repeated
 * answer (iOS can load the callback twice) finds the attempt answered and only redirects.
 *
 * The ID token comes straight from Google's token endpoint over TLS, so its signature need not be checked
 * (OpenID Connect Core 3.1.3.7); its issuer, audience, expiry and nonce are.
 */
import type { GoogleStart } from '@fluent/shared/api';
import type { Env, User } from './env.ts';
import { accountFor, normalizeEmail, signedIn } from './auth.ts';
import { hmac, randomToken } from './crypto.ts';
import { HttpError, OUTSIDE_CALL_MS, json, readJson } from './http.ts';
import { countEvent, edgeAllows, exceededLimit, limitedNetwork, limitsApply } from './protection.ts';

const ATTEMPT_TTL_MS = 10 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
/** Attempts one network can start in an hour */
export const GOOGLE_STARTS_PER_NETWORK_HOUR = 30;

type Outcome =
  | 'limited'
  | 'paced'
  | 'signedIn'
  | 'cancelled'
  | 'unverified'
  | 'signUpClosed'
  | 'withoutInvitation'
  | 'blocked'
  | 'failed';

/** Error codes the apps show for an attempt that did not sign in */
const REFUSALS: Record<Exclude<Outcome, 'signedIn'>, { code: string; message: string }> = {
  limited: { code: 'GOOGLE_LIMITED', message: 'Google is busy. Use an email code instead.' },
  paced: { code: 'SIGN_UP_PACED', message: 'Try again in a minute.' },
  cancelled: { code: 'GOOGLE_CANCELLED', message: 'Google sign-in was cancelled.' },
  unverified: { code: 'GOOGLE_UNVERIFIED', message: 'Google has not confirmed this email address.' },
  withoutInvitation: { code: 'INVITATION_REQUIRED', message: 'An invitation is needed to join.' },
  signUpClosed: { code: 'GOOGLE_SIGN_UP_CLOSED', message: 'New accounts are not open right now.' },
  blocked: { code: 'GOOGLE_BLOCKED', message: 'This account cannot sign in.' },
  failed: { code: 'GOOGLE_FAILED', message: 'Google sign-in did not work. Try again.' }
};

/** Local development uses a stand-in for Google's pages when no client is configured, so tests need no network. */
function devStandIn(env: Env): boolean {
  return env.OTP_DELIVERY === 'dev-log' && !env.GOOGLE_CLIENT_ID;
}

export function googleEnabled(env: Env): boolean {
  return devStandIn(env) || (!!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET);
}

function callbackUrl(url: URL): string {
  return `${url.origin}/api/v1/auth/google/callback`;
}

function base64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function handoffMac(env: Env, handoff: string): Promise<string> {
  return hmac(env.SESSION_PEPPER, `google:${handoff}`);
}

function validHandoff(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value))
    throw new HttpError(400, 'INVALID_REQUEST', 'Start Google sign-in again.');
  return value;
}

export async function startGoogle(request: Request, env: Env, url: URL): Promise<Response> {
  if (!googleEnabled(env)) throw new HttpError(404, 'NOT_FOUND');
  const network = limitedNetwork(request, env);
  if (!(await edgeAllows(env.AUTH_LIMITER, network)))
    throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', 60);
  const body = await readJson(request);
  const handoff = validHandoff(body.handoff);
  const returnTo = body.returnTo === 'admin' ? 'admin' : 'learner';
  const now = Date.now();
  if (network && limitsApply(request, env)) {
    const net = await hmac(env.OTP_PEPPER, network);
    const exceeded = await exceededLimit(
      env,
      [{ bucket: `google-network-hour:${net}`, max: GOOGLE_STARTS_PER_NETWORK_HOUR, windowMs: HOUR }],
      now
    );
    if (exceeded) throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', exceeded.retryAfter);
  }
  const ticket = body.invitation === undefined ? null : await inspectInvitation(request, env, body.invitation, now);
  if (ticket && !ticket.id) throw new HttpError(403, 'INVITATION_REQUIRED');
  const state = randomToken();
  const verifier = randomToken(48);
  const nonce = randomToken(16);
  await env.DB.prepare(
    `INSERT INTO google_sign_ins (id, handoff_mac, code_verifier, nonce, return_to, expires_at, created_at,invitation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      state,
      await handoffMac(env, handoff),
      verifier,
      nonce,
      returnTo,
      now + ATTEMPT_TTL_MS,
      now,
      ticket?.id ?? null
    )
    .run();

  let target: URL;
  if (devStandIn(env)) {
    target = new URL('/api/v1/auth/google/dev-account', url.origin);
    target.searchParams.set('state', state);
  } else {
    const challenge = base64Url(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    );
    target = new URL(AUTHORIZE_URL);
    target.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      redirect_uri: callbackUrl(url),
      response_type: 'code',
      scope: 'openid email',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account'
    }).toString();
  }
  const answer: GoogleStart = { url: target.toString() };
  return json(answer);
}

interface Claims {
  iss?: unknown;
  aud?: unknown;
  exp?: unknown;
  nonce?: unknown;
  email?: unknown;
  email_verified?: unknown;
}

function decodeIdToken(token: string): Claims {
  const part = token.split('.')[1];
  if (!part) throw new Error('malformed ID token');
  const text = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as Claims;
}

/** Exchanges Google's code for the person's verified address, or says why there is none. Throws when the answer is not for this attempt. */
export async function verifiedEmail(
  env: Env,
  url: URL,
  code: string,
  attempt: { code_verifier: string; nonce: string },
  now: number,
  fetcher: typeof fetch = fetch
): Promise<string | 'unverified'> {
  let claims: Claims;
  if (devStandIn(env)) {
    // The stand-in's code is the address typed on its page. Addresses starting with "unverified" act like a
    // Google account whose address Google has not confirmed.
    const email = code.startsWith('dev:') ? code.slice(4) : '';
    claims = {
      iss: 'https://accounts.google.com',
      aud: 'dev',
      exp: now / 1000 + 300,
      nonce: attempt.nonce,
      email,
      email_verified: !email.startsWith('unverified')
    };
  } else {
    const res = await fetcher(TOKEN_URL, {
      method: 'POST',
      // A Worker request waits at most as long as Google sign-in is worth: never for good
      signal: AbortSignal.timeout(OUTSIDE_CALL_MS),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID!,
        client_secret: env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: callbackUrl(url),
        grant_type: 'authorization_code',
        code_verifier: attempt.code_verifier
      })
    });
    if (!res.ok) throw new Error(`token endpoint answered ${res.status}`);
    const body = (await res.json()) as { id_token?: unknown };
    if (typeof body.id_token !== 'string') throw new Error('no ID token');
    claims = decodeIdToken(body.id_token);
    if (!ISSUERS.has(String(claims.iss)) || claims.aud !== env.GOOGLE_CLIENT_ID)
      throw new Error('ID token for someone else');
  }
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < now) throw new Error('expired ID token');
  if (claims.nonce !== attempt.nonce) throw new Error('ID token for another attempt');
  const email = normalizeEmail(claims.email);
  return email && claims.email_verified === true ? email : 'unverified';
}

/** What a Google sign-in for this account comes to: blocked accounts and new people while sign-up is paused are refused */
function outcomeFor(account: Awaited<ReturnType<typeof accountFor>>): { outcome: Outcome; userId?: string } {
  if (account === 'paced') return { outcome: 'paced' };
  if (account === 'invitation') return { outcome: 'withoutInvitation' };
  if (account === 'paused') return { outcome: 'signUpClosed' };
  if (!account) return { outcome: 'failed' };
  return account.status === 'blocked' ? { outcome: 'blocked' } : { outcome: 'signedIn', userId: account.id };
}

function backTo(url: URL, returnTo: string | undefined): Response {
  const path = returnTo === 'admin' ? '/admin/?google=1' : '/sign-in/google';
  return new Response(null, {
    status: 303,
    headers: { Location: `${url.origin}${path}`, 'Cache-Control': 'no-store' }
  });
}

export async function googleCallback(request: Request, env: Env, url: URL, ctx?: ExecutionContext): Promise<Response> {
  if (!googleEnabled(env)) throw new HttpError(404, 'NOT_FOUND');
  if (!(await edgeAllows(env.AUTH_LIMITER, limitedNetwork(request, env))))
    throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', 60);
  const state = url.searchParams.get('state') ?? '';
  if (!/^[0-9a-f]{64}$/.test(state)) return backTo(url, undefined);
  const now = Date.now();
  const later = (work: Promise<unknown>) =>
    ctx ? ctx.waitUntil(work.catch(() => undefined)) : void work.catch(() => undefined);
  // Only the first answer for an attempt is used; a repeat finds it answered and is only sent back.
  const attempt = await env.DB.prepare(
    `UPDATE google_sign_ins SET answered_at = ? WHERE id = ? AND answered_at IS NULL AND expires_at > ?
     RETURNING code_verifier, nonce, return_to,invitation_id`
  )
    .bind(now, state, now)
    .first<{ code_verifier: string; nonce: string; return_to: string; invitation_id: string | null }>();
  if (!attempt) {
    const known = await env.DB.prepare(`SELECT return_to FROM google_sign_ins WHERE id = ?`)
      .bind(state)
      .first<{ return_to: string }>();
    return backTo(url, known?.return_to);
  }

  const devEmail = devStandIn(env) ? url.searchParams.get('email') : null;
  const code = devEmail ? `dev:${devEmail.trim().toLowerCase()}` : url.searchParams.get('code');
  let result: { outcome: Outcome; userId?: string };
  if (url.searchParams.get('error') === 'rate_limit_exceeded') {
    later(signal(env, { google: 1 }, now));
    result = { outcome: 'limited' };
  } else if (url.searchParams.get('error') || !code) result = { outcome: 'cancelled' };
  else {
    try {
      const email = await verifiedEmail(env, url, code, attempt, now);
      result =
        email === 'unverified'
          ? { outcome: 'unverified' }
          : outcomeFor(await accountFor(request, env, email, now, attempt.invitation_id));
    } catch (err) {
      console.error('google sign-in failed', err instanceof Error ? err.message : String(err));
      result = { outcome: 'failed' };
    }
  }
  await env.DB.prepare(`UPDATE google_sign_ins SET outcome = ?, user_id = ? WHERE id = ?`)
    .bind(result.outcome, result.userId ?? null, state)
    .run();
  if (result.outcome !== 'paced') later(countEvent(env, `google.${result.outcome}`, now));
  return backTo(url, attempt.return_to);
}

/** The app that started an attempt collects its session with its handoff secret. 202 while Google has not answered. */
export async function collectGoogle(request: Request, env: Env): Promise<Response> {
  if (!googleEnabled(env)) throw new HttpError(404, 'NOT_FOUND');
  if (!(await edgeAllows(env.AUTH_LIMITER, limitedNetwork(request, env))))
    throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', 60);
  const body = await readJson(request);
  const mac = await handoffMac(env, validHandoff(body.handoff));
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT id, answered_at, outcome, user_id, collected_at, expires_at FROM google_sign_ins WHERE handoff_mac = ?`
  )
    .bind(mac)
    .first<{
      id: string;
      answered_at: number | null;
      outcome: Outcome | null;
      user_id: string | null;
      collected_at: number | null;
      expires_at: number;
    }>();
  const expired = () => new HttpError(410, 'GOOGLE_EXPIRED', 'This Google sign-in has expired. Try again.');
  if (!row || row.collected_at || row.expires_at < now) throw expired();
  if (!row.answered_at || !row.outcome) return json({ pending: true }, 202);
  const taken = await env.DB.prepare(
    `UPDATE google_sign_ins SET collected_at = ? WHERE id = ? AND collected_at IS NULL`
  )
    .bind(now, row.id)
    .run();
  if (!taken.meta.changes) throw expired();
  if (row.outcome !== 'signedIn' || !row.user_id) {
    const refusal = REFUSALS[row.outcome === 'signedIn' ? 'failed' : row.outcome];
    if (row.outcome === 'paced') throw new HttpError(429, refusal.code, refusal.message, 60);
    throw new HttpError(403, refusal.code, refusal.message);
  }
  const user = await env.DB.prepare(`SELECT id, email, role, status FROM users WHERE id = ?`)
    .bind(row.user_id)
    .first<User>();
  if (!user || user.status === 'blocked') throw new HttpError(403, REFUSALS.blocked.code, REFUSALS.blocked.message);
  return signedIn(env, user, now, 'google');
}

/** Local development only: a stand-in for Google's account chooser, so journeys can be tested with no network */
export function devAccountPage(env: Env, url: URL): Response {
  if (!devStandIn(env)) throw new HttpError(404, 'NOT_FOUND');
  const state = (url.searchParams.get('state') ?? '').replace(/[^0-9a-f]/g, '');
  // nosemgrep: javascript.lang.security.html-in-template-string -- local stand-in only; state is hex digits only
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Google (local stand-in)</title></head><body>
<h1>Choose an account</h1>
<form method="get" action="/api/v1/auth/google/callback">
<input type="hidden" name="state" value="${state}">
<label>Email <input id="google-email" name="email" type="email" required></label>
<button type="submit">Continue</button>
<button type="submit" name="error" value="access_denied" formnovalidate>Cancel</button>
</form></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
