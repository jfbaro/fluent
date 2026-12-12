/** Display helpers shared by the console sections. */

const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
  hourCycle: 'h23'
});

/**
 * Medium date and 24-hour time in UTC, like every time the server keeps (decision 0015), or a dash when there is no
 * value. The day tables are UTC days, so a sign-up at 22:00 in São Paulo shows on the next day in both places.
 */
export function formatDate(ms: number | null | undefined): string {
  return ms ? `${dateTime.format(ms)} UTC` : '–';
}
