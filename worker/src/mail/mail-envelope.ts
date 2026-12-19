/**
 * Seals a queued email with AES-GCM before it is written to D1, and opens it for sending (decision 0240), so the
 * queue never holds an address or a code in clear.
 */
import type { Env } from '../env.ts';
import { hmac } from '../crypto.ts';
import type { OutgoingEmail } from './resend.ts';
import { fromBase64, toBase64 } from '@fluent/shared/bytes';

const encoder = new TextEncoder();

async function queueKey(env: Env) {
  const hex = await hmac(env.OTP_PEPPER, 'fluent/mail/aes-gcm/v1');
  const bytes = Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function seal(env: Env, id: string, mail: OutgoingEmail) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(id) },
    await queueKey(env),
    encoder.encode(JSON.stringify(mail))
  );
  return toBase64(new Uint8Array([...iv, ...new Uint8Array(body)]));
}

export async function unseal(env: Env, id: string, envelope: string): Promise<OutgoingEmail> {
  const bytes = fromBase64(envelope);
  const body = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: encoder.encode(id) },
    await queueKey(env),
    bytes.slice(12)
  );
  return JSON.parse(new TextDecoder().decode(body));
}
