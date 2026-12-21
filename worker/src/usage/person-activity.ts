/**
 * One person's last 7 days for Admin › People (decision 0482): each phone's day as counts (sessions, active minutes,
 * the screens opened most, faults) and their fault reports (0481). Reads only that person's rows, by index, so it
 * costs the same with a million learners. Never a card, a rating or a note: usage days hold none (0011).
 */
import type { FaultExample, PersonActivity, PersonDay } from '@fluent/shared/api';
import { FAULT_REPORT_DAYS } from '@fluent/shared/fault-reports';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { sanitizeDay } from '@fluent/shared/usage';
import type { Env } from '../env.ts';
import { HttpError, json } from '../http.ts';

/** Screens a day names, the most opened first */
const SCREENS = 5;
/** Reports shown, newest first: 20 faults a day at most on one phone */
const REPORTS = 60;

/** A stored day as the counts People shows */
export function personDay(day: string, data: string): PersonDay {
  const usage = sanitizeDay(JSON.parse(data));
  const counters = usage?.counters ?? {};
  const screens = Object.entries(counters)
    .filter(([name]) => name.startsWith('screen.'))
    .map(([name, n]): [string, number] => [name.slice('screen.'.length), n])
    .sort((a, b) => b[1] - a[1])
    .slice(0, SCREENS);
  const { release, browser, os } = usage?.context ?? {};
  return {
    day,
    sessions: counters['session.count'] ?? 0,
    activeMinutes: Math.round((counters['session.activeMs'] ?? 0) / 60_000),
    screens,
    faults: (usage?.faults ?? []).reduce((n, f) => n + f.count, 0),
    ...(release ? { release } : {}),
    ...(browser && os ? { device: `${os} · ${browser}` } : {})
  };
}

export async function personActivity(env: Env, id: string): Promise<Response> {
  const from = utcDay(Date.now() - (FAULT_REPORT_DAYS - 1) * DAY_MS);
  const person = await env.DB.prepare('SELECT id FROM users WHERE id=?').bind(id).first();
  if (!person) throw new HttpError(404, 'NOT_FOUND');
  const [days, reports] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare('SELECT day,data FROM usage_days WHERE user_id=? AND day>=? ORDER BY day DESC').bind(id, from),
    env.DB.prepare(
      `SELECT r.happened_at AS at,u.email,r.kind,r.name,r.place,r.generation,r.reported,r.report
       FROM fault_reports r JOIN users u ON u.id=r.user_id
       WHERE r.user_id=? AND r.day>=? ORDER BY r.happened_at DESC LIMIT ?`
    ).bind(id, from, REPORTS)
  ]);
  type Row = Omit<PersonActivity['reports'][number], 'where' | 'reported' | 'message' | 'frames' | 'trail' | 'context'>;
  const rows = reports!.results as (Row & { place: string; reported: number; report: string })[];
  const activity: PersonActivity = {
    days: (days!.results as { day: string; data: string }[]).map((r) => personDay(r.day, r.data)),
    reports: rows.map(({ place, reported, report, ...row }) => ({
      ...row,
      where: place,
      reported: reported === 1,
      ...(JSON.parse(report) as Pick<FaultExample, 'message' | 'frames' | 'trail' | 'context'>)
    }))
  };
  return json(activity);
}
