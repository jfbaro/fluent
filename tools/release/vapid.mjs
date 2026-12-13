/** VAPID keys for study reminders by Web Push (decision 0024), as the Worker reads them: base64url. */
import { generateKeyPairSync } from 'node:crypto';

export function newVapidKeys() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { publicKey: point.toString('base64url'), privateKey: jwk.d };
}

/** When the Worker sends the study reminders that are due */
export const REMINDER_CRON = '*/10 * * * *';
