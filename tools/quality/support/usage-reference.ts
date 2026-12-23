/** Pre-0237 row-by-row reduction, only used by the equivalence tests. */
import { emptyDay, mergeDay, ratingsIn, type Platform, type UsageDay } from '@fluent/shared/usage';
import type { PlanReach, UsageReport } from '@fluent/shared/api';
import type { Env } from '../../../worker/src/env.ts';
import { periodOf } from '../../../worker/src/usage/usage.ts';
import { parse, recentFrom, rowsSince } from './usage-rows.ts';
import { summary } from '../../../worker/src/usage/usage-counts.ts';
import { cohorts, stopped, type LearnerActivity } from './retention-reference.ts';
import { json } from '../../../worker/src/http.ts';

const reviews = (d: UsageDay) => ratingsIn(d.counters);

/** How far one phone's daily plan got on a day (decision 0066), or null when the day has no plan to count */
export function planReach(day: UsageDay): PlanReach | null {
  const { planDone = 0, planTotal } = day.context;
  if (!planTotal) return null;
  if ((day.counters['study.done'] ?? 0) > 0 || planDone >= planTotal) return 'finished';
  const share = planDone / planTotal;
  return share >= 0.75 ? 'most' : share >= 0.5 ? 'half' : share > 0 ? 'some' : 'none';
}

/**
 * Every learner who signed up (administrators and invitations never accepted are left out), with the days their
 * phones reported a session, all time (decision 0066)
 */
async function learnerActivity(env: Env): Promise<LearnerActivity[]> {
  const { results: users } = await env.DB.prepare(
    `SELECT u.id,u.email,u.status,u.created_at,u.last_seen_at,
   (SELECT json_group_array(DISTINCT r.day) FROM every_report r WHERE r.user_id=u.id
   AND json_extract(r.data,'$.counters."session.count"')>0) AS days
   FROM users u WHERE u.role='learner' AND u.status!='invited'`
  ).all<{
    id: string;
    email: string;
    status: string;
    created_at: number;
    last_seen_at: number | null;
    days: string;
  }>();
  return users.map((u) => {
    const studyDays = JSON.parse(u.days) as string[];
    return {
      email: u.email,
      createdAt: u.created_at,
      lastSeenAt: u.last_seen_at,
      blocked: u.status === 'blocked',
      studyDays,
      studyCount: studyDays.length
    };
  });
}

export async function originalReport(env: Env, url: URL): Promise<Response> {
  const { days, from } = periodOf(url);
  const [rows, activity] = await Promise.all([rowsSince(env, from), learnerActivity(env)]);
  const recent = recentFrom();
  const now = Date.now();
  const totals = emptyDay(from);
  const plans: Record<PlanReach, number> = { finished: 0, most: 0, half: 0, some: 0, none: 0 };
  const platforms = new Map<Platform, UsageDay>();
  const daily = new Map<string, { learners: Set<string>; sessions: number; activeMs: number; reviews: number }>();
  const learners = new Map<
    string,
    { installs: Set<string>; days: Set<string>; data: UsageDay; lastUploadAt: number }
  >();
  const latestByInstall = new Map<string, UsageDay>();

  for (const row of rows) {
    const data = parse(row);
    if (!data) continue;
    mergeDay(totals, data);
    const reach = planReach(data);
    if (reach) plans[reach]++;
    const platform = data.context.platform ?? 'other';
    mergeDay(platforms.get(platform) ?? platforms.set(platform, emptyDay(from)).get(platform)!, data);

    const d =
      daily.get(row.day) ??
      daily.set(row.day, { learners: new Set(), sessions: 0, activeMs: 0, reviews: 0 }).get(row.day)!;
    d.learners.add(row.user_id);
    d.sessions += data.counters['session.count'] ?? 0;
    d.activeMs += data.counters['session.activeMs'] ?? 0;
    d.reviews += reviews(data);

    if (row.day < recent) continue;
    latestByInstall.set(row.install_id, data); // rows are ordered by day, so the last one wins
    if (!row.email) continue;
    const l =
      learners.get(row.email) ??
      learners
        .set(row.email, { installs: new Set(), days: new Set(), data: emptyDay(from), lastUploadAt: 0 })
        .get(row.email)!;
    l.installs.add(row.install_id);
    if ((data.counters['session.count'] ?? 0) > 0) l.days.add(row.day);
    mergeDay(l.data, data);
    l.lastUploadAt = Math.max(l.lastUploadAt, row.received_at);
  }

  const tally = (pick: (d: UsageDay) => string | undefined) => {
    const out = new Map<string, number>();
    for (const d of latestByInstall.values()) {
      const key = pick(d) ?? 'unknown';
      out.set(key, (out.get(key) ?? 0) + 1);
    }
    return [...out].map(([value, installs]) => ({ value, installs })).sort((a, b) => b.installs - a.installs);
  };

  const report: UsageReport = {
    days,
    from,
    activeLearners: [...learners.values()].filter((l) => l.days.size > 0).length,
    sharing: learners.size,
    installs: latestByInstall.size,
    totals: summary(totals),
    platforms: Object.fromEntries([...platforms].map(([p, d]) => [p, summary(d)])) as UsageReport['platforms'],
    daily: [...daily].map(([day, d]) => ({ day, ...d, learners: d.learners.size })),
    learners: [...learners]
      .map(([email, l]) => ({
        email,
        installs: l.installs.size,
        activeDays: l.days.size,
        sessions: l.data.counters['session.count'] ?? 0,
        activeMs: l.data.counters['session.activeMs'] ?? 0,
        reviews: reviews(l.data),
        platform: l.data.context.platform ?? null,
        release: l.data.context.release ?? null,
        lastUploadAt: l.lastUploadAt
      }))
      .sort((a, b) => b.reviews - a.reviews),
    learnersNext: null,
    releases: tally((d) => d.context.release),
    gestures: tally((d) => d.context.gestures),
    explanations: tally((d) => d.context.explanations),
    standalone: tally((d) =>
      d.context.standalone === undefined ? undefined : d.context.standalone ? 'installed' : 'browser tab'
    ),
    plans,
    cohorts: cohorts(activity, now),
    stopped: stopped(activity, now)
  };
  return json(report);
}
