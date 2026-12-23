/**
 * What a phone's report of one day adds to Admin's anonymous groups of totals (decisions 0237, 0400 and 0570). Each
 * account's own store works out the difference a new or corrected report makes, and only that signed difference leaves
 * it: names of counters and settings with numbers, never who they came from.
 */
import type { PlanReach } from '@fluent/shared/api';
import { FRAME_KINDS, type FaultKind, type UsageDay } from '@fluent/shared/usage';

type Counts = Record<string, number>;
export type CountKind = 'day' | 'health' | 'phone';
/** A change to one group of `admin_counts`: its kind, its UTC day and what to add to each count */
export type GroupChange = [kind: CountKind, day: string, amounts: Counts];
/** A stored report. One from an old release can lack any part of a day */
export type Report = Partial<Pick<UsageDay, 'counters' | 'timings' | 'context' | 'faults'>>;

/** Kinds of fault an older counter also counted: the larger of the two is what happened (decision 0116) */
const COUNTED_AS: [FaultKind, string][] = [
  ['script', 'error.js'],
  ['promise', 'error.promise'],
  ['boot', 'error.boot'],
  ['save', 'error.save'],
  ['audio', 'audio.failed']
];

/** Adds changes together, group by group */
export class Changes {
  private groups = new Map<string, { kind: CountKind; day: string; amounts: Map<string, number> }>();

  add(kind: CountKind, day: string, counts: Iterable<[string, number]>, sign = 1): this {
    const id = `${kind} ${day}`;
    const group = this.groups.get(id) ?? { kind, day, amounts: new Map<string, number>() };
    this.groups.set(id, group);
    for (const [key, n] of counts) group.amounts.set(key, (group.amounts.get(key) ?? 0) + sign * n);
    return this;
  }

  /** What is left once equal and opposite amounts cancel out */
  list(): GroupChange[] {
    return [...this.groups.values()].flatMap(({ kind, day, amounts }): GroupChange[] => {
      const left = [...amounts].filter(([, n]) => n !== 0);
      return left.length ? [[kind, day, Object.fromEntries(left)]] : [];
    });
  }
}

/** How far the day's plan got (decision 0066); nothing for a day with nothing planned */
function reach({ counters, context }: Report): PlanReach | null {
  const { planDone = 0, planTotal = 0 } = context ?? {};
  if (planTotal <= 0) return null;
  if ((counters?.['study.done'] ?? 0) > 0 || planDone >= planTotal) return 'finished';
  if (4 * planDone >= 3 * planTotal) return 'most';
  if (2 * planDone >= planTotal) return 'half';
  return planDone > 0 ? 'some' : 'none';
}

/** Admin › Usage: every counter and timing, by the kind of phone */
export function dayCounts(report: Report): [string, number][] {
  const platform = report.context?.platform ?? 'other';
  const counts: [string, number][] = [[platform, 1]];
  for (const [name, n] of Object.entries(report.counters ?? {})) counts.push([`${platform}:${name}`, n]);
  for (const [name, bins] of Object.entries(report.timings ?? {})) {
    counts.push([`${platform}:${name}`, 1]);
    bins.forEach((n, i) => counts.push([`${platform}:${name}:${i}`, n]));
  }
  const band = reach(report);
  if (band) counts.push([band, 1]);
  return counts;
}

/** The generation in a release as phones report it ("12·a1b2c3d4"), 0 when there is none */
const generationOf = (release = ''): number => Number(/^(\d+)·/.exec(release)?.[1] ?? 0);

/** A phone's browser and system ("safari 26 · ios 26"); a phone from before 0116 names only its kind */
const browserOf = ({ browser, os, platform }: NonNullable<Report['context']>): string =>
  browser && os ? `${browser} · ${os}` : (platform ?? 'unknown');

/** A phone's settings, release, browser and storage, counted once each by its latest day */
export function phoneLabels({ context = {} }: Report): [string, number][] {
  const { release, gestures, explanations, standalone, platform, storageMb, quotaMb, persisted, updateWaits } = context;
  const labels = [
    `releases:${release ?? 'unknown'}`,
    `gestures:${gestures ?? 'unknown'}`,
    `explanations:${explanations ?? 'unknown'}`,
    `standalone:${standalone === undefined ? 'unknown' : standalone ? 'installed' : 'browser tab'}`,
    'health:phones',
    `health:release:${generationOf(release)}`,
    `health:platform:${browserOf(context)}`
  ];
  if (quotaMb && storageMb !== undefined && storageMb >= quotaMb * 0.9) labels.push('storage:nearlyFull');
  if (persisted === false) labels.push('storage:notPersisted');
  if (platform === 'ios' && standalone === false) labels.push('storage:iphoneTab');
  if (updateWaits) labels.push(`storage:waiting:${updateWaits}`);
  return labels.map((label) => [label, 1]);
}

/**
 * Admin › Health: launches, frames and faults by release and by browser, and each fault with where it was met. The
 * keys are the JSON arrays migration 0016 describes, which health.ts reads.
 */
export function healthCounts(report: Report): [string, number][] {
  const { counters = {}, timings = {}, context = {}, faults = [] } = report;
  const generation = generationOf(context.release);
  const browser = browserOf(context);
  const counts: [string, number][] = [];
  const count = (key: (string | number)[], n: number) => counts.push([JSON.stringify(key), n]);
  /** Both views of one measure: under the release and under the browser */
  const both = (n: number, ...name: (string | number)[]) => {
    count(['r', generation, ...name], n);
    count(['p', browser, ...name], n);
  };
  both(1, 'reports');
  both(counters['launch.count'] ?? 0, 'launches');
  timings.launchMs?.forEach((n, i) => both(n, 'launchMs', i));
  for (const kind of FRAME_KINDS) {
    both(counters[`frames.${kind}.total`] ?? 0, 'frames');
    both(counters[`frames.${kind}.slow`] ?? 0, 'slow');
  }
  for (const [kind, counter] of COUNTED_AS) {
    const detailed = faults.reduce((sum, f) => sum + (f.kind === kind ? f.count : 0), 0);
    both(Math.max(0, (counters[counter] ?? 0) - detailed), 'kind', kind);
  }
  // A phone counts once a day for each fault, however often it met it, and once for each release it met it on
  const met = new Set<string>();
  for (const { kind, name, where, generation: ran, count: n } of faults) {
    const release = ran || generation;
    count(['r', release, 'kind', kind], n);
    count(['p', browser, 'kind', kind], n);
    count(['f', kind, name, where], n);
    met.add(JSON.stringify(['fd', kind, name, where]));
    met.add(JSON.stringify(['fg', kind, name, where, release]));
    met.add(JSON.stringify(['fp', kind, name, where, browser]));
  }
  for (const key of met) counts.push([key, 1]);
  return counts;
}
