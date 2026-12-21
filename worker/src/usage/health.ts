/**
 * How releases run on learners' phones (decisions 0116 and 0400):
 *
 *   GET /api/v1/admin/health?days=30   for the admin's Health page
 *
 * Built from the daily summaries phones already send with usage statistics (decision 0011): faults with their names
 * and places in Fluent's own code, the counters that counted errors before faults existed, launch times, frames, and
 * each phone's storage. Migration 0016 keeps one small group of totals a day as reports arrive, so opening Health
 * reads at most one group a day, whatever the number of phones. Report attempts come separately from issue_attempts
 * (0150).
 */
import { alertReport } from '../operations/alerts.ts';
import { HISTOGRAMS, quantile, type FaultKind } from '@fluent/shared/usage';
import {
  HEALTH_PROBLEMS,
  type HealthFault,
  type HealthProblem,
  type HealthReport,
  type HealthRow
} from '@fluent/shared/api';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import type { Env, User } from '../env.ts';
import { json } from '../http.ts';
import { cleanupStatus } from '../operations/cleanup.ts';
import type { CountGroup } from './admin-analytics.ts';
import type { PastFault } from './usage-totals.ts';
import { recentAttempts } from './issue-attempts.ts';
import { recentReports } from './issue-reports.ts';
import { diagnosticsOn, periodOf } from './usage.ts';
import { USAGE_KEEP_UNSENT_DAYS } from '@fluent/shared/usage';

/** The problem each kind of fault adds to */
const PROBLEM_OF: Record<FaultKind, HealthProblem> = {
  crash: 'crashes',
  launch: 'launches',
  boot: 'launches',
  script: 'errors',
  promise: 'errors',
  worker: 'errors',
  save: 'saves',
  audio: 'audio',
  rollback: 'offline',
  integrity: 'offline',
  offline: 'offline',
  space: 'space'
};

const MAX_FAULTS = 50;
const WAITS = ['download', 'sign-in', 'space'] as const;

interface Tally {
  phones: number;
  launches: number;
  launchMs: number[];
  frames: { total: number; slow: number };
  problems: Record<HealthProblem, number>;
}

const tally = (): Tally => ({
  phones: 0,
  launches: 0,
  launchMs: new Array<number>(HISTOGRAMS.launchMs.length + 1).fill(0),
  frames: { total: 0, slow: 0 },
  problems: Object.fromEntries(HEALTH_PROBLEMS.map((p) => [p, 0])) as Record<HealthProblem, number>
});

function row(key: string, t: Tally): HealthRow {
  const counts = t.launchMs.some((n) => n > 0) ? t.launchMs : null;
  return {
    key,
    phones: t.phones,
    launches: t.launches,
    launchMs: {
      counts,
      p50: quantile('launchMs', counts ?? undefined, 0.5),
      p90: quantile('launchMs', counts ?? undefined, 0.9)
    },
    frames: t.frames,
    problems: t.problems
  };
}

type Fault = Omit<HealthFault, 'generations' | 'platforms'> & {
  generations: Set<number>;
  platforms: Map<string, number>;
};

/**
 * The Health page's figures from the day groups of migration 0016. Phones are counted once each, by their latest
 * report in the period, for releases, browsers and storage. A fault's phones are phone-days: a phone counts once for
 * each day it met the fault. Days closed before 0016 add only their fault counts by release, as before.
 */
