/**
 * Study reminders by Web Push (decision 0024). The phone picks the first reminder time; the server repeats it
 * every day, week or month in UTC (decision 0015) and keeps only the push address, never learning history.
 */
import { DAY_MS } from './time.ts';

export type ReminderFrequency = 'daily' | 'weekly' | 'monthly';
export const REMINDER_FREQUENCIES: readonly ReminderFrequency[] = ['daily', 'weekly', 'monthly'];

/** GET /api/v1/push-key */
export interface PushKeyResponse {
  /** VAPID public key, base64url, for pushManager.subscribe() */
  publicKey: string;
}

/** PUT /api/v1/push-subscriptions: one phone's push address and how often to remind it */
export interface ReminderSubscription {
  endpoint: string;
  /** From PushSubscription.toJSON().keys, base64url */
  p256dh: string;
  auth: string;
  frequency: ReminderFrequency;
  /** Epoch ms of the next reminder, chosen on the phone */
  nextAt: number;
}

/** DELETE /api/v1/push-subscriptions */
export interface ReminderUnsubscribe {
  endpoint: string;
}

/** What a reminder push carries; the service worker writes the words in the learner's language */
export interface ReminderPayload {
  kind: 'reminder';
}

/** One period after `at`, in UTC. A monthly reminder on the 31st falls on the last day of shorter months. */
export function addPeriod(at: number, frequency: ReminderFrequency): number {
  if (frequency === 'daily') return at + DAY_MS;
  if (frequency === 'weekly') return at + 7 * DAY_MS;
  const d = new Date(at);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}

/** The first reminder time after `now`, keeping the time of day of `at` */
export function nextReminderAt(at: number, frequency: ReminderFrequency, now: number): number {
  let next = at;
  for (let i = 0; next <= now && i < 1000; i++) next = addPeriod(next, frequency);
  if (next <= now) next = addPeriod(now, frequency);
  return next;
}
