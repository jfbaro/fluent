/**
 * Progress metrics computed locally (docs/product/requirements.md, Progress).
 * - Estimated recall: sum of current recall probabilities over studied, active cards.
 * - Change: against the snapshot nearest to N days ago, when one exists.
 * - Scheduled recall: first eligible due review per card per local day; a grade of 3 or more succeeds (Knew it, and
 *   Recalled or Effortless before decision 0030).
 * - Time and days studied, and reviews coming up (decisions 0065 and 0104).
 */
import type { CardState, ReviewRecord, Snapshot } from '../storage/db.ts';
import { hardest } from '../study/difficulty.ts';
import { dayKey, endOfDay, startOfDay } from '../local-day.ts';
import { NEW_SESSION_AFTER_MS } from '../usage/session.ts';
import { HOUR_MS, DAY_MS } from '@fluent/shared/time';

/** One card never counts for more than this, however long it stayed on screen */
const CARD_MAX_MS = 120_000;
/** Expressions listed under Hardest for you (0065). */
const HARDEST_SHOWN = 5;

export type Period = 'today' | '7' | '30';

export interface Bar {
  label: string;
  value: number;
  /** Local midnight for a day, or the clock hour on a fixed UTC day for Today's 24 labels. */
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

/** Rank from every rated day, then keep only the history Activity can show. */
export function reportHistory(reviews: readonly ReviewRecord[], now: number, visible: (id: string) => boolean) {
  const from = periodStart('30', now);
  return {
    hasReviews: reviews.length > 0,
    recent: reviews.filter((r) => r.at >= from),
    hard: hardest(reviews, visible, HARDEST_SHOWN)
  };
}

export function periodStats(
  reviews: readonly ReviewRecord[],
  period: Period,
  now: number,
  weekday: (d: Date) => string
): PeriodStats {
  const from = periodStart(period, now);
  const inPeriod = reviews.filter((r) => r.at >= from && r.at <= now);
  const newCards = new Set<string>();
  const totals = new Map<string, number>();
  const firstPerDay = new Map<string, ReviewRecord>();
  for (const r of inPeriod) {
    // A rating can arrive from another time zone. Use this phone's midnight throughout Activity.
    const day = dayKey(r.at);
    totals.set(day, (totals.get(day) ?? 0) + 1);
    if (!r.before || r.before.state === 0) newCards.add(r.cardId);

    // The first eligible attempt wins even when an earlier rating arrives later.
    if (r.early || !r.before || r.before.state !== 2) continue;
    if (new Date(r.before.dueAt).getTime() > endOfDay(r.at)) continue;
    const key = `${r.cardId}:${day}`;
    const first = firstPerDay.get(key);
    if (!first || r.at < first.at) firstPerDay.set(key, r);
  }
  let recallSuccess = 0;
  for (const r of firstPerDay.values()) if (r.grade >= 3) recallSuccess++;

  let bars: Bar[];
  if (period === 'today') {
    const buckets = Array.from({ length: 24 }, (_, h) => ({
      label: h % 6 === 0 ? String(h) : '',
      value: 0,
      date: h * HOUR_MS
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
      const date = d.getTime();
      return {
        label: show ? (period === '7' ? weekday(d) : String(d.getDate())) : '',
        value: totals.get(dayKey(date)) ?? 0,
        date
      };
    });
  }
  return {
    reviews: inPeriod.length,
    newCards: newCards.size,
    recallSuccess,
    recallTotal: firstPerDay.size,
    bars,
    studyMs: studyTime(inPeriod),
    studyDays: totals.size,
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

/** Compare with the nearest past estimate. Prefer the earlier day if both are equally close. */
export function estimateChange(
  snapshots: readonly Snapshot[],
  current: number,
  now: number,
  days = 30
): { delta: number; days: number } | null {
  // ISO dates alone count calendar days even across a 23- or 25-hour day.
  const today = Date.parse(dayKey(now));
  let base: Snapshot | undefined;
  let span = 0;
  let nearest = Infinity;
  for (const s of snapshots) {
    const age = (today - Date.parse(s.day)) / DAY_MS;
    if (age <= 0) continue;
    const distance = Math.abs(age - days);
    if (distance < nearest || (distance === nearest && age > span)) {
      base = s;
      span = age;
      nearest = distance;
    }
  }
  return base ? { delta: Math.round(current) - Math.round(base.estimate), days: span } : null;
}

/** Scale and labelled bar for a dense chart. Zero has no label. */
export function chartPeak(values: number[]) {
  const peak = Math.max(0, ...values);
  return { scale: Math.max(4, peak), index: peak ? values.lastIndexOf(peak) : -1 };
}
