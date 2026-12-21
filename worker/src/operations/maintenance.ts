/**
 * The ten-minute scheduled run: reminders first, then store maintenance, cleanup, Admin counts, the alert checks and
 * the old address's watch (decision 0500), each isolated so one failure never stops the next.
 */
import { checkAlerts } from './alert-checks.ts';
import { prepareAnalytics } from '../usage/admin-analytics.ts';
import type { Env } from '../env.ts';
import { cleanup } from './cleanup.ts';
import { maintainStores } from '../learner-store/store-client.ts';
import { sendDueReminders } from '../reminders/reminders.ts';
import { watchOldAddress } from '../release/old-address.ts';
import { HOUR_MS } from '@fluent/shared/time';

/** Reminders always get the first turn. A failed task cannot cancel the next one. */
export async function maintenance(env: Env, now: number) {
  try {
    await sendDueReminders(env);
  } finally {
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
    await watchOldAddress(env, now).catch(() => console.error('Old address watch unavailable'));
  }
}
