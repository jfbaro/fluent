/**
 * Email one-time-code sign-in for an invitation-only audience.
 * Codes are 6 digits, expire in 10 minutes and allow 5 attempts. Only HMACs are stored,
 * except in admin-relay mode where the live code is kept until it expires so an admin can relay it.
 */
import { EMAIL_RE } from '@fluent/shared/api';
import type { Env, User } from './env.ts';
import { hmac, randomCode, randomId, randomToken, safeEqual } from './crypto.ts';
import { HttpError, json, readJson, str } from './http.ts';

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const SESSION_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;
const SESSION_COOKIE = '__Host-fluent_session';

export function normalizeEmail(value: unknown): string | null {
  const email = str(value, 254)?.toLowerCase() ?? null;
  return email && EMAIL_RE.test(email) ? email : null;
}

/** Fixed-window rate limit stored in D1. Returns false when the bucket is exhausted. */
export async function rateLimit(env: Env, bucket: string, max: number, windowMs: number, now = Date.now()): Promise<boolean> {
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT(bucket) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start <= ?2 - ?3 THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start <= ?2 - ?3 THEN ?2 ELSE rate_limits.window_start END
     RETURNING count`
  )
    .bind(bucket, now, windowMs)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= max;
}

export async function requestCode(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!email) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
  const now = Date.now();
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const [ipOk, emailOk] = await Promise.all([
    // Local development signs many test sessions in from one address, so both limits are lifted there.
    rateLimit(env, `otp-ip:${await hmac(env.OTP_PEPPER, ip)}`, env.OTP_DELIVERY === 'dev-log' ? 10_000 : 20, 60 * 60 * 1000, now),
    rateLimit(env, `otp-email:${await hmac(env.OTP_PEPPER, email)}`, env.OTP_DELIVERY === 'dev-log' ? 10_000 : 5, 60 * 60 * 1000, now)
  ]);
  if (!ipOk || !emailOk) throw new HttpError(429, 'RATE_LIMITED', 'Too many codes requested. Try again later.');

  const user = await env.DB.prepare(`SELECT id, email, role, status FROM users WHERE email = ? AND status != 'revoked'`).bind(email).first<User>();
  // The response is identical whether or not the address is invited, so it cannot be used to probe the allowlist.
  if (user) {
    const id = randomId();
    const code = randomCode();
    const mac = await hmac(env.OTP_PEPPER, `${id}:${user.id}:${code}`);
    const relay = env.OTP_DELIVERY === 'admin-relay' ? code : null;
    await env.DB.batch([
      env.DB.prepare(`UPDATE otp_challenges SET consumed_at = ? WHERE user_id = ? AND consumed_at IS NULL`).bind(now, user.id),
      env.DB.prepare(`INSERT INTO otp_challenges (id, user_id, code_mac, relay_code, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(
        id,
        user.id,
        mac,
        relay,
        now + CODE_TTL_MS,
        now
      )
    ]);
    await deliver(env, user.email, code);
  }
  return json({ accepted: true });
}

async function deliver(env: Env, to: string, code: string): Promise<void> {
  if (env.OTP_DELIVERY === 'email') {
    if (!env.EMAIL || !env.SENDER_EMAIL) throw new HttpError(503, 'EMAIL_NOT_CONFIGURED', 'Email delivery is not configured.');
    await env.EMAIL.send({
      from: env.SENDER_EMAIL,
      to,
      subject: `${code} is your Fluent code`,
      text: `Your Fluent sign-in code is ${code}.\n\nIt expires in 10 minutes. If you did not ask for it, you can ignore this email.`
    });
  } else if (env.OTP_DELIVERY === 'dev-log') {
    console.log(`[fluent dev] sign-in code for ${to}: ${code}`);
  }
  // admin-relay: the code is visible to administrators in /admin until it expires.
}