export function healthFromCounts(
  groups: CountGroup[],
  older: PastFault[] = []
): Omit<HealthReport, 'days' | 'from' | 'diagnostics' | 'attempts' | 'reports'> {
  const releases = new Map<number, Tally>();
  const platforms = new Map<string, Tally>();
  const faults = new Map<string, Fault>();
  const of = <K>(map: Map<K, Tally>, key: K) => map.get(key) ?? map.set(key, tally()).get(key)!;
  const storage: HealthReport['storage'] = {
    phones: 0,
    nearlyFull: 0,
    notPersisted: 0,
    iphoneTab: 0,
    waiting: { download: 0, 'sign-in': 0, space: 0 }
  };
  // The same keys come back every day: read each once.
  const keys = new Map<string, (string | number)[]>();
  const keyOf = (text: string) => keys.get(text) ?? keys.set(text, JSON.parse(text)).get(text)!;

  for (const group of groups) {
    const counts = JSON.parse(group.counts) as Record<string, number>;
    if (group.kind === 'phone') {
      for (const [label, n] of Object.entries(counts)) {
        const [, field, value] = /^(?:health|storage):(\w+)(?::(.*))?$/.exec(label) ?? [];
        if (field === 'phones') storage.phones += n;
        else if (field === 'release') of(releases, Number(value)).phones += n;
        else if (field === 'platform') of(platforms, value!).phones += n;
        else if (field === 'waiting') {
          if ((WAITS as readonly string[]).includes(value!)) storage.waiting[value as (typeof WAITS)[number]] += n;
        } else if (field === 'nearlyFull' || field === 'notPersisted' || field === 'iphoneTab') storage[field] += n;
      }
      continue;
    }
    for (const [text, n] of Object.entries(counts)) {
      const [scope, a, b, c, d] = keyOf(text);
      if (scope === 'r' || scope === 'p') {
        const t = scope === 'r' ? of(releases, Number(a)) : of(platforms, String(a));
        if (b === 'launches') t.launches += n;
        else if (b === 'launchMs') t.launchMs[Number(c)]! += n;
        else if (b === 'frames') t.frames.total += n;
        else if (b === 'slow') t.frames.slow += n;
        else if (b === 'kind' && c! in PROBLEM_OF) t.problems[PROBLEM_OF[c as FaultKind]] += n;
        continue;
      }
      const id = JSON.stringify([a, b, c]);
      const found =
        faults.get(id) ??
        faults
          .set(id, {
            kind: a as FaultKind,
            name: String(b),
            where: String(c),
            count: 0,
            phones: 0,
            generations: new Set(),
            platforms: new Map()
          })
          .get(id)!;
      if (scope === 'f') found.count += n;
      else if (scope === 'fd') found.phones += n;
      else if (scope === 'fg' && n > 0) found.generations.add(Number(d));
      else if (scope === 'fp') found.platforms.set(String(d), (found.platforms.get(String(d)) ?? 0) + n);
    }
  }

  // Older days keep only fault counts per release. Never invent device ids.
  for (const fault of older)
    if (fault.kind in PROBLEM_OF) of(releases, fault.generation).problems[PROBLEM_OF[fault.kind]] += fault.count;

  return {
    releases: [...releases]
      .sort(([a], [b]) => b - a)
      .map(([generation, t]) => row(generation ? String(generation) : 'unknown', t)),
    platforms: [...platforms].map(([key, t]) => row(key, t)).sort((a, b) => b.phones - a.phones),
    faults: [...faults.values()]
      .filter((f) => f.count > 0)
      .map((f) => ({
        ...f,
        generations: [...f.generations].sort((a, b) => b - a),
        platforms: [...f.platforms]
          .filter(([, n]) => n > 0)
          .sort(([, a], [, b]) => b - a)
          .map(([key]) => key)
      }))
      .sort((a, b) => b.phones - a.phones || b.count - a.count)
      .slice(0, MAX_FAULTS),
    storage
  };
}

/** One snapshot of the period's day groups, each phone's latest labels, and fault counts of days closed before 0016 */
async function healthCounts(env: Env, from: string) {
  const db = env.DB;
  // Phones' latest reports exist only while their reports are kept, as before 0400.
  const recent = utcDay(Date.now() - (USAGE_KEEP_UNSENT_DAYS - 1) * DAY_MS);
  const [groups, archive] = await db.batch([
    db
      .prepare(
        `SELECT kind,day,counts FROM admin_counts WHERE (kind='health' AND day>=?1) OR (kind='phone' AND day>=max(?1,?2))`
      )
      .bind(from, recent),
    db
      .prepare(
        `SELECT faults FROM usage_totals t WHERE day>=? AND NOT EXISTS(SELECT 1 FROM admin_counts c WHERE c.kind='health' AND c.day=t.day)`
      )
      .bind(from)
  ]);
  return {
    groups: groups!.results as CountGroup[],
    older: (archive!.results as { faults: string }[]).flatMap((r) => JSON.parse(r.faults) as PastFault[])
  };
}

export async function healthReport(env: Env, url: URL, admin?: User): Promise<Response> {
  const { days, from } = periodOf(url);
  const [{ groups, older }, diagnostics, attempts, reports, cleanup, alerts] = await Promise.all([
    healthCounts(env, from),
    diagnosticsOn(env),
    recentAttempts(env, from),
    recentReports(env, from),
    cleanupStatus(env),
    admin ? alertReport(env, admin) : undefined
  ]);
  return json({
    days,
    from,
    diagnostics,
    attempts,
    reports,
    cleanup,
    alerts,
    ...healthFromCounts(groups, older)
  } satisfies HealthReport);
}
