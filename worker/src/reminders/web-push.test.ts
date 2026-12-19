import { describe, expect, it } from 'vitest';
import { fromBase64Url, toBase64Url } from '@fluent/shared/bytes';
import { encryptPayload, isPushService, vapidAuthorization } from './web-push.ts';

// RFC 8291 section 5 and appendix A.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  sender: {
    publicKey: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
    privateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'
  },
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
};

describe('web push', () => {
  it('encrypts the example message of RFC 8291 byte for byte', async () => {
    const body = await encryptPayload({ p256dh: RFC.p256dh, auth: RFC.auth }, new TextEncoder().encode(RFC.plaintext), {
      salt: fromBase64Url(RFC.salt),
      sender: RFC.sender
    });
    expect(toBase64Url(body)).toBe(RFC.body);
  });

  it('uses a fresh salt and sender key for every message', async () => {
    const a = await encryptPayload({ p256dh: RFC.p256dh, auth: RFC.auth }, new TextEncoder().encode('x'));
    const b = await encryptPayload({ p256dh: RFC.p256dh, auth: RFC.auth }, new TextEncoder().encode('x'));
    expect(toBase64Url(a.slice(0, 16))).not.toBe(toBase64Url(b.slice(0, 16)));
    expect(a.length).toBe(16 + 4 + 1 + 65 + 1 + 1 + 16);
  });

  it('signs a VAPID token that the public key verifies, for the push service origin', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify'
    ])) as CryptoKeyPair;
    const publicKey = toBase64Url((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
    const privateKey = ((await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey).d!;
    const now = Date.UTC(2026, 11, 12, 12);
    const header = await vapidAuthorization(
      'https://web.push.apple.com/QGuQyavXutnMH8',
      { publicKey, privateKey, subject: 'mailto:owner@example.com' },
      now
    );
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(k).toBe(publicKey);
    const [h, c, s] = token!.split('.');
    const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(c!)));
    expect(claims).toEqual({
      aud: 'https://web.push.apple.com',
      exp: now / 1000 + 43_200,
      sub: 'mailto:owner@example.com'
    });
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      fromBase64Url(s!),
      new TextEncoder().encode(`${h}.${c}`)
    );
    expect(ok).toBe(true);
  });

  it('accepts only the push services of Apple, Google, Mozilla and Microsoft', () => {
    expect(isPushService('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isPushService('https://web.push.apple.com/QGuQ')).toBe(true);
    expect(isPushService('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(isPushService('https://wns2-par02p.notify.windows.com/w/?token=x')).toBe(true);
    expect(isPushService('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isPushService('https://fcm.googleapis.com:8443/x')).toBe(false);
    expect(isPushService('https://evil.example/fcm.googleapis.com')).toBe(false);
    expect(isPushService('https://push.apple.com.evil.example/x')).toBe(false);
    expect(isPushService('not a url')).toBe(false);
  });
});
