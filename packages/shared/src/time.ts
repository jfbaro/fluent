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
