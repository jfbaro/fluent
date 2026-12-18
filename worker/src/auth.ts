import { createLearner, inspectInvitation } from './invitation-access.ts';
import { visit, type VisitBalance } from './invitation-days.ts';
import { balance } from './invitations.ts';
/**
 * Email one-time-code sign-in with open sign-up (docs/decisions/0008, 0014, 0107).
 * Codes are 6 digits, expire in 10 minutes and allow 5 attempts. An address without an account gets a code
 * like any other; its account is created only when that code is verified, so a script that requests codes
 * creates nothing. Only HMACs are stored, except for a code an admin relays (admin-relay mode, or an account on a
 * domain no email reaches), which is kept until it expires.
 */
import { EMAIL_RE, type MeResponse } from '@fluent/shared/api';
import type { Env, User } from './env.ts';
import { hmac, randomCode, randomId, randomToken, safeEqual } from './crypto.ts';
import { utcDay } from '@fluent/shared/time';
import { capReachedEmail, codeDelivery, emailLanguage, signInEmail } from './emails.ts';
import { HttpError, json, readCookie, readJson, setCookie, str } from './http.ts';
import { removedAudioPass } from './audio-pass.ts';
import { EmailQuotaReached, sendEmail } from './resend.ts';
import {
  DAY,
  browserAllows,
  browserKey,
  countEvent,
  edgeAllows,
  exceededLimit,
  limitedNetwork,
  limitsApply,
  newBrowserKey,
  signUpSettings,
  tidy,
  verifyHumanCheck,
  type Limit
} from './protection.ts';

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const SESSION_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;
const SESSION_COOKIE = 'fluent_session';
const HOUR = 60 * 60 * 1000;

/** Limits on sign-in codes (decision 0014). The daily cap on codes to new addresses is an admin setting. */
export const CODE_LIMITS = {
  /** Addresses one browser can ask codes for before it waits; the wait starts at the last of them */
  addressesPerBrowser: 2,
  browserWaitMinutes: 15,
  perAddressMinute: 1,
  perAddressHour: 5,
  perAddressDay: 10,
  perNetworkHour: 30,
  newAddressesPerNetworkHour: 10,
  verificationsPerNetworkHour: 60
} as const;

export function normalizeEmail(value: unknown): string | null {
  const email = str(value, 254)?.toLowerCase() ?? null;
  return email && EMAIL_RE.test(email) ? email : null;
}

interface ExistingUser {
  id: string;
  email: string;
  role: User['role'];
  status: User['status'];
}

/** The account that uses this address, if there is one */
export function accountByEmail(env: Env, email: string): Promise<ExistingUser | null> {
  return env.DB.prepare(`SELECT id, email, role, status FROM users WHERE email = ?`).bind(email).first<ExistingUser>();
}

/**
 * The account of an address whose owner just proved it, with a verified code or through Google. An address with no
 * account becomes a learner account while sign-up is open, and gets 'paused' while the admin's switch has paused it
 * (decisions 0014 and 0045). Google confirms the address itself, so the switch applies even while an admin relays
 * email codes; the daily cap is about the email quota and does not apply here.
 */
export async function accountFor(
  request: Request,
  env: Env,
  email: string,
  now: number,
  invitation: string | null = null
): Promise<ExistingUser | 'paused' | 'invitation' | null> {
  const existing = await accountByEmail(env, email);
  if (existing) return existing;
  const created = await createLearner(request, env, email, now, invitation);
  if (created) await countEvent(env, 'account.created', now);
  const account = await accountByEmail(env, email);
  if (account) return account;
  return (await signUpSettings(env)).chosen === 'paused' ? 'paused' : 'invitation';
}

function tooMany(retryAfter: number): HttpError {
  return new HttpError(429, 'RATE_LIMITED', 'Too many codes requested. Try again later.', retryAfter);
}

