/**
 * Checks a phone's Web Push subscription and reads the site's VAPID keys.
 */
import type { Env } from '../env.ts';
import { HttpError } from '../http.ts';
import { isPushService, type KeyPairB64, type PushTarget } from './web-push.ts';
const B64URL = /^[A-Za-z0-9_-]+$/;

type Vapid = KeyPairB64 & { subject: string };

export function vapidKeys(env: Env): Vapid | null {
  const subject = env.VAPID_SUBJECT || (env.OWNER_EMAIL ? `mailto:${env.OWNER_EMAIL}` : '');
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !subject) return null;
  return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject };
}

export function pushTarget({ endpoint, p256dh, auth }: Partial<PushTarget>): PushTarget {
  if (typeof endpoint !== 'string' || endpoint.length > 1024 || !isPushService(endpoint))
    throw new HttpError(400, 'INVALID_ENDPOINT', 'This browser’s push service is not supported.');
  if (typeof p256dh !== 'string' || p256dh.length < 80 || p256dh.length > 100 || !B64URL.test(p256dh))
    throw new HttpError(400, 'INVALID_KEY');
  if (typeof auth !== 'string' || auth.length < 16 || auth.length > 32 || !B64URL.test(auth))
    throw new HttpError(400, 'INVALID_KEY');
  return { endpoint, p256dh, auth };
}
