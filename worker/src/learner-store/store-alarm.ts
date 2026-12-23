/**
 * The learner store's one alarm, shared by its sessions (decision 0235) and its usage reports (decision 0570): it is
 * always set for the earliest moment either needs.
 */
import { DAY_MS } from '@fluent/shared/time';
import { nextUsageWake } from '../usage/usage-store.ts';

/** How long an ended session's row is kept, for the record of when it ended */
export const SESSION_GRACE_MS = 30 * DAY_MS;

/** An alarm already set for that moment is left as it is, so asking again costs no write. */
export async function wakeInTime(storage: DurableObjectStorage, now: number): Promise<void> {
  const { end } = storage.sql
    .exec<{ end: number | null }>('SELECT min(coalesce(revoked_at,expires_at)) AS end FROM sessions')
    .one();
  const times = [end === null ? null : end + SESSION_GRACE_MS, nextUsageWake(storage.sql, now)].filter(
    (at) => at !== null
  );
  if (!times.length) return;
  const next = Math.min(...times);
  if ((await storage.getAlarm()) !== next) await storage.setAlarm(next);
}
