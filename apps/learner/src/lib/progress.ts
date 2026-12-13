/**
 * Progress metrics computed locally (docs/product/requirements.md, Progress).
 * - Estimated recall: sum of current recall probabilities over studied, active cards.
 * - Change: against the snapshot nearest to N days ago, when one exists.
 * - Scheduled recall: first eligible due review per card per local day; a grade of 3 or more succeeds (Knew it, and
 *   Recalled or Effortless before decision 0030).
 */
import type { ReviewRecord, Snapshot } from './db.ts';
import { dayKey, endOfDay, startOfDay } from './scheduler.ts';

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
      date: from + h * 3_600_000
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
  return { reviews: inPeriod.length, newCards, recallSuccess, recallTotal: eligible.length, bars };
}

/** Change in estimated recall against the snapshot closest to `days` ago, or the earliest one. */
export function estimateChange(
  snapshots: readonly Snapshot[],
  current: number,
  now: number,
  days = 30
): { delta: number; days: number } | null {
  if (snapshots.length === 0) return null;
  const target = dayKey(now - days * 86_400_000);
  const sorted = [...snapshots].sort((a, b) => a.day.localeCompare(b.day));
  const today = dayKey(now);
  const past = sorted.filter((s) => s.day < today);
  if (past.length === 0) return null;
  const base = [...past].reverse().find((s) => s.day <= target) ?? past[0]!;
  const span = Math.max(1, Math.round((startOfDay(now) - new Date(`${base.day}T00:00:00`).getTime()) / 86_400_000));
  return { delta: Math.round(current) - Math.round(base.estimate), days: span };
}
