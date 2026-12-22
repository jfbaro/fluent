/**
 * Email one-time-code sign-in with open sign-up (docs/decisions/0008, 0014, 0107).
 * Codes are 6 digits, expire in 10 minutes and allow 5 attempts. An address without an account gets a code
 * like any other; its account is created only when that code is verified, so a script that requests codes
 * creates nothing. Only HMACs are stored, except for a code an admin relays (admin-relay mode, or an account on a
 * domain no email reaches), which is kept until it expires.
 */
import { signal } from '../operations/alerts.ts';
import { currentLoad } from '../operations/high-load.ts';
import { openSession, getUser } from './sessions.ts';
export { openSession, getUser, signOut, renewedSessionCookie } from './sessions.ts';
import { sendToStore } from '../learner-store/store-client.ts';
import { createLearner, inspectInvitation, paceReached } from './invitation-access.ts';
import { visit } from './invitation-days.ts';
import { balance } from './invitations.ts';
import { EMAIL_RE, type MeResponse } from '@fluent/shared/api';
import { forAdmin, type Env, type User } from '../env.ts';
import { hmac, randomCode, randomId, safeEqual } from '../crypto.ts';
import { DAY_MS, HOUR_MS, utcDay } from '@fluent/shared/time';
import { codeDelivery, emailLanguage, signInEmail } from '../mail/emails.ts';
import { HttpError, json, readJson, str, afterAnswer } from '../http.ts';
import { deliver, pendingCode } from '../mail/mail.ts';
import { CODE_TTL_MS, MAY_HAVE_ARRIVED, challenge, keepPrevious } from './code-mail.ts';
import {
  browserAllows,
  browserKey,
  countEvent,
  exceededLimit,
  limitsApply,
  newBrowserKey,
  signInNetwork,
  signUpSettings,
  type Limit,
  verifyHumanCheck
} from './protection.ts';

const MAX_ATTEMPTS = 5;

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
): Promise<ExistingUser | 'paused' | 'invitation' | 'paced' | null> {
  const existing = await accountByEmail(env, email);
  if (existing) return existing;
  const created = await createLearner(request, env, email, now, invitation);
  if (created) await countEvent(env, 'account.created', now);
  const account = await accountByEmail(env, email);
  if (account) return account;
  const settings = await signUpSettings(env);
  if (settings.chosen === 'paused') return 'paused';
  if (settings.signUpPace && (await paceReached(env, now))) return 'paced';
  return 'invitation';
}

const TOO_MANY_CODES = 'Too many codes requested. Try again later.';

function tooMany(retryAfter: number): HttpError {
  return new HttpError(429, 'RATE_LIMITED', TOO_MANY_CODES, retryAfter);
}