export async function verifyCode(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const code = typeof body.code === 'string' && /^\d{6}$/.test(body.code) ? body.code : null;
  if (!email || !code) throw new HttpError(400, 'INVALID_CODE', 'Enter the 6-digit code.');
  const now = Date.now();
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (!(await rateLimit(env, `verify-ip:${await hmac(env.OTP_PEPPER, ip)}`, env.OTP_DELIVERY === 'dev-log' ? 10_000 : 60, 60 * 60 * 1000, now))) {
    throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.');
  }
  const row = await env.DB.prepare(
    `SELECT c.id, c.code_mac, c.expires_at, u.id AS user_id, u.email, u.role
       FROM otp_challenges c JOIN users u ON u.id = c.user_id
      WHERE u.email = ? AND u.status != 'revoked' AND c.consumed_at IS NULL
      ORDER BY c.created_at DESC LIMIT 1`
  )
    .bind(email)
    .first<{ id: string; code_mac: string; expires_at: number; user_id: string; email: string; role: User['role'] }>();
  // Every guess spends an attempt before it is checked, in one statement, so parallel guesses cannot
  // get past the limit.
  const counted = row && row.expires_at >= now
    ? await env.DB.prepare(`UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ? AND attempts < ? AND consumed_at IS NULL RETURNING attempts`)
        .bind(row.id, MAX_ATTEMPTS)
        .first<{ attempts: number }>()
    : null;
  if (!row || !counted) throw new HttpError(401, 'CODE_EXPIRED', 'This code has expired. Request a new one.');
  const expected = await hmac(env.OTP_PEPPER, `${row.id}:${row.user_id}:${code}`);
  if (!safeEqual(expected, row.code_mac)) throw new HttpError(401, 'INVALID_CODE', 'That code is not right. Check it and try again.');
  // A code signs in once: only the request that consumes it creates a session.
  const consumed = await env.DB.prepare(`UPDATE otp_challenges SET consumed_at = ?, relay_code = NULL WHERE id = ? AND consumed_at IS NULL`).bind(now, row.id).run();
  if (!consumed.meta.changes) throw new HttpError(401, 'CODE_EXPIRED', 'This code has expired. Request a new one.');
  const token = randomToken();
  const tokenMac = await hmac(env.SESSION_PEPPER, token);
  await env.DB.batch([
    env.DB.prepare(`UPDATE users SET status = 'active', last_seen_at = ?, updated_at = ? WHERE id = ?`).bind(now, now, row.user_id),
    env.DB.prepare(`INSERT INTO sessions (token_mac, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)`).bind(
      tokenMac,
      row.user_id,
      now,
      now + SESSION_TTL_MS,
      now
    )
  ]);
  return json(
    { user: { id: row.user_id, email: row.email, role: row.role } },
    200,
    { 'Set-Cookie': `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}` }
  );
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export async function getUser(request: Request, env: Env): Promise<User | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const tokenMac = await hmac(env.SESSION_PEPPER, token);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT s.last_seen_at, u.id, u.email, u.role, u.status
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_mac = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status = 'active'`
  )
    .bind(tokenMac, now)
    .first<User & { last_seen_at: number }>();
  if (!row) return null;
  if (now - row.last_seen_at > TOUCH_INTERVAL_MS) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_mac = ?`).bind(now, now + SESSION_TTL_MS, tokenMac),
      env.DB.prepare(`UPDATE users SET last_seen_at = ? WHERE id = ?`).bind(now, row.id)
    ]);
  }
  return { id: row.id, email: row.email, role: row.role, status: row.status };
}

export async function requireUser(request: Request, env: Env): Promise<User> {
  const user = await getUser(request, env);
  if (!user) throw new HttpError(401, 'SIGNED_OUT', 'Sign in to continue.');
  return user;
}

export async function requireAdmin(request: Request, env: Env): Promise<User> {
  const user = await requireUser(request, env);
  if (user.role !== 'admin') throw new HttpError(403, 'FORBIDDEN', 'Administrator access is required.');
  return user;
}

export async function signOut(request: Request, env: Env, everywhere: boolean): Promise<Response> {
  const token = readCookie(request, SESSION_COOKIE);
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
  return json({ signedOut: true }, 200, { 'Set-Cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
}
