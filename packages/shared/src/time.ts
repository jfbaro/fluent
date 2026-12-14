/**
 * Time on the server side is UTC (decision 0015): timestamps are epoch milliseconds and a day is a UTC
 * calendar day. Only the learner app turns times into the learner's own time zone, for display and for
 * its own study day.
 */

export const DAY_MS = 86_400_000;

/** UTC calendar day of a moment, YYYY-MM-DD */
export function utcDay(ms = Date.now()): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Monday of the UTC week of a moment, YYYY-MM-DD */
export function utcWeek(ms = Date.now()): string {
  const sinceMonday = (new Date(ms).getUTCDay() + 6) % 7;
  return utcDay(ms - sinceMonday * DAY_MS);
}