export async function requestCode(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const network = limitedNetwork(request, env);
  if (!(await edgeAllows(env.AUTH_LIMITER, network))) throw tooMany(60);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!email) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
  const now = Date.now();
  const later = (work: Promise<unknown>) =>
    ctx ? ctx.waitUntil(work.catch(() => undefined)) : void work.catch(() => undefined);

  const ip = request.headers.get('CF-Connecting-IP');
  const ticket = body.invitation === undefined ? null : await inspectInvitation(request, env, body.invitation, now);
  if (ticket && !ticket.id) return json({ accepted: true });
  const user = await accountByEmail(env, email);
  // The human check applies to every request, so its answer never tells whether an address has an account.
  // When Cloudflare cannot be asked, people who already have an account still get their code.
  const check = await verifyHumanCheck(env, body.humanCheck, ip);
  if (check === 'failed') {
    later(countEvent(env, 'code.refusedByCheck', now));
    throw new HttpError(403, 'HUMAN_CHECK_FAILED', 'We could not confirm this request. Try again.');
  }
  if (check === 'unavailable' && !user)
    throw new HttpError(503, 'HUMAN_CHECK_UNAVAILABLE', 'Sign-up is briefly unavailable. Try again in a minute.');

  const emailMac = await hmac(env.OTP_PEPPER, email);
  const isNew = !user;
  // The browser's key, or a new one for a browser that passed the human check without one.
  const known = await browserKey(request, env);
  const minted = known ? null : await newBrowserKey(env);
  const browser = known ?? minted!.id;
  const setBrowser: Record<string, string> = minted ? { 'Set-Cookie': minted.cookie } : {};
  const limits: Limit[] = [];
  const limited = limitsApply(request, env);
  if (limited) {
    limits.push(
      { bucket: `code-address-minute:${emailMac}`, max: CODE_LIMITS.perAddressMinute, windowMs: 60_000 },
      { bucket: `code-address-hour:${emailMac}`, max: CODE_LIMITS.perAddressHour, windowMs: HOUR },
      { bucket: `code-address-day:${emailMac}`, max: CODE_LIMITS.perAddressDay, windowMs: DAY }
    );
    if (network) {
      const net = await hmac(env.OTP_PEPPER, network);
      limits.push({ bucket: `code-network-hour:${net}`, max: CODE_LIMITS.perNetworkHour, windowMs: HOUR });
      if (isNew)
        limits.push({
          bucket: `code-new-network-hour:${net}`,
          max: CODE_LIMITS.newAddressesPerNetworkHour,
          windowMs: HOUR
        });
    }
  }
  const exceeded = await exceededLimit(env, limits, now);
  if (exceeded) {
    later(countEvent(env, 'code.limited', now));
    throw tooMany(exceeded.retryAfter);
  }
  // Counted only for requests that passed every other limit, so a refused request costs the browser nothing.
  const browserWait = limited
    ? await browserAllows(
        env,
        browser,
        emailMac,
        { maxAddresses: CODE_LIMITS.addressesPerBrowser, waitMs: CODE_LIMITS.browserWaitMinutes * 60_000 },
        now
      )
    : null;
  if (browserWait) {
    later(countEvent(env, 'code.browserLimit', now));
    throw new HttpError(
      429,
      'BROWSER_LIMIT',
      'This browser has asked for codes for two addresses. Use one of those, or try another address later.',
      browserWait.retryAfter
    );
  }
  if (Math.random() < 0.02) later(tidy(env, now));

  // Who gets a code. The answer to the browser is the same either way, so it cannot be used to learn
  // whether an address has an account, is blocked, or arrived while sign-up was closed.
  let send = false;
  if (user) send = user.status !== 'blocked';
  else {
    const settings = await signUpSettings(env);
    if (settings.mode === 'open' || (settings.mode === 'invitations' && ticket?.id)) {
      const today = await exceededLimit(
        env,
        [{ bucket: `code-new-day:${utcDay(now)}`, max: settings.dailyCap, windowMs: 2 * DAY }],
        now
      );
      if (today) {
        later(countEvent(env, 'code.newAddressCapReached', now));
        later(alertOwner(env, now));
      } else send = true;
    } else
      later(
        countEvent(
          env,
          settings.mode === 'paused'
            ? 'code.signUpPaused'
            : settings.mode === 'invitations'
              ? 'code.withoutInvitation'
              : 'code.invitationOnly',
          now
        )
      );
  }
  if (!send) {
    if (user?.status === 'blocked') later(countEvent(env, 'code.blockedAccount', now));
    return json({ accepted: true }, 200, setBrowser);
  }

  const id = randomId();
  const code = randomCode();
  const mac = await hmac(env.OTP_PEPPER, `${id}:${emailMac}:${code}`);
  const delivery = codeDelivery(env, email);
  const relay = delivery === 'relay' && user ? code : null;
  await env.DB.batch([
    env.DB.prepare(`UPDATE otp_challenges SET consumed_at = ? WHERE email_mac = ? AND consumed_at IS NULL`).bind(
      now,
      emailMac
    ),
    env.DB.prepare(
      `INSERT INTO otp_challenges (id, email_mac, user_id, code_mac, relay_code, expires_at, created_at, invitation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, emailMac, user?.id ?? null, mac, relay, now + CODE_TTL_MS, now, ticket?.id ?? null)
  ]);
  const language = emailLanguage(body.language, request.headers.get('Accept-Language'));
  try {
    if (delivery === 'email')
      await sendEmail(
        env,
        { to: email, ...signInEmail(language, code, new URL(request.url).origin) },
        `sign-in-code/${id}`
      );
    else if (delivery === 'log') console.log(`[fluent dev] sign-in code for ${email}: ${code} (${language})`);
    // relay: administrators see the code in /admin until it expires
  } catch (err) {
    const quota = err instanceof EmailQuotaReached;
    later(countEvent(env, quota ? 'email.quotaReached' : 'email.failed', now));
    console.error('code delivery failed', err instanceof Error ? err.message : String(err));
    if (quota) throw new HttpError(503, 'EMAIL_QUOTA_REACHED', 'No more email codes can be sent today.');
    throw new HttpError(503, 'EMAIL_UNAVAILABLE', 'We cannot send codes right now. Try again later.');
  }
  later(countEvent(env, isNew ? 'code.sentNew' : 'code.sentExisting', now));
  return json({ accepted: true }, 200, setBrowser);
}

/** Tells the owner, once a UTC day, that the daily cap on codes to new addresses was reached */
async function alertOwner(env: Env, now: number): Promise<void> {
  if (env.OTP_DELIVERY !== 'email' || !env.OWNER_EMAIL) return;
  const once = await exceededLimit(env, [{ bucket: `alert-cap:${utcDay(now)}`, max: 1, windowMs: 2 * DAY }], now);
  if (once) return;
  await sendEmail(env, { to: env.OWNER_EMAIL, ...capReachedEmail() }, `cap-reached/${randomId()}`);
}

export async function verifyCode(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const network = limitedNetwork(request, env);
  if (!(await edgeAllows(env.AUTH_LIMITER, network)))
    throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', 60);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const code = typeof body.code === 'string' && /^\d{6}$/.test(body.code) ? body.code : null;
  if (!email || !code) throw new HttpError(400, 'INVALID_CODE', 'Enter the 6-digit code.');
  const now = Date.now();
  const later = (work: Promise<unknown>) =>
    ctx ? ctx.waitUntil(work.catch(() => undefined)) : void work.catch(() => undefined);
  if (network) {
    const net = await hmac(env.OTP_PEPPER, network);
    const exceeded = await exceededLimit(
      env,
      [{ bucket: `verify-network-hour:${net}`, max: CODE_LIMITS.verificationsPerNetworkHour, windowMs: HOUR }],
      now
    );
    if (exceeded) throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', exceeded.retryAfter);
  }
  const emailMac = await hmac(env.OTP_PEPPER, email);
  const row = await env.DB.prepare(
    `SELECT id, code_mac, expires_at,invitation_id FROM otp_challenges WHERE email_mac = ? AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1`
  )
    .bind(emailMac)
    .first<{ id: string; code_mac: string; expires_at: number; invitation_id: string | null }>();
  // Every guess spends an attempt before it is checked, in one statement, so parallel guesses cannot
  // get past the limit.
  const counted =
    row && row.expires_at >= now
      ? await env.DB.prepare(
          `UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ? AND attempts < ? AND consumed_at IS NULL RETURNING attempts`
        )
          .bind(row.id, MAX_ATTEMPTS)
          .first<{ attempts: number }>()
      : null;
  if (!row || !counted) throw new HttpError(401, 'CODE_EXPIRED', 'This code has expired. Request a new one.');
  const expected = await hmac(env.OTP_PEPPER, `${row.id}:${emailMac}:${code}`);
  if (!safeEqual(expected, row.code_mac)) {
    later(countEvent(env, 'verify.wrongCode', now));
    throw new HttpError(401, 'INVALID_CODE', 'That code is not right. Check it and try again.');
  }
  // A code signs in once: only the request that consumes it creates a session.
  const consumed = await env.DB.prepare(
    `UPDATE otp_challenges SET consumed_at = ?, relay_code = NULL WHERE id = ? AND consumed_at IS NULL`
  )
    .bind(now, row.id)
    .run();
  if (!consumed.meta.changes) throw new HttpError(401, 'CODE_EXPIRED', 'This code has expired. Request a new one.');

  // The first verified code creates the account, unless sign-up was paused after the code was sent (R32). This
  // person proved the address, so saying sign-up is paused tells them nothing about anyone else's. A blocked address
  // never gets here (it gets no code), but the status is checked again in case it was blocked while the code was open.
  const user = await accountFor(request, env, email, now, row.invitation_id);
  if (user === 'invitation') throw new HttpError(403, 'INVITATION_REQUIRED');
  if (user === 'paused') {
    later(countEvent(env, 'code.signUpPaused', now));
    throw new HttpError(403, 'SIGN_UP_PAUSED', 'New sign-ups are paused. Try again later.');
  }
  if (!user || user.status === 'blocked')
    throw new HttpError(401, 'CODE_EXPIRED', 'This code has expired. Request a new one.');

  return signedIn(env, user, now, 'code');
}

/**
 * The answer to a sign-in that worked, by code or by Google: the account, its new session's cookie, and whether the
 * account has progress saved on the server. A phone with no history waits for that progress before its first card
 * only when there is some (decisions 0114 and 0188).
 */
export async function invitationSummary(env: Env, user: User, now: number) {
  const choice = await env.DB.prepare("SELECT value FROM app_settings WHERE key='signUp'").first<{ value: string }>();
  const mode =
    choice?.value === 'invitations'
      ? ('invitations' as const)
      : choice?.value === 'open'
        ? ('open' as const)
        : ('paused' as const);
  return { mode, ...(mode === 'invitations' ? await balance(env, user.id, now) : { available: 0, earned: null }) };
}
export async function signedIn(env: Env, user: User, now: number, method: User['via']): Promise<Response> {
  const cookie = await openSession(env, user.id, now, method);
  const saved = await env.DB.prepare(`SELECT 1 AS saved FROM progress_batches WHERE user_id = ? LIMIT 1`)
    .bind(user.id)
    .first<{ saved: number }>();
  await visit(env, user.id, now);
  const answer: MeResponse = {
    invitations: await invitationSummary(env, user, now),
    user: { id: user.id, email: user.email, role: user.role },
    savedProgress: saved !== null
  };
  return json(answer, 200, { 'Set-Cookie': cookie });
}

/** Starts a 180-day session for an account that just proved its address, and returns its cookie. */
export async function openSession(env: Env, userId: string, now: number, method: User['via']): Promise<string> {
  const token = randomToken();
  const tokenMac = await hmac(env.SESSION_PEPPER, token);
  // A block may have committed after the address check. Only activate an eligible account,
  // then issue its session in the same D1 transaction as that decision.
  const [, session] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET status = 'active', last_seen_at = ?, updated_at = ?
       WHERE id = ? AND status IN ('invited', 'active')`
    ).bind(now, now, userId),
    env.DB.prepare(
      `INSERT INTO sessions (token_mac, user_id, created_at, expires_at, last_seen_at, method)
       SELECT ?, id, ?, ?, ?, ? FROM users WHERE id = ? AND status = 'active'`
    ).bind(tokenMac, now, now + SESSION_TTL_MS, now, method, userId)
  ]);
  if (!session?.meta.changes) throw new HttpError(401, 'SIGNED_OUT', 'Sign in to continue.');
  return sessionCookie(env, token);
}

