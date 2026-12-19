/**
 * The short recording pass (decision 0239): a signed cookie that lets a signed-in phone fetch recordings from the
 * private edge cache without a store lookup for each clip.
 */
import type { Env } from '../env.ts';
import { hmac, safeEqual } from '../crypto.ts';
import { readCookie, setCookie } from '../http.ts';

const PASS = 'fluent_clips';
const LIFE_S = 300;
const tag = (env: Env, session: string, expires: number) =>
  hmac(env.SESSION_PEPPER, 'clips:' + expires + ':' + session);

export async function hasClipPass(request: Request, env: Env, session: string | null, now = Date.now()) {
  if (!session) return false;
  const match = /^(\d{13})\.([0-9a-f]{64})$/.exec(readCookie(request, env, PASS) ?? '');
  if (!match) return false;
  const expires = Number(match[1]);
  return expires > now && expires <= now + LIFE_S * 1000 && safeEqual(match[2]!, await tag(env, session, expires));
}

/** Issue only after the account store has checked the session. Never extend a pass on a cache hit. */
export async function clipCookie(env: Env, session: string, now: number) {
  const expires = now + LIFE_S * 1000;
  const value = session ? expires + '.' + (await tag(env, session, expires)) : '';
  return setCookie(env, PASS, value, { sameSite: 'Strict', maxAgeS: session ? LIFE_S : 0 });
}
