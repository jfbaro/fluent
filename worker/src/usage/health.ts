import { alertReport } from '../operations/alerts.ts';
/**
 * How releases run on learners' phones (decision 0116):
 *
 *   GET /api/v1/admin/health?days=30   for the admin's Health page
 *
 * Built from the daily summaries phones already send with usage statistics (decision 0011): faults with their names
 * and places in Fluent's own code, the counters that counted errors before faults existed, launch times, frames, and
 * each phone's storage. Report attempts come separately from issue_attempts (0150).
 */
import { HISTOGRAMS, quantile, type FaultKind, type UsageDay } from '@fluent/shared/usage';
import {
  HEALTH_PROBLEMS,
  type HealthFault,
  type HealthProblem,
  type HealthReport,
  type HealthRow
} from '@fluent/shared/api';
import type { Env, User } from '../env.ts';
import { json } from '../http.ts';
import { cleanupStatus } from '../operations/cleanup.ts';
import type { PastFault } from './usage-totals.ts';
import { recentAttempts } from './issue-attempts.ts';
import { diagnosticsOn, parse, periodOf, rowsSince } from './usage.ts';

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

/** Kinds a counter also counted, before faults existed and since; the larger of the two is what happened */
const COUNTED_AS: [FaultKind, string][] = [
  ['script', 'error.js'],
  ['promise', 'error.promise'],
  ['boot', 'error.boot'],
  ['save', 'error.save'],
  ['audio', 'audio.failed']
];

const MAX_FAULTS = 50;

interface Tally {
  phones: Set<string>;
  launches: number;
  launchMs: number[];
  frames: { total: number; slow: number };
  problems: Record<HealthProblem, number>;
}

const tally = (): Tally => ({
  phones: new Set(),
  launches: 0,
  launchMs: new Array<number>(HISTOGRAMS.launchMs.length + 1).fill(0),
  frames: { total: 0, slow: 0 },
  problems: Object.fromEntries(HEALTH_PROBLEMS.map((p) => [p, 0])) as Record<HealthProblem, number>
});

/** The generation in a release as phones report it ("12·a1b2c3d4"), 0 when there is none */
export function generationOf(release: string | undefined): number {
  return Number(/^(\d+)·/.exec(release ?? '')?.[1] ?? 0);
}

/** A phone's browser and system ("safari 26 · ios 26"); a phone from before 0116 names only its kind */
export function platformOf(day: UsageDay): string {
  const { browser, os, platform } = day.context;
  return browser && os ? `${browser} · ${os}` : (platform ?? 'unknown');
}

function addDay(t: Tally, install: string, day: UsageDay): void {
  t.phones.add(install);
  t.launches += day.counters['launch.count'] ?? 0;
  const launch = day.timings.launchMs;
  if (launch) for (let i = 0; i < t.launchMs.length; i++) t.launchMs[i]! += launch[i] ?? 0;
  for (const [name, n] of Object.entries(day.counters)) {
    if (/^frames\.\w+\.total$/.test(name)) t.frames.total += n;
    else if (/^frames\.\w+\.slow$/.test(name)) t.frames.slow += n;
  }
}

/** What a phone counted with a counter but not as a fault: phones from before 0116, Listen, or details switched off */
function countedOnly(day: UsageDay): [HealthProblem, number][] {
  return COUNTED_AS.flatMap(([kind, counter]) => {
    const detailed = (day.faults ?? []).filter((f) => f.kind === kind).reduce((n, f) => n + f.count, 0);
    const extra = (day.counters[counter] ?? 0) - detailed;
    return extra > 0 ? [[PROBLEM_OF[kind], extra] as [HealthProblem, number]] : [];
  });
}

