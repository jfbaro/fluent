/**
 * The scheduled runs. Every minute: sign-in mail still waiting, then study reminders that are due. Every ten minutes:
 * store maintenance, cleanup, Admin counts and the alert checks, each isolated so one failure never stops the next.
 */
import { checkAlerts } from './alert-checks.ts';
import { prepareAnalytics } from '../usage/admin-analytics.ts';
import type { Env } from '../env.ts';
import { cleanup } from './cleanup.ts';
import { maintainStores } from '../learner-store/store-client.ts';
import { drainMail } from '../mail/mail.ts';
import { sendDueReminders } from '../reminders/reminders.ts';
import { HOUR_MS } from '@fluent/shared/time';

/** Codes go first: someone is looking at the sign-in screen. Neither waits for maintenance (decision 0572). */
export async function everyMinute(env: Env) {
  try {
    await drainMail(env);
  } finally {
    await sendDueReminders(env);
  }
}

/** A failed task cannot cancel the next one. */
export async function maintenance(env: Env, now: number) {
  try {
    await maintainStores(env, now);
  } catch {
    console.error('Store maintenance failed');
  }
  try {
    await env.DB.prepare(
      'UPDATE invitation_uses SET network_mac=NULL WHERE rowid IN (SELECT rowid FROM invitation_uses WHERE network_mac IS NOT NULL AND used_at<? LIMIT 500)'
    )
      .bind(now - HOUR_MS)
      .run();
    await cleanup(env, now);
  } catch {
    console.error('Cleanup unavailable');
  }
  try {
    await prepareAnalytics(env, now);
  } catch {
    console.error('Admin counts unavailable');
  }
  await checkAlerts(env, now).catch(() => console.error('Alert check unavailable'));
}
