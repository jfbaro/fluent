/**
 * Study reminders by Web Push (decision 0024).
 *
 *   GET    /api/v1/push-key             the VAPID public key, or 404 while push is not set up
 *   PUT    /api/v1/push-subscriptions   save this phone's push address, frequency and next reminder time
 *   DELETE /api/v1/push-subscriptions   forget this phone's push address
 *
 * A cron trigger calls sendDueReminders() every 10 minutes. The free Workers plan allows 50 outgoing requests
 * per run, so each run sends at most REMINDER_BATCH; reminders that do not fit wait for the next run.
 */
import {
  nextReminderAt,
  REMINDER_FREQUENCIES,
  type PushKeyResponse,
  type ReminderFrequency,
  type ReminderPayload,
  type ReminderSubscription,
  type ReminderUnsubscribe
} from '@fluent/shared/reminders';
import { DAY_MS } from '@fluent/shared/time';
import { requireUser } from './auth.ts';
import type { Env } from './env.ts';
import { HttpError, json, readJson } from './http.ts';
import { isPushService, sendPush, type KeyPairB64, type PushTarget } from './web-push.ts';

export const REMINDER_BATCH = 40;
/** Phones per account; the oldest address is dropped past this */
const MAX_PER_USER = 10;
/** Failed sends in a row before an address is dropped */
const MAX_FAILURES = 5;
const RETRY_MS = 60 * 60 * 1000;
/** A reminder the phone could not receive within this long is not worth delivering late */
const TTL_SECONDS = 12 * 3600;
const B64URL = /^[A-Za-z0-9_-]+$/;

type Vapid = KeyPairB64 & { subject: string };

export function vapidKeys(env: Env): Vapid | null {
  const subject = env.VAPID_SUBJECT || (env.OWNER_EMAIL ? `mailto:${env.OWNER_EMAIL}` : '');
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !subject) return null;
  return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject };
}

function validSubscription(body: Partial<ReminderSubscription>, now: number): ReminderSubscription {
  const { endpoint, p256dh, auth, frequency, nextAt } = body;
  if (typeof endpoint !== 'string' || endpoint.length > 1024 || !isPushService(endpoint))
    throw new HttpError(400, 'INVALID_ENDPOINT', 'This browser’s push service is not supported.');
  if (typeof p256dh !== 'string' || p256dh.length < 80 || p256dh.length > 100 || !B64URL.test(p256dh))
    throw new HttpError(400, 'INVALID_KEY');
  if (typeof auth !== 'string' || auth.length < 16 || auth.length > 32 || !B64URL.test(auth))
    throw new HttpError(400, 'INVALID_KEY');
  if (!REMINDER_FREQUENCIES.includes(frequency as ReminderFrequency)) throw new HttpError(400, 'INVALID_FREQUENCY');
  if (typeof nextAt !== 'number' || !Number.isFinite(nextAt) || nextAt < now - DAY_MS || nextAt > now + 40 * DAY_MS)
    throw new HttpError(400, 'INVALID_TIME');
  return { endpoint, p256dh, auth, frequency: frequency as ReminderFrequency, nextAt: Math.round(nextAt) };
}

export async function handleReminders(request: Request, env: Env, path: string): Promise<Response> {
  const method = request.method;
  if (path === '/api/v1/push-key' && method === 'GET') {
    const vapid = vapidKeys(env);
    if (!vapid) throw new HttpError(404, 'PUSH_OFF', 'Reminders are not available yet.');
    return json({ publicKey: vapid.publicKey } satisfies PushKeyResponse);
  }
  if (path !== '/api/v1/push-subscriptions') throw new HttpError(404, 'NOT_FOUND');

  const user = await requireUser(request, env);
  const now = Date.now();
  if (method === 'PUT') {
    if (!vapidKeys(env)) throw new HttpError(404, 'PUSH_OFF', 'Reminders are not available yet.');
    const s = validSubscription(await readJson<Partial<ReminderSubscription>>(request, 4096), now);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, frequency, next_at, failures, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
         ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
           frequency = excluded.frequency, next_at = excluded.next_at, failures = 0, updated_at = excluded.updated_at`
      ).bind(s.endpoint, user.id, s.p256dh, s.auth, s.frequency, nextReminderAt(s.nextAt, s.frequency, now), now, now),
      env.DB.prepare(
        `DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint NOT IN
           (SELECT endpoint FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?)`
      ).bind(user.id, user.id, MAX_PER_USER)
    ]);
    return json({ ok: true });
  }
  if (method === 'DELETE') {
    const { endpoint } = await readJson<Partial<ReminderUnsubscribe>>(request, 4096);
    if (typeof endpoint !== 'string') throw new HttpError(400, 'INVALID_ENDPOINT');
    await env.DB.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?`)
      .bind(endpoint, user.id)
      .run();
    return json({ ok: true });
  }
  throw new HttpError(405, 'METHOD_NOT_ALLOWED');
}

interface DueRow extends PushTarget {
  frequency: ReminderFrequency;
  next_at: number;
  failures: number;
}

/** What to do with an address after the push service answered with `status` */
export function afterSend(
  row: Pick<DueRow, 'frequency' | 'next_at' | 'failures'>,
  status: number,
  now: number
): { remove: true } | { remove: false; nextAt: number; failures: number; sent: boolean } {
  if (status >= 200 && status < 300)
    return { remove: false, nextAt: nextReminderAt(row.next_at, row.frequency, now), failures: 0, sent: true };
  // Gone, or refused for good: the browser dropped the subscription or the keys no longer match.
  if (status === 404 || status === 410 || status === 400 || status === 403 || status === 413) return { remove: true };
  if (row.failures + 1 >= MAX_FAILURES) return { remove: true };
  return { remove: false, nextAt: now + RETRY_MS, failures: row.failures + 1, sent: false };
}

/** Sends the reminders that are due. Called by the cron trigger. */
export async function sendDueReminders(
  env: Env,
  now = Date.now()
): Promise<{ sent: number; removed: number; failed: number }> {
  const vapid = vapidKeys(env);
  const tally = { sent: 0, removed: 0, failed: 0 };
  if (!vapid) return tally;
  const { results } = await env.DB.prepare(
    `SELECT endpoint, p256dh, auth, frequency, next_at, failures FROM push_subscriptions
      WHERE next_at <= ? ORDER BY next_at LIMIT ?`
  )
    .bind(now, REMINDER_BATCH)
    .all<DueRow>();
  if (!results.length) return tally;

  const payload: ReminderPayload = { kind: 'reminder' };
  const statuses = await Promise.all(results.map((row) => sendPush(row, payload, vapid, now, TTL_SECONDS)));
  const updates = results.map((row, i) => {
    const next = afterSend(row, statuses[i]!, now);
    if (next.remove) {
      tally.removed++;
      return env.DB.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ?`).bind(row.endpoint);
    }
    if (next.sent) tally.sent++;
    else tally.failed++;
    return env.DB.prepare(
      `UPDATE push_subscriptions SET next_at = ?, failures = ?, last_sent_at = CASE WHEN ? THEN ? ELSE last_sent_at END
        WHERE endpoint = ?`
    ).bind(next.nextAt, next.failures, next.sent ? 1 : 0, now, row.endpoint);
  });
  await env.DB.batch(updates);
  console.log('reminders', JSON.stringify(tally));
  return tally;
}