function row(key: string, t: Tally): HealthRow {
  const counts = t.launchMs.some((n) => n > 0) ? t.launchMs : null;
  return {
    key,
    phones: t.phones.size,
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

/**
 * The Health page's figures from each phone's days, in day order. A fault counts for the release it happened on,
 * which for a crash or a launch that never finished can be older than the release the phone runs when it reports it;
 * everything else counts for the release the phone reported that day.
 */
export function buildHealth(
  days: { install: string; data: UsageDay }[],
  older: PastFault[] = []
): Omit<HealthReport, 'days' | 'from' | 'diagnostics' | 'attempts'> {
  const releases = new Map<number, Tally>();
  const platforms = new Map<string, Tally>();
  const faults = new Map<
    string,
    Omit<HealthFault, 'phones' | 'generations' | 'platforms'> & {
      phones: Set<string>;
      generations: Set<number>;
      platforms: Map<string, Set<string>>;
    }
  >();
  const latest = new Map<string, UsageDay>();
  const of = <K>(map: Map<K, Tally>, key: K) => map.get(key) ?? map.set(key, tally()).get(key)!;

  for (const { install, data } of days) {
    latest.set(install, data);
    const generation = generationOf(data.context.release);
    const platform = platformOf(data);
    const forRelease = of(releases, generation);
    const forPlatform = of(platforms, platform);
    addDay(forRelease, install, data);
    addDay(forPlatform, install, data);
    for (const [problem, n] of countedOnly(data)) {
      forRelease.problems[problem] += n;
      forPlatform.problems[problem] += n;
    }
    for (const f of data.faults ?? []) {
      const problem = PROBLEM_OF[f.kind];
      const where = f.generation || generation;
      const t = of(releases, where);
      t.phones.add(install);
      t.problems[problem] += f.count;
      forPlatform.problems[problem] += f.count;
      const key = `${f.kind}|${f.name}|${f.where}`;
      const found =
        faults.get(key) ??
        faults
          .set(key, {
            kind: f.kind,
            name: f.name,
            where: f.where,
            count: 0,
            phones: new Set(),
            generations: new Set(),
            platforms: new Map()
          })
          .get(key)!;
      found.count += f.count;
      found.phones.add(install);
      found.generations.add(where);
      (found.platforms.get(platform) ?? found.platforms.set(platform, new Set()).get(platform)!).add(install);
    }
  }

  // Older days keep only fault counts per release. Never invent device ids.
  for (const fault of older) of(releases, fault.generation).problems[PROBLEM_OF[fault.kind]] += fault.count;
  const storage: HealthReport['storage'] = {
    phones: latest.size,
    nearlyFull: 0,
    notPersisted: 0,
    iphoneTab: 0,
    waiting: { download: 0, 'sign-in': 0, space: 0 }
  };
  for (const { context: c } of latest.values()) {
    if (c.quotaMb && c.storageMb !== undefined && c.storageMb >= c.quotaMb * 0.9) storage.nearlyFull++;
    if (c.persisted === false) storage.notPersisted++;
    if (c.platform === 'ios' && c.standalone === false) storage.iphoneTab++;
    if (c.updateWaits) storage.waiting[c.updateWaits]++;
  }

  return {
    releases: [...releases]
      .sort(([a], [b]) => b - a)
      .map(([generation, t]) => row(generation ? String(generation) : 'unknown', t)),
    platforms: [...platforms].map(([key, t]) => row(key, t)).sort((a, b) => b.phones - a.phones),
    faults: [...faults.values()]
      .map((f) => ({
        ...f,
        phones: f.phones.size,
        generations: [...f.generations].sort((a, b) => b - a),
        platforms: [...f.platforms].sort(([, a], [, b]) => b.size - a.size).map(([key]) => key)
      }))
      .sort((a, b) => b.phones - a.phones || b.count - a.count)
      .slice(0, MAX_FAULTS),
    storage
  };
}

export async function healthReport(env: Env, url: URL, admin?: User): Promise<Response> {
  const { days, from } = periodOf(url);
  const [{ rows, archive, recent }, diagnostics, attempts, cleanup, alerts] = await Promise.all([
    rowsSince(env, from),
    diagnosticsOn(env),
    recentAttempts(env, from),
    cleanupStatus(env),
    admin ? alertReport(env, admin) : undefined
  ]);
  const parsed = rows
    .filter((r) => r.day >= recent)
    .flatMap((r) => {
      const data = parse(r);
      return data ? [{ install: r.install_id, data }] : [];
    });
  const older = archive.flatMap((r) => JSON.parse(r.faults) as PastFault[]);
  for (const row of rows)
    if (row.day < recent) {
      const day = parse(row);
      if (day)
        for (const f of day.faults ?? [])
          older.push({ generation: f.generation || generationOf(day.context.release), kind: f.kind, count: f.count });
    }
  return json({
    days,
    from,
    diagnostics,
    attempts,
    cleanup,
    alerts,
    ...buildHealth(parsed, older)
  } satisfies HealthReport);
}
