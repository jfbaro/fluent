/**
 * What the Usage page shows, worked out from the report (decision 0011): shares for the bar groups, a day for every
 * day of the period, timings in words and swipe layouts by name. Counts and timings only; no card or text.
 */
import type { PlanReach, UsageReport, UsageSummary, UsageTiming } from '@fluent/shared/api';
import { DAY_MS, utcDay } from '@fluent/shared/time';
import { META_SEPARATOR } from '@fluent/shared/typeset';
import { COUNTED_CHOICES, type CountedChoice } from '@fluent/shared/usage';
import { formatBucket, formatLabel } from '../format.ts';

export interface Share {
  label: string;
  value: number;
  /** 0 to 1 of the group's total */
  share: number;
}

/** A screen's or control's name in words: `see-progress` is "See progress" */
const words = (name: string) => formatLabel(name.replaceAll('-', ' '));

/**
 * The most counted hot spots of one family (decision 0483): `path.<from>.<to>`, `tap.<screen>.<control>` or
 * `exit.<screen>`, each named by its screens and control in words, joined by ›
 */
export function hotSpots(s: UsageSummary | undefined, family: 'path' | 'tap' | 'exit', most: number): Share[] {
  const prefix = `${family}.`;
  return shares(
    Object.entries(s?.counters ?? {})
      .filter(([name]) => name.startsWith(prefix))
      .sort((a, b) => b[1] - a[1])
      .slice(0, most)
      .map(([name, n]): [string, number] => [name.slice(prefix.length).split('.').map(words).join(' › '), n])
  );
}

/** A counter of a summary, 0 when it was never counted */
export function counter(s: UsageSummary | undefined, name: string): number {
  return s?.counters[name] ?? 0;
}

/** Each displayed name gets one bar, even if several release IDs name the same generation (0230). */
export function shares(entries: [string, number][]): Share[] {
  const counts = new Map<string, number>();
  let total = 0;
  for (const [label, value] of entries) {
    counts.set(label, (counts.get(label) ?? 0) + value);
    total += value;
  }
  return [...counts].map(([label, value]) => ({ label, value, share: total ? value / total : 0 }));
}

/**
 * Entries of a bar group where only the first `kept` always show; the rest (choices the app no longer offers) show
 * while the period still holds some
 */
export function sharesKeeping(kept: number, entries: [string, number][]): Share[] {
  return shares(entries.filter(([, n], i) => i < kept || n > 0));
}

/** Every day of the period, so quiet days show as gaps on an honest time axis */
export function dailySeries(report: UsageReport): UsageReport['daily'] {
  const byDay = new Map(report.daily.map((d) => [d.day, d]));
  const start = Date.parse(`${report.from}T00:00:00Z`);
  return Array.from({ length: report.days }, (_, i) => {
    const day = utcDay(start + i * DAY_MS);
    return byDay.get(day) ?? { day, learners: 0, sessions: 0, activeMs: 0, reviews: 0 };
  });
}

/**
 * A timing as its median and the time 9 in 10 stay under, or a dash. With too few measures for the second, only the
 * median: a dash in the middle of a sentence reads as a fault.
 */
export function timing(t: UsageTiming | undefined): string {
  if (!t || t.p50 === null) return '–';
  const median = `${formatBucket(t.p50)} median`;
  return t.p90 === null ? median : `${median}, ${formatBucket(t.p90)} for 9 in 10`;
}

/** A timing for a table cell: the median, and the time 9 in 10 stay under as a note when there is one */
export function timingCell(t: UsageTiming | undefined): { median: string; most: string | null } {
  if (!t || t.p50 === null) return { median: '–', most: null };
  return { median: formatBucket(t.p50), most: t.p90 === null ? null : `9 in 10 ${formatBucket(t.p90)}` };
}

/** A release as phones report it ("8·a1b2c3d4"), by its generation: "Generation 8" */
export function releaseName(value: string): string {
  const generation = /^(\d+)·/.exec(value)?.[1];
  return generation ? `Generation ${generation}` : value;
}

/** Names of what a swipe did: today's two ratings and the actions from before decision 0030 */
const ACTION_NAMES: Record<string, string> = {
  knew: 'Knew it',
  missed: 'Missed it',
  known: 'Mastered',
  effortless: 'Effortless',
  recalled: 'Recalled',
  reallyHard: 'Really hard',
  hide: 'Hide'
};

/** A swipe layout as reported ("missed,knew,known,hide", or two ratings before 0130) in words: "Left: Missed it · Right: Knew it", breaking only at the dot */
export function layoutName(value: string): string {
  if (value === 'unknown') return 'Not reported yet';
  return value
    .split(',')
    .map((a, i) => `${['Left', 'Right', 'Up', 'Down'][i]}: ${ACTION_NAMES[a] ?? a}`.replace(/ /g, '\u00a0'))
    .join(META_SEPARATOR);
}

/** Platforms by the names people know them by */
export const PLATFORM_NAMES: Record<string, string> = { ios: 'iPhone and iPad', android: 'Android', other: 'Other' };

/**
 * The top of a chart's scale: the smallest of 2, 4, 6, 8 or 10 times a power of ten that holds `max`, so the top
 * and its half are both round, whole numbers
 */
export function scaleTop(max: number): number {
  for (let unit = 1; ; unit *= 10) {
    for (const lead of [2, 4, 6, 8, 10]) if (lead * unit >= max) return lead * unit;
  }
}

/** The learner's choices by the names Settings gives them (decision 0064) */
const CHOICE_NAMES: Record<CountedChoice, string> = {
  appearance: 'Appearance',
  interface: 'Interface language',
  explanations: 'Explanations',
  translateTo: 'Translate to',
  accent: 'Preferred accent',
  speed: 'Playback speed',
  newPerDay: 'New cards per day',
  topics: 'Topics of new cards',
  confirmHide: 'Ask before hiding',
  confirmShare: 'Ask before sending to the editor',
  retention: 'Desired retention',
  maxInterval: 'Maximum interval',
  bulkOnMobileData: 'Download on mobile data',
  downloadAll: 'Download library',
  shareUsage: 'Share usage statistics (switched on)',
  listenThink: 'Listen: time to think',
  listenSpeed: 'Listen: speed',
  listenGuidance: 'Listen: guidance',
  listenShuffle: 'Listen: shuffle',
  listenAutoPlay: 'Listen: play when opened'
};

/** Choices learners changed, the most changed first; choices nobody changed are left out */
export function choicesChanged(s: UsageSummary | undefined): Share[] {
  return shares(
    COUNTED_CHOICES.map((key) => [CHOICE_NAMES[key], counter(s, `setting.${key}`)] as [string, number])
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1])
  );
}

/** Days with a plan by how far it got, from finished to not started (decision 0066) */
export function planShares(plans: Record<PlanReach, number> | undefined): Share[] {
  return shares([
    ['Finished', plans?.finished ?? 0],
    ['Three quarters or more', plans?.most ?? 0],
    ['Half or more', plans?.half ?? 0],
    ['Less than half', plans?.some ?? 0],
    ['None done', plans?.none ?? 0]
  ]);
}
