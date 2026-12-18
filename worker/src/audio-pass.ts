/**
 * The recordings pass (decision 0250): a cookie that lets a signed-in phone download recordings for an hour without a
 * session lookup in D1 for each one.
 *
 * Recordings need a session only so that nobody else can make them cost money (decision 0019); they hold nothing
 * private. D1 answers from one place in North America, about 124 ms away from a phone in São Paulo, and a full library
 * is about ten thousand recordings, so a lookup for each one was most of the wait. The Worker checks this pass at the
 * Cloudflare location itself, with the session pepper, and only looks the session up when the pass is missing or has
 * expired; that answer carries a new pass. A session that ends keeps recordings for at most the pass's hour, as an
 * old phone keeps the ones it already downloaded. Signing out on this phone removes it at once.
 */
import type { Env } from './env.ts';
import { hmac, safeEqual } from './crypto.ts';
import { readCookie, setCookie } from './http.ts';

const AUDIO_PASS_COOKIE = 'fluent_audio';
export const AUDIO_PASS_TTL_MS = 60 * 60_000;

/** The pass names only when it ends; the signature is what makes it the Worker's own */
const signature = (env: Env, expiresAt: number) => hmac(env.SESSION_PEPPER, `audio-pass:${expiresAt}`);

/** The Set-Cookie value of a new pass, for a phone whose session the Worker has just checked */
export async function audioPassCookie(env: Env, now: number): Promise<string> {
  const expiresAt = now + AUDIO_PASS_TTL_MS;
  return setCookie(env, AUDIO_PASS_COOKIE, `${expiresAt}.${await signature(env, expiresAt)}`, {
    maxAgeS: AUDIO_PASS_TTL_MS / 1000,
    sameSite: 'Strict'
  });
}

/** Whether the request carries a pass this Worker signed that has not expired */
export async function hasAudioPass(request: Request, env: Env, now: number): Promise<boolean> {
  const match = /^(\d{13})\.([0-9a-f]{64})$/.exec(readCookie(request, env, AUDIO_PASS_COOKIE) ?? '');
  if (!match) return false;
  const expiresAt = Number(match[1]);
  if (expiresAt <= now || expiresAt > now + AUDIO_PASS_TTL_MS) return false;
  return safeEqual(match[2]!, await signature(env, expiresAt));
}

/** The Set-Cookie value that removes the pass, sent with sign-out */
export const removedAudioPass = (env: Env) => setCookie(env, AUDIO_PASS_COOKIE, '', { maxAgeS: 0, sameSite: 'Strict' });
