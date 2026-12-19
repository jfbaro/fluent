/**
 * Progress metrics computed locally (docs/product/requirements.md, Progress).
 * - Estimated recall: sum of current recall probabilities over studied, active cards.
 * - Change: against the snapshot nearest to N days ago, when one exists.
 * - Scheduled recall: first eligible due review per card per local day; a grade of 3 or more succeeds (Knew it, and
 *   Recalled or Effortless before decision 0030).
 * - Time and days studied, and reviews coming up (decisions 0065 and 0104).
 */
import type { CardState, ReviewRecord, Snapshot } from '../storage/db.ts';
import { dayKey, endOfDay, startOfDay } from '../local-day.ts';
import { NEW_SESSION_AFTER_MS } from '../usage/session.ts';
import { HOUR_MS, DAY_MS } from '@fluent/shared/time';

/** One card never counts for more than this, however long it stayed on screen */
const CARD_MAX_MS = 120_000;

export type Period = 'today' | '7' | '30';

export interface Bar {
  label: string;
  value: number;
  date: number;
}

export interface PeriodStats {
  reviews: number;
  newCards: number;
  recallSuccess: number;
  recallTotal: number;
  bars: Bar[];
  /** Time spent on cards (studyTime) */
  studyMs: number;
  /** Days with at least one rating, of the period's `days` */
  studyDays: number;
  days: number;
}

function periodStart(period: Period, now: number): number {
  const today = startOfDay(now);
  if (period === 'today') return today;
  const days = period === '7' ? 6 : 29;
  const d = new Date(today);
  d.setDate(d.getDate() - days);
  return d.getTime();
}

export function periodStats(
  reviews: readonly ReviewRecord[],
  period: Period,
  now: number,
  weekday: (d: Date) => string
): PeriodStats {
  const from = periodStart(period, now);
  const inPeriod = reviews.filter((r) => r.at >= from && r.at <= now);
  const newCards = new Set(inPeriod.filter((r) => !r.before || r.before.state === 0).map((r) => r.cardId)).size;

  // Scheduled recall: review-state cards that were due at review time, first attempt per card per day.
  const firstPerDay = new Map<string, ReviewRecord>();
  for (const r of [...inPeriod].sort((a, b) => a.at - b.at)) {
    if (r.early || !r.before || r.before.state !== 2) continue;
    if (new Date(r.before.dueAt).getTime() > endOfDay(r.at)) continue;
    const key = `${r.cardId}:${r.day}`;
    if (!firstPerDay.has(key)) firstPerDay.set(key, r);
  }
  const eligible = [...firstPerDay.values()];
  const recallSuccess = eligible.filter((r) => r.grade >= 3).length;

  let bars: Bar[];
  if (period === 'today') {
    const buckets = Array.from({ length: 24 }, (_, h) => ({
      label: h % 6 === 0 ? String(h) : '',
      value: 0,
      date: from + h * HOUR_MS
    }));
    for (const r of inPeriod) buckets[new Date(r.at).getHours()]!.value++;
    bars = buckets;
  } else {
    const count = period === '7' ? 7 : 30;
    bars = Array.from({ length: count }, (_, i) => {
      const d = new Date(from);
      d.setDate(d.getDate() + i);
      // Weekly labels count back from today's, so the last label never sits beside another one.
      const show = period === '7' || (count - 1 - i) % 7 === 0;
      return { label: show ? (period === '7' ? weekday(d) : String(d.getDate())) : '', value: 0, date: d.getTime() };
    });
    const index = new Map(bars.map((b, i) => [dayKey(b.date), i]));
    for (const r of inPeriod) {
      const i = index.get(r.day);
      if (i !== undefined) bars[i]!.value++;
    }
  }
  return {
    reviews: inPeriod.length,
    newCards,
    recallSuccess,
    recallTotal: eligible.length,
    bars,
    studyMs: studyTime(inPeriod),
    studyDays: new Set(inPeriod.map((r) => r.day)).size,
    days: period === 'today' ? 1 : Number(period)
  };
}

/**
 * Time spent on cards: from one rating to the next, each card at most two minutes. After a break that would start
 * a new session (five minutes or more), a card counts only its own time from the meaning to the rating.
 */
export function studyTime(reviews: readonly ReviewRecord[]): number {
  let total = 0;
  let previous: number | null = null;
  for (const r of [...reviews].sort((a, b) => a.at - b.at)) {
    const gap = previous === null ? Infinity : r.at - previous;
    total += Math.min(CARD_MAX_MS, gap < NEW_SESSION_AFTER_MS ? gap : r.durationMs);
    previous = r.at;
  }
  return total;
}

/**
 * Reviews due on each of the next `days` local days after today (decision 0104). They start on the weekday after
 * today, as the 7-day chart of reviews done starts six days ago, so the two charts show the same days in the same
 * order. What is due today, overdue cards with it, is Study's today and is left out; so are new and hidden cards.
 */
export function dueForecast(states: Iterable<CardState>, now: number, weekday: (d: Date) => string, days = 7): Bar[] {
  const bars: Bar[] = Array.from({ length: days }, (_, i) => {
    const d = new Date(startOfDay(now));
    d.setDate(d.getDate() + i + 1);
    return { label: weekday(d), value: 0, date: d.getTime() };
  });
  const index = new Map(bars.map((b, i) => [dayKey(b.date), i]));
  for (const s of states) {
    const m = s.memory;
    if (s.hidden || !m || m.state === 0) continue;
    const i = index.get(dayKey(m.dueAt.getTime()));
    if (i !== undefined) bars[i]!.value++;
  }
  return bars;
}

/** Change in estimated recall against the snapshot closest to `days` ago, or the earliest one. */
export function estimateChange(
  snapshots: readonly Snapshot[],
  current: number,
  now: number,
  days = 30
): { delta: number; days: number } | null {
  if (snapshots.length === 0) return null;
  const target = dayKey(now - days * DAY_MS);
  const sorted = [...snapshots].sort((a, b) => a.day.localeCompare(b.day));
  const today = dayKey(now);
  const past = sorted.filter((s) => s.day < today);
  if (past.length === 0) return null;
  const base = [...past].reverse().find((s) => s.day <= target) ?? past[0]!;
  const span = Math.max(1, Math.round((startOfDay(now) - new Date(`${base.day}T00:00:00`).getTime()) / DAY_MS));
  return { delta: Math.round(current) - Math.round(base.estimate), days: span };
}

/** Scale and labelled bar for a dense chart. Zero has no label. */
export function chartPeak(values: number[]) {
  const peak = Math.max(0, ...values);
  return { scale: Math.max(4, peak), index: peak ? values.lastIndexOf(peak) : -1 };
}