export async function requestCode(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const network = await signInNetwork(request, env, TOO_MANY_CODES);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!email) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
  const now = Date.now();

  const ip = request.headers.get('CF-Connecting-IP');
  const ticket = body.invitation === undefined ? null : await inspectInvitation(request, env, body.invitation, now);
  if (ticket && !ticket.id) return json({ accepted: true });
  const emailMac = await hmac(env.OTP_PEPPER, email);
  const [user, waiting, load] = await Promise.all([
    accountByEmail(env, email),
    env.OTP_DELIVERY === 'email' ? pendingCode(env, emailMac, now) : 0,
    currentLoad(env, now)
  ]);
  // The human check applies to every request, so its answer never tells whether an address has an account.
  // When Cloudflare cannot be asked, people who already have an account still get their code.
  const check = await verifyHumanCheck(env, body.humanCheck, ip);
  if (check === 'failed') {
    afterAnswer(ctx, countEvent(env, 'code.refusedByCheck', now));
    throw new HttpError(403, 'HUMAN_CHECK_FAILED', 'We could not confirm this request. Try again.');
  }
  if (check === 'unavailable')
    afterAnswer(ctx, Promise.all([signal(env, { check: 1 }, now), countEvent(env, 'code.checkUnavailable', now)]));
  if (check === 'unavailable' && !user)
    throw new HttpError(503, 'HUMAN_CHECK_UNAVAILABLE', 'Sign-up is briefly unavailable. Try again in a minute.');

  const isNew = !user;
  // The browser's key, or a new one for a browser that passed the human check without one.
  const known = await browserKey(request, env);
  const minted = known ? null : await newBrowserKey(env);
  const browser = known ?? minted!.id;
  const setBrowser: Record<string, string> = minted ? { 'Set-Cookie': minted.cookie } : {};
  const answer = {
    accepted: true,
    ...(load.active ? { highLoad: true } : {}),
    ...(load.waitSeconds > 1 ? { waitSeconds: load.waitSeconds } : {})
  };
  const limits: Limit[] = [];
  const limited = limitsApply(request, env);
  if (limited) {
    limits.push(
      {
        bucket: `code-address-minute:${emailMac}`,
        max: CODE_LIMITS.perAddressMinute,
        windowMs: load.active ? 120_000 : 60_000
      },
      { bucket: `code-address-hour:${emailMac}`, max: CODE_LIMITS.perAddressHour, windowMs: HOUR_MS },
      { bucket: `code-address-day:${emailMac}`, max: CODE_LIMITS.perAddressDay, windowMs: DAY_MS }
    );
    if (network) {
      const net = await hmac(env.OTP_PEPPER, network);
      limits.push({ bucket: `code-network-hour:${net}`, max: CODE_LIMITS.perNetworkHour, windowMs: HOUR_MS });
      if (isNew)
        limits.push({
          bucket: `code-new-network-hour:${net}`,
          max: CODE_LIMITS.newAddressesPerNetworkHour,
          windowMs: HOUR_MS
        });
    }
  }
  const exceeded = await exceededLimit(env, limits, now);
  if (exceeded) {
    afterAnswer(ctx, countEvent(env, 'code.limited', now));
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
    afterAnswer(ctx, countEvent(env, 'code.browserLimit', now));
    throw new HttpError(
      429,
      'BROWSER_LIMIT',
      'This browser has asked for codes for two addresses. Use one of those, or try another address later.',
      browserWait.retryAfter
    );
  }

  if (load.active && load.mode === 'automatic') afterAnswer(ctx, signal(env, { load: 1 }, now));
  if (waiting) return json({ ...answer, waitSeconds: waiting }, 200, setBrowser);
  // Who gets a code. The answer to the browser is the same either way, so it cannot be used to learn
  // whether an address has an account, is blocked, or arrived while sign-up was closed.
  let send = false;
  if (user) send = user.status !== 'blocked';
  else {
    const settings = await signUpSettings(env);
    if (settings.mode === 'open' || (settings.mode === 'invitations' && ticket?.id)) {
      const today = await exceededLimit(
        env,
        [{ bucket: `code-new-day:${utcDay(now)}`, max: settings.dailyCap, windowMs: 2 * DAY_MS }],
        now
      );
      if (today) {
        afterAnswer(ctx, countEvent(env, 'code.newAddressCapReached', now));
        afterAnswer(ctx, signal(env, { cap: 1 }, now));
      } else send = true;
    } else
      afterAnswer(
        ctx,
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
    if (user?.status === 'blocked') afterAnswer(ctx, countEvent(env, 'code.blockedAccount', now));
    return json(answer, 200, setBrowser);
  }

  const id = randomId();
  const code = randomCode();
  const mac = await hmac(env.OTP_PEPPER, `${id}:${emailMac}:${code}`);
  const delivery = codeDelivery(env, email);
  const relay = delivery === 'relay' && user ? code : null;
  const prepare = [
    keepPrevious(env, emailMac, now, delivery === 'email' ? id : null),
    challenge(env, id, emailMac, user?.id ?? null, mac, relay, now, ticket?.id ?? null, delivery === 'email')
  ];
  const language = emailLanguage(body.language, request.headers.get('Accept-Language'));
  if (delivery === 'email') {
    const outcome = await deliver(
      env,
      { to: email, ...signInEmail(language, code, new URL(request.url).origin) },
      { id, addressMac: emailMac, newAddress: isNew, prepare },
      ctx
    );
    if (outcome.status === 'later') afterAnswer(ctx, signal(env, { quota: 1 }, Date.now()));
    if (outcome.status === 'later')
      throw new HttpError(503, 'EMAIL_QUOTA_REACHED', 'Email limit reached.', outcome.retryAfterSeconds);
    return json(
      { ...answer, ...(outcome.status === 'queued' ? { waitSeconds: outcome.waitSeconds } : {}) },
      200,
      setBrowser
    );
  }
  await env.DB.batch(prepare);
  if (delivery === 'log') console.log(`[fluent dev] sign-in code for ${email}: ${code} (${language})`);
  afterAnswer(ctx, countEvent(env, isNew ? 'code.sentNew' : 'code.sentExisting', now));
  return json(answer, 200, setBrowser);
}