const sessionCookie = (env: Env, token: string) =>
  setCookie(env, SESSION_COOKIE, token, { maxAgeS: SESSION_TTL_MS / 1000, sameSite: 'Lax' });

/**
 * The cookie of a session that getUser() has just accepted, for another 180 days. The server already keeps a session
 * for 180 days after its last use; without this the browser still dropped the cookie 180 days after sign-in, however
 * often the app was used, and the phone stopped taking new releases with no word (R108, decision 0106). The token is
 * the same, so the session's life on the server is unchanged.
 */
export function renewedSessionCookie(request: Request, env: Env): string | null {
  const token = readCookie(request, env, SESSION_COOKIE);
  return token && /^[0-9a-f]{64}$/.test(token) ? sessionCookie(env, token) : null;
}

export async function getUser(request: Request, env: Env): Promise<User | null> {
  const token = readCookie(request, env, SESSION_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const tokenMac = await hmac(env.SESSION_PEPPER, token);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT s.last_seen_at, s.method AS via, u.invitation_day AS day,u.invitation_bits AS bits,u.invitation_balance AS balance,u.id, u.email, u.role, u.status
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_mac = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status = 'active'`
  )
    .bind(tokenMac, now)
    .first<User & VisitBalance & { last_seen_at: number }>();
  if (!row) return null;
  const firstToday = row.role === 'learner' && (row.day === null || row.day < Math.floor(now / DAY));
  const touch = now - row.last_seen_at > TOUCH_INTERVAL_MS;
  if (firstToday) await visit(env, row.id, now, row, touch);
  if (touch) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_mac = ?`).bind(
        now,
        now + SESSION_TTL_MS,
        tokenMac
      ),
      ...(firstToday ? [] : [env.DB.prepare(`UPDATE users SET last_seen_at = ? WHERE id = ?`).bind(now, row.id)])
    ]);
  }
  return { id: row.id, email: row.email, role: row.role, status: row.status, via: row.via };
}

