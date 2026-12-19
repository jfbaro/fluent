/**
 * Keyed hashes, constant-time comparison and random codes, tokens and IDs, all from Web Crypto.
 */
import { toHex } from '@fluent/shared/bytes';
const encoder = new TextEncoder();

export { sha256Hex } from '@fluent/shared/digest';

const keyCache = new Map<string, Promise<CryptoKey>>();

export async function hmac(secret: string, message: string): Promise<string> {
  if (!secret || secret.length < 32) throw new Error('server secret is missing or too short');
  let key = keyCache.get(secret);
  if (!key) {
    key = crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    keyCache.set(secret, key);
  }
  return toHex(await crypto.subtle.sign('HMAC', await key, encoder.encode(message)));
}

/** Constant-time comparison of two hex strings of equal expected length. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Uniform six-digit code using rejection sampling. */
export function randomCode(): string {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / 1_000_000) * 1_000_000;
  for (;;) {
    crypto.getRandomValues(buf);
    const n = buf[0]!;
    if (n < limit) return String(n % 1_000_000).padStart(6, '0');
  }
}

export function randomToken(bytes = 32): string {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

export function randomId(): string {
  return crypto.randomUUID();
}
