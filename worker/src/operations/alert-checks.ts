/**
 * The scheduled alert checks (decision 0242): compare today's daily totals with yesterday's and raise or clear an
 * owner alert. Reads aggregates only.
 */
import { utcDay, DAY_MS } from '@fluent/shared/time';
import type { AlertKind } from '@fluent/shared/alerts';
import type { Env } from '../env.ts';
import { changeSetting } from './alert-settings.ts';
import { signal } from './alerts.ts';
import { cleanupStatus } from './cleanup.ts';
import { mailLoad } from '../mail/mail.ts';

const TICK_MS = 600_000;
type Sample = { at: number; day: string; counts: Record<string, number> };
type Daily = { day: string; event: string; count: number };

/** Compare the same UTC totals across midnight. Never turn a missed tick into a ten-minute spike. */
function change(current: Sample, yesterday: Record<string, number>, prior: Sample, key: string) {
  const start = prior.counts[key] ?? 0;
  const end = (current.counts[key] ?? 0) + (current.day === prior.day ? 0 : (yesterday[key] ?? 0));
  return Math.max(0, end - start);
}

function rates(history: Sample[], current: Sample, yesterday: Record<string, number>, baseline: number) {
  const readings: Partial<Record<AlertKind, number>> = {};
  const sample = (ticks: number) => history.find((s) => Math.abs(current.at - s.at - ticks * TICK_MS) < TICK_MS / 2);
  const previous = sample(1);
  if (previous) {
    const delta = (key: string) => change(current, yesterday, previous, key);
    const failed = delta('email.failed');
    const accounts = delta('account.created');
    const server = delta('server.error');
    readings.mail = failed >= 5 ? failed : 0;
    readings.expired = delta('email.expired');
    readings.spike = accounts > 10 * Math.max(1, baseline) ? accounts : 0;
    readings.server = server >= 5 ? server : 0;
    readings.check = delta('code.checkUnavailable');
    readings.google = delta('google.limited');
  }
  const hour = sample(6);
  if (hour) {
    const delta = (key: string) => change(current, yesterday, hour, key);
    const sent = delta('code.sentExisting') + delta('code.sentNew');
    const used = delta('verify.signedIn');
    readings.unused = sent >= 50 && used * 10 < sent * 3 ? sent - used : 0;
  }
  return readings;
}

/** Use the existing per-day aggregates. Never fetch a phone, a fault description or a learner record. */
async function phoneErrors(env: Env, now: number) {
  const days = await env.DB.prepare("SELECT day,counts FROM admin_counts WHERE kind='day' AND day>=?")
    .bind(utcDay(now - 7 * DAY_MS))
    .all<{ day: string; counts: string }>();
  const bucket = () => ({ launches: 0, errors: 0 });
  const totals = [bucket(), bucket()] as const;
  for (const row of days.results) {
    const t = totals[row.day === utcDay(now) ? 1 : 0];
    for (const [key, value] of Object.entries(JSON.parse(row.counts) as Record<string, number>)) {
      if (key.endsWith(':launch.count')) t.launches += value;
      if (/:error\.(js|promise|boot|save)$|:audio\.failed$/.test(key)) t.errors += value;
    }
  }
  const [usual, today] = totals;
  if (!usual.launches || !today.launches) return undefined;
  return today.errors * usual.launches > 3 * usual.errors * today.launches ? today.errors : 0;
}

export async function checkAlerts(env: Env, now: number) {
  const day = utcDay(now),
    month = day.slice(0, 7) + '-01',
    previousDay = utcDay(now - DAY_MS);
  const [events, load, cleanup, status, faults] = await Promise.all([
    env.DB.prepare('SELECT day,event,count FROM security_days WHERE day>=?')
      .bind([utcDay(now - 7 * DAY_MS), month].sort()[0])
      .all<Daily>(),
    mailLoad(env, now),
    cleanupStatus(env, now),
    env.DB.prepare('SELECT quota_until FROM mail_state WHERE id=1').first<{ quota_until: number }>(),
    phoneErrors(env, now)
  ]);
  const counts: Record<string, number> = {},
    yesterday: Record<string, number> = {};
  let monthCount = 0,
    usual = 0;
  for (const row of events.results) {
    if (row.day === day) counts[row.event] = row.count;
    if (row.day === previousDay) yesterday[row.event] = row.count;
    if (row.day >= month && ['code.sentExisting', 'code.sentNew'].includes(row.event)) monthCount += row.count;
    if (row.day >= utcDay(now - 7 * DAY_MS) && row.day < day && row.event === 'account.created') usual += row.count;
  }
  const readings = await changeSetting(env, 'alertSamples', [] as Sample[], (history) => {
    const current = { at: now, day, counts };
    const result = rates(history, current, yesterday, usual / (7 * 144));
    if ((history.at(-1)?.at ?? 0) < now) history.push(current);
    if (history.length > 7) history.splice(0, history.length - 7);
    return result;
  });
  if (env.OTP_DELIVERY !== 'email') readings.unused = 0;
  const limit = env.RESEND_MONTHLY_LIMIT ?? 3000;
  const size = events.meta.size_after;
  await signal(
    env,
    {
      ...readings,
      load: load.mode === 'automatic' && load.active ? 1 : 0,
      delay: load.waitSeconds > 300 ? load.waitSeconds : 0,
      quota: (status?.quota_until ?? 0) > now ? 1 : 0,
      budget: env.OTP_DELIVERY === 'email' && limit > 0 && monthCount >= limit * 0.8 ? monthCount : 0,
      cap: counts['code.newAddressCapReached'] ?? 0,
      cleanup: cleanup.overdue ? 1 : 0,
      database: 0,
      ...(size ? { space: size > 8_000_000_000 ? Math.ceil(size / 1_000_000) : 0 } : {}),
      ...(faults === undefined ? {} : { faults })
    },
    now
  );
}
