/**
 * Study reminders by Web Push (decision 0024).
 *
 *   GET    /api/v1/push-key             the VAPID public key, or 404 while push is not set up
 *   PUT    /api/v1/push-subscriptions   save this phone's push address, frequency and next reminder time
 *   DELETE /api/v1/push-subscriptions   forget this phone's push address
 *
 * The minute's scheduled run calls sendDueReminders(), which goes on until none is due (decision 0572). Where the plan
 * allows no more outgoing requests in a run, 50 on the free one, the rest wait for the next minute.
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
import { DAY_MS, HOUR_MS } from '@fluent/shared/time';
import { requireUser } from '../sign-in/auth.ts';
import type { Env } from '../env.ts';
import { HttpError, json, readJson } from '../http.ts';
import { pushTarget, vapidKeys } from './push-target.ts';
import { NOT_TRIED, sendPush, vapidSigner, type PushTarget } from './web-push.ts';

/** Reminders sent at once, under the free plan's limit with room for the minute's sign-in mail */
const BATCH = 40;
/** How long one run goes on taking batches. The next minute's run can start beside it, and never takes the same ones. */
const RUN_MS = 50_000;
/** Phones per account; the oldest address is dropped past this */
const MAX_PER_USER = 10;
/** Failed sends in a row before an address is dropped */
const MAX_FAILURES = 5;
const RETRY_MS = HOUR_MS;
/** A reminder the phone could not receive within this long is not worth delivering late */
const TTL_SECONDS = 12 * 3600;

function validSubscription(body: Partial<ReminderSubscription>, now: number): ReminderSubscription {
  const { frequency, nextAt } = body;
  const { endpoint, p256dh, auth } = pushTarget(body);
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

type Outcome = { remove: true } | { remove: false; nextAt: number; failures: number; sent: boolean };

/** What to do with an address after the push service answered with `status` */
export function afterSend(
  row: Pick<DueRow, 'frequency' | 'next_at' | 'failures'>,
  status: number,
  now: number
): Outcome {
  if (status >= 200 && status < 300)
    return { remove: false, nextAt: nextReminderAt(row.next_at, row.frequency, now), failures: 0, sent: true };
  // Never left: due still, and no fault of the address
  if (status === NOT_TRIED) return { remove: false, nextAt: row.next_at, failures: row.failures, sent: false };
  // Gone, or refused for good: the browser dropped the subscription or the keys no longer match.
  if (status === 404 || status === 410 || status === 400 || status === 403 || status === 413) return { remove: true };
  if (row.failures + 1 >= MAX_FAILURES) return { remove: true };
  return { remove: false, nextAt: now + RETRY_MS, failures: row.failures + 1, sent: false };
}

/**
 * Takes the next reminders that are due and puts them a day ahead in the same transaction, before any is sent. So two
 * runs never send the same one, and a run that Cloudflare stops halfway skips a day instead of reminding people twice.
 */
async function take(env: Env, now: number): Promise<{ due: DueRow[]; held: number }> {
  const held = now + DAY_MS;
  const next = `SELECT endpoint FROM push_subscriptions WHERE next_at<=?1 ORDER BY next_at,endpoint LIMIT ${BATCH}`;
  const [due] = await env.DB.batch<DueRow>([
    env.DB.prepare(
      `SELECT endpoint,p256dh,auth,frequency,next_at,failures FROM push_subscriptions WHERE endpoint IN (${next})`
    ).bind(now),
    env.DB.prepare(`UPDATE push_subscriptions SET next_at=?2 WHERE endpoint IN (${next})`).bind(now, held)
  ]);
  return { due: due!.results, held };
}

/** Writes what became of a batch. A phone that chose another time, or none, since it was taken keeps its choice. */
async function record(env: Env, rows: [endpoint: string, Outcome][], now: number, held: number): Promise<void> {
  const gone = rows.flatMap(([endpoint, outcome]) => (outcome.remove ? [endpoint] : []));
  const kept = rows.flatMap(([endpoint, o]) =>
    o.remove ? [] : [[endpoint, o.nextAt, o.failures, o.sent ? now : null]]
  );
  await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM push_subscriptions WHERE next_at=? AND endpoint IN (SELECT value FROM json_each(?))'
    ).bind(held, JSON.stringify(gone)),
    env.DB.prepare(
      `UPDATE push_subscriptions SET next_at=r.next_at,failures=r.failures,last_sent_at=coalesce(r.sent_at,last_sent_at)
 FROM (SELECT json_extract(value,'$[0]') AS endpoint,json_extract(value,'$[1]') AS next_at,
   json_extract(value,'$[2]') AS failures,json_extract(value,'$[3]') AS sent_at FROM json_each(?2)) r
 WHERE push_subscriptions.endpoint=r.endpoint AND push_subscriptions.next_at=?1`
    ).bind(held, JSON.stringify(kept))
  ]);
}

/** Sends the reminders that are due. Called by the minute's cron trigger. */
export async function sendDueReminders(env: Env): Promise<{ sent: number; removed: number; failed: number }> {
  const started = Date.now();
  const tally = { sent: 0, removed: 0, failed: 0 };
  const vapid = vapidKeys(env);
  if (!vapid) return tally;
  const authorize = vapidSigner(vapid, started);
  const payload: ReminderPayload = { kind: 'reminder' };
  for (let more = true; more && Date.now() - started < RUN_MS;) {
    const now = Date.now();
    const { due, held } = await take(env, now);
    if (!due.length) break;
    const statuses = await Promise.all(due.map((row) => sendPush(row, payload, authorize, TTL_SECONDS)));
    const outcomes = due.map((row, i): [string, Outcome] => [row.endpoint, afterSend(row, statuses[i]!, now)]);
    await record(env, outcomes, now, held);
    for (const [i, [, outcome]] of outcomes.entries()) {
      if (outcome.remove) tally.removed++;
      else if (outcome.sent) tally.sent++;
      else if (statuses[i] !== NOT_TRIED) tally.failed++;
    }
    more = due.length === BATCH && !statuses.includes(NOT_TRIED);
  }
  if (tally.sent + tally.removed + tally.failed) console.log('reminders', JSON.stringify(tally));
  return tally;
}
