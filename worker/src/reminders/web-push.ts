/**
 * Web Push with VAPID (RFC 8292) and message encryption (RFC 8291, aes128gcm from RFC 8188), using only
 * WebCrypto, so it runs in the Worker with no dependency and no paid service.
 */

import { fromBase64Url, toBase64Url } from '@fluent/shared/bytes';

const encoder = new TextEncoder();

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** A P-256 key pair given as base64url: the uncompressed public point (65 bytes) and the private scalar (32 bytes) */
export interface KeyPairB64 {
  publicKey: string;
  privateKey: string;
}

function jwk(pair: KeyPairB64): JsonWebKey {
  const pub = fromBase64Url(pair.publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('public key must be an uncompressed P-256 point');
  return {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(pub.slice(1, 33)),
    y: toBase64Url(pub.slice(33, 65)),
    d: pair.privateKey,
    ext: true
  };
}

async function hkdf(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  bytes: number
) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** The subscription a browser returns from pushManager.subscribe(), as stored */
export interface PushTarget {
  endpoint: string;
  /** Browser's public key, base64url */
  p256dh: string;
  /** Browser's 16-byte authentication secret, base64url */
  auth: string;
}

/**
 * Encrypts one push message body (RFC 8291, a single aes128gcm record).
 * `fixed` sets the salt and the sender's key pair; only tests use it, to reproduce the RFC's example.
 */
export async function encryptPayload(
  target: Pick<PushTarget, 'p256dh' | 'auth'>,
  plaintext: Uint8Array<ArrayBuffer>,
  fixed?: { salt: Uint8Array<ArrayBuffer>; sender: KeyPairB64 }
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = fromBase64Url(target.p256dh);
  const authSecret = fromBase64Url(target.auth);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));

  let senderPrivate: CryptoKey;
  let asPublic: Uint8Array<ArrayBuffer>;
  if (fixed) {
    senderPrivate = await crypto.subtle.importKey(
      'jwk',
      jwk(fixed.sender),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
    asPublic = fromBase64Url(fixed.sender.publicKey);
  } else {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits'
    ])) as CryptoKeyPair;
    senderPrivate = pair.privateKey;
    asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  }

  const receiver = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      // Standard WebCrypto spelling; the Workers types name it `$public`, which the runtime maps to `public`.
      { name: 'ECDH', public: receiver } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      senderPrivate,
      256
    )
  );

  const keyInfo = concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // One record: the plaintext followed by the last-record delimiter 0x02, no padding.
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(plaintext, new Uint8Array([2])))
  );

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

/** VAPID Authorization header value for one push service origin, valid for 12 hours */
export async function vapidAuthorization(
  endpoint: string,
  vapid: KeyPairB64 & { subject: string },
  nowMs: number
): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = toBase64Url(
    encoder.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(nowMs / 1000) + 12 * 3600,
        sub: vapid.subject
      })
    )
  );
  const key = await crypto.subtle.importKey('jwk', jwk(vapid), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // WebCrypto returns the raw r||s signature that JWS ES256 uses.
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    encoder.encode(`${header}.${claims}`)
  );
  return `vapid t=${header}.${claims}.${toBase64Url(signature)}, k=${vapid.publicKey}`;
}

/**
 * Signs for each push service once: the header names the service, never the phone, so everything sent in one run to the
 * same service can carry the same one.
 */
export function vapidSigner(vapid: KeyPairB64 & { subject: string }, nowMs: number) {
  const signed = new Map<string, Promise<string>>();
  return (endpoint: string): Promise<string> => {
    const { origin } = new URL(endpoint);
    const header = signed.get(origin) ?? vapidAuthorization(endpoint, vapid, nowMs);
    signed.set(origin, header);
    return header;
  };
}

/**
 * Push services Fluent will post to. Anything else is refused when a subscription is saved, so the Worker
 * never sends requests to an address a client chose.
 */
export function isPushService(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return false;
  const host = url.hostname;
  return (
    host === 'fcm.googleapis.com' ||
    host === 'web.push.apple.com' ||
    host.endsWith('.push.apple.com') ||
    host === 'updates.push.services.mozilla.com' ||
    host.endsWith('.notify.windows.com')
  );
}

/** What sendPush returns when Cloudflare allows this run no more outgoing requests: the message never left */
export const NOT_TRIED = -1;

/** Sends one encrypted message. Returns the push service's HTTP status, 0 when the request failed, or NOT_TRIED. */
export async function sendPush(
  target: PushTarget,
  payload: unknown,
  authorize: ReturnType<typeof vapidSigner>,
  ttlSeconds: number
): Promise<number> {
  try {
    const body = await encryptPayload(target, encoder.encode(JSON.stringify(payload)));
    const res = await fetch(target.endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(7000),
      headers: {
        Authorization: await authorize(target.endpoint),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(ttlSeconds),
        Urgency: 'normal'
      },
      body
    });
    await res.body?.cancel();
    return res.status;
  } catch (error) {
    return /too many subrequests/i.test(String(error)) ? NOT_TRIED : 0;
  }
}
