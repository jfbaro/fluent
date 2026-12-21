/**
 * Time on the server side is UTC (decision 0015): timestamps are epoch milliseconds and a day is a UTC
 * calendar day. Only the learner app turns times into the learner's own time zone, for display and for
 * its own study day.
 */

export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

/** Resolves after `ms` milliseconds: one name for every wait in the apps, the service worker and the Worker */
export function pause(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

/** UTC calendar day of a moment, YYYY-MM-DD */
export function utcDay(ms = Date.now()): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Monday of the UTC week of a moment, YYYY-MM-DD */
export function utcWeek(ms = Date.now()): string {
  const sinceMonday = (new Date(ms).getUTCDay() + 6) % 7;
  return utcDay(ms - sinceMonday * DAY_MS);
}

/** Subtract calendar months in UTC, keeping the time and clamping to the month's final day. */
export function monthsBefore(ms: number, months: number): number {
  const date = new Date(ms);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() - months + 1, 0);
  date.setUTCDate(Math.min(day, date.getUTCDate()));
  return date.getTime();
}