export async function requireUser(request: Request, env: Env): Promise<User> {
  const user = await getUser(request, env);
  if (!user) throw new HttpError(401, 'SIGNED_OUT', 'Sign in to continue.');
  return user;
}

export async function requireAdmin(request: Request, env: Env): Promise<User> {
  const user = await requireUser(request, env);
  if (user.role !== 'admin') throw new HttpError(403, 'FORBIDDEN', 'Administrator access is required.');
  if (!(await adminAccess(env, user)))
    throw new HttpError(403, 'ADMIN_NEEDS_GOOGLE', 'Sign in to the admin with Google.');
  return user;
}

/**
 * The admin accepts only sessions signed in with Google (decision 0022). The owner can open a break-glass window
 * for email codes from the Mac (`npm run admin:break-glass`), which sets `adminCodesUntil` in app_settings.
 */
export async function adminCodesAllowed(env: Env, now = Date.now()): Promise<boolean> {
  const row = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = 'adminCodesUntil'`).first<{
    value: string;
  }>();
  return Number(row?.value) > now;
}

/** Whether this administrator's session may use the admin */
export async function adminAccess(env: Env, user: User): Promise<boolean> {
  return user.role === 'admin' && (user.via === 'google' || (await adminCodesAllowed(env)));
}

export async function signOut(request: Request, env: Env, everywhere: boolean): Promise<Response> {
  const token = readCookie(request, env, SESSION_COOKIE);
  const now = Date.now();
  if (token && /^[0-9a-f]{64}$/.test(token)) {
    const tokenMac = await hmac(env.SESSION_PEPPER, token);
    if (everywhere) {
      await env.DB.prepare(
        `UPDATE sessions SET revoked_at = ? WHERE user_id = (SELECT user_id FROM sessions WHERE token_mac = ?) AND revoked_at IS NULL`
      )
        .bind(now, tokenMac)
        .run();
    } else {
      await env.DB.prepare(`UPDATE sessions SET revoked_at = ? WHERE token_mac = ?`).bind(now, tokenMac).run();
    }
  }
  const out = json({ signedOut: true }, 200, {
    'Set-Cookie': setCookie(env, SESSION_COOKIE, '', { maxAgeS: 0, sameSite: 'Lax' })
  });
  // The recordings pass goes with the session on this phone (decision 0250)
  out.headers.append('Set-Cookie', removedAudioPass(env));
  return out;
}