export async function verifyCode(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const network = await signInNetwork(request, env);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const code = typeof body.code === 'string' && /^\d{6}$/.test(body.code) ? body.code : null;
  if (!email || !code) throw new HttpError(400, 'INVALID_CODE', 'Enter the 6-digit code.');
  const now = Date.now();
  if (network) {
    const net = await hmac(env.OTP_PEPPER, network);
    const exceeded = await exceededLimit(
      env,
      [{ bucket: `verify-network-hour:${net}`, max: CODE_LIMITS.verificationsPerNetworkHour, windowMs: HOUR_MS }],
      now
    );
    if (exceeded) throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', exceeded.retryAfter);
  }
  const emailMac = await hmac(env.OTP_PEPPER, email);
  // Spend an attempt on both before checking either, including concurrent guesses. A code whose email may be in the
  // inbox already counts, even before Resend's answer is known (R274).
  const guesses = await env.DB.prepare(
    `UPDATE otp_challenges SET attempts=attempts+1 WHERE email_mac=?1
    AND consumed_at IS NULL AND (expires_at>=?2 OR ${MAY_HAVE_ARRIVED}) AND attempts<?3 RETURNING id,code_mac,invitation_id`
  )
    .bind(emailMac, now, MAX_ATTEMPTS)
    .all<{ id: string; code_mac: string; invitation_id: string | null }>();
  if (!guesses.results.length) throw new HttpError(401, 'CODE_EXPIRED', 'This code has expired. Request a new one.');
  const matches = await Promise.all(
    guesses.results.map(async (candidate) =>
      safeEqual(await hmac(env.OTP_PEPPER, `${candidate.id}:${emailMac}:${code}`), candidate.code_mac)
        ? candidate
        : null
    )
  );
  const row = matches.find(Boolean);
  if (!row) {
    afterAnswer(ctx, countEvent(env, 'verify.wrongCode', now));
    throw new HttpError(401, 'INVALID_CODE', 'That code is not right. Check it and try again.');
  }
  // A code signs in once: only the request that consumes it creates a session.
  // A code used before Resend answered starts its ten minutes now, in case a paced sign-up hands it back.
  const consumed = await env.DB.prepare(
    `UPDATE otp_challenges SET consumed_at = ?1, relay_code = NULL,
     expires_at = CASE WHEN id=?2 AND expires_at=-1 THEN ?1+?4 ELSE expires_at END WHERE email_mac=?3 AND consumed_at IS NULL
     AND ?2 IN (SELECT id FROM otp_challenges WHERE id=?2 AND consumed_at IS NULL AND (expires_at>=?1 OR ${MAY_HAVE_ARRIVED}))`
  )
    .bind(now, row.id, emailMac, CODE_TTL_MS)
    .run();
  if (!consumed.meta.changes) throw new HttpError(401, 'CODE_EXPIRED', 'This code has expired. Request a new one.');

  // The first verified code creates the account, unless sign-up was paused after the code was sent (R32). This
  // person proved the address, so saying sign-up is paused tells them nothing about anyone else's. A blocked address
  // never gets here (it gets no code), but the status is checked again in case it was blocked while the code was open.
  const user = await accountFor(request, env, email, now, row.invitation_id);
  if (user === 'paced') {
    // This request alone claimed the matching code and has issued no session. Keep the original deadline.
    await env.DB.prepare(
      `UPDATE otp_challenges SET consumed_at=NULL,attempts=attempts-1
      WHERE id=? AND consumed_at=? AND expires_at>? AND NOT EXISTS (
        SELECT 1 FROM otp_challenges WHERE email_mac=? AND created_at>?)`
    )
      .bind(row.id, now, now, emailMac, now)
      .run();
    throw new HttpError(429, 'SIGN_UP_PACED', 'Try again in a minute.', 60);
  }
  if (user === 'invitation') throw new HttpError(403, 'INVITATION_REQUIRED');
  if (user === 'paused') {
    afterAnswer(ctx, countEvent(env, 'code.signUpPaused', now));
    throw new HttpError(403, 'SIGN_UP_PAUSED', 'New sign-ups are paused. Try again later.');
  }
  if (!user || user.status === 'blocked')
    throw new HttpError(401, 'CODE_EXPIRED', 'This code has expired. Request a new one.');

  const response = await signedIn(env, user, now, 'code');
  if (env.OTP_DELIVERY === 'email') afterAnswer(ctx, countEvent(env, 'verify.signedIn', now));
  return response;
}

