/** Read anonymous groups from 0014. Identifiable lists never enter Analytics Engine. */
import { cursorOf, pageOf } from '../admin/admin-pages.ts';
import type { UsageReport, UsageSummary, UsageCohort, StoppedLearner, PlanReach } from '@fluent/shared/api';
import { DAY_MS, utcDay, utcWeek } from '@fluent/shared/time';
import {
  quantile,
  emptyDay,
  mergeDay,
  HISTOGRAM_NAMES,
  HISTOGRAMS,
  ratingsIn,
  type Platform,
  type UsageDay
} from '@fluent/shared/usage';
import type { Env } from '../env.ts';
import type { CountGroup } from './admin-analytics.ts';
import { storedSummary } from './person-usage.ts';

export function summary(day: UsageDay): UsageSummary {
  const timings = {} as UsageSummary['timings'];
  for (const name of HISTOGRAM_NAMES) {
    const counts = day.timings[name];
    timings[name] = { counts: counts ?? null, p50: quantile(name, counts, 0.5), p90: quantile(name, counts, 0.9) };
  }
  return { counters: day.counters, timings };
}

type Counts = Record<string, number> & Partial<Record<PlanReach, number>>;
type Daily = {
  learners: number;
  platforms: Partial<Record<Platform, UsageDay>>;
  plans: Partial<Record<PlanReach, number>>;
};
const BANDS = ['finished', 'most', 'half', 'some', 'none'] as const;

/** One day's group as the reports it came from, added up by the kind of phone */
function dailyCounts(day: string, counts: Counts): Daily {
  const platforms: Daily['platforms'] = {};
  for (const p of ['android', 'ios', 'other'] as const) {
    if (!counts[p]) continue;
    const data = emptyDay(day);
    for (const [key, n] of Object.entries(counts)) {
      if (key.startsWith(p + ':') && key.includes('.')) data.counters[key.slice(p.length + 1)] = n;
    }
    for (const name of HISTOGRAM_NAMES) {
      const key = p + ':' + name;
      if (counts[key])
        data.timings[name] = Array.from({ length: HISTOGRAMS[name].length + 1 }, (_, i) => counts[key + ':' + i] ?? 0);
    }
    platforms[p] = data;
  }
  return { learners: counts.learners ?? 0, platforms, plans: counts };
}

function addSignup(weeks: Map<string, UsageCohort>, day: string, counts: Counts, now: number) {
  if (!counts.signedUp) return;
  const created = Date.parse(day);
  const week = utcWeek(created);
  const group = weeks.get(week) ?? {
    week,
    signedUp: 0,
    reporting: 0,
    returned: [1, 7, 30].map((afterDays) => ({ afterDays, learners: 0, of: 0 }))
  };
  group.signedUp += counts.signedUp;
  group.reporting += counts.reporting ?? 0;
  for (const item of group.returned) {
    if (created + item.afterDays * DAY_MS > now) continue;
    item.of += counts.reporting ?? 0;
    item.learners += counts[item.afterDays] ?? 0;
  }
  weeks.set(week, group);
}

export function usageCounts(rows: CountGroup[], recent: string, from: string, now: number) {
  const totals = emptyDay(from);
  const platforms = new Map<Platform, UsageDay>();
  const plans = { finished: 0, most: 0, half: 0, some: 0, none: 0 };
  const daily: UsageReport['daily'] = [];
  const weeks = new Map<string, UsageCohort>();
  const phones = new Map<string, number>();
  let activeLearners = 0,
    sharing = 0;
  for (const row of rows) {
    const { day, kind } = row;
    const counts: Counts = JSON.parse(row.counts);
    if (kind === 'day') {
      const group = dailyCounts(day, counts);
      if (!group.learners) continue;
      const sum = emptyDay(day);
      for (const [p, data] of Object.entries(group.platforms) as [Platform, UsageDay][]) {
        mergeDay(sum, data);
        const platform = platforms.get(p) ?? emptyDay(from);
        platforms.set(p, mergeDay(platform, data));
      }
      mergeDay(totals, sum);
      for (const band of BANDS) plans[band] += group.plans[band] ?? 0;
      daily.push({
        day,
        learners: group.learners,
        sessions: sum.counters['session.count'] ?? 0,
        activeMs: sum.counters['session.activeMs'] ?? 0,
        reviews: ratingsIn(sum.counters)
      });
    } else if (kind === 'signup') addSignup(weeks, day, counts, now);
    else if (day >= recent) {
      if (kind === 'active') activeLearners += counts.n ?? 0;
      if (kind === 'sharing') sharing += counts.n ?? 0;
      if (kind === 'phone')
        for (const [name, n] of Object.entries(counts)) phones.set(name, (phones.get(name) ?? 0) + n);
    }
  }
  const tally = (field: string) =>
    [...phones]
      .filter(([key]) => key.startsWith(field + ':'))
      .map(([key, installs]) => ({ value: key.slice(field.length + 1), installs }))
      .sort((a, b) => b.installs - a.installs);
  const releases = tally('releases');
  return {
    activeLearners,
    sharing,
    installs: releases.reduce((n, r) => n + r.installs, 0),
    totals: summary(totals),
    platforms: Object.fromEntries([...platforms].map(([p, data]) => [p, summary(data)])),
    daily: daily.sort((a, b) => a.day.localeCompare(b.day)),
    plans,
    cohorts: [...weeks.values()].sort((a, b) => b.week.localeCompare(a.week)).slice(0, 26),
    releases,
    gestures: tally('gestures'),
    standalone: tally('standalone'),
    explanations: tally('explanations')
  };
}

export async function stoppedLearners(db: D1Database, now: number) {
  const list = await db
    .prepare(
      `SELECT u.email,u.created_at AS signedUpAt,m.last_active AS lastActive,m.days AS studyDays
    FROM usage_members m JOIN users u ON u.id=m.user_id
    WHERE m.visible=1 AND m.last_active<=? ORDER BY m.last_active DESC,m.days DESC LIMIT 50`
    )
    .bind(utcDay(now - 7 * DAY_MS))
    .all<StoppedLearner>();
  return list.results;
}

export const LEARNER_PAGE = 100;

/**
 * Learners who shared statistics since `from`, 100 at a time, the most recent report first (decision 0401). The page
 * is chosen from the per-learner table of 0014 through its index; then only its learners' stores are asked.
 */
export async function learnerPage(env: Env, from: string, before: string | null) {
  const { results } = await env.DB.prepare(
    `SELECT m.uploaded,m.user_id AS id,u.email FROM usage_members m INDEXED BY usage_members_by_upload
    JOIN users u ON u.id=m.user_id WHERE m.uploaded<>'' AND m.uploaded>=? AND (m.uploaded,m.user_id)<(?,?)
    ORDER BY m.uploaded DESC,m.user_id DESC LIMIT ?`
  )
    .bind(from, ...cursorOf(before, ['9999-12-31', '']), LEARNER_PAGE + 1)
    .all<{ uploaded: string; id: string; email: string }>();
  const { items, next } = pageOf(results, LEARNER_PAGE, (r) => [r.uploaded, r.id]);
  const learners: UsageReport['learners'] = await Promise.all(
    items.map(async ({ id, email }) => ({ email, ...(await storedSummary(env, id, from)) }))
  );
  return { learners, next };
}
