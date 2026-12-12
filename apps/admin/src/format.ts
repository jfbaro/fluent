/** Display helpers shared by the console sections. */

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Medium date and short time in the admin's locale, or a dash when there is no value */
export function formatDate(ms: number | null | undefined): string {
  return ms ? dateTime.format(ms) : '–';
}