/**
 * The answer to a sign-in that worked, by code, by Google or with a passkey: the account, its new session's cookie, and whether the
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
export async function signedIn(
  env: Env,
  user: User,
  now: number,
  method: User['via'],
  key?: string
): Promise<Response> {
  const cookie = await openSession(env, user.id, now, method, key);
  if (method === 'google' && env.OTP_DELIVERY === 'email') {
    await env.DB.prepare(
      'UPDATE otp_challenges SET consumed_at=? WHERE email_mac=? AND consumed_at IS NULL AND expires_at=-1'
    )
      .bind(now, await hmac(env.OTP_PEPPER, user.email))
      .run();
  }
  const saved = await sendToStore(env, user.id, 'saved');
  if (!saved.ok) throw new HttpError(503, 'PROGRESS_UNAVAILABLE');
  await visit(env, user.id, now);
  const progress = await saved.json<{ saved: boolean; erased?: string }>();
  const answer: MeResponse = {
    invitations: await invitationSummary(env, user, now),
    user: { id: user.id, email: user.email, role: user.role },
    savedProgress: progress.saved,
    ...(progress.erased ? { erasedProgress: progress.erased } : {})
  };
  return json(answer, 200, { 'Set-Cookie': cookie });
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
    throw new HttpError(403, 'ADMIN_NEEDS_GOOGLE', 'Sign in to the admin with Google or its passkey.');
  return user;
}

/**
 * The admin accepts only sessions signed in with Google (decision 0022) or with its own passkey (0535). The owner can open a break-glass window
 * for email codes from the Mac (`npm run admin:break-glass`), which sets `adminCodesUntil` in app_settings.
 */
export async function adminCodesAllowed(env: Env, now = Date.now()): Promise<boolean> {
  const row = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = 'adminCodesUntil'`).first<{
    value: string;
  }>();
  return Number(row?.value) > now;
}

/** Whether this administrator's session may use the admin. One opened with the learner app's passkey never may (0534) */
export async function adminAccess(env: Env, user: User): Promise<boolean> {
  if (user.role !== 'admin' || user.via === 'passkey') return false;
  return forAdmin(user) || (await adminCodesAllowed(env));
}
