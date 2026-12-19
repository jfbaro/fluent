/**
 * How the admin writes dates, counts, money and durations. Times are UTC, like everything the server keeps
 * (decision 0015).
 */
import { languageNameIn } from '@fluent/shared/languages';
import { MINUTE_MS, HOUR_MS } from '@fluent/shared/time';

const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
  hourCycle: 'h23'
});
const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const monthDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const month = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' });
const whole = new Intl.NumberFormat();
const regions = new Intl.DisplayNames(['en'], { type: 'region' });

/** A date is one piece: it moves whole to the next line rather than leave "2026" alone on it */
const unbroken = (text: string) => text.replace(/\s/g, '\u00a0');

/**
 * Medium date and 24-hour time in UTC, or a dash when there is no value. The day tables are UTC days, so a sign-up
 * at 22:00 in São Paulo shows on the next day in both places.
 */
export function formatDate(ms: number | null | undefined): string {
  return ms ? unbroken(`${dateTime.format(ms)} UTC`) : '–';
}

/** In a short row the date and the UTC time may each have their own line. */
export function wrappingDate(ms: number | null | undefined): string {
  return formatDate(ms).replace(/\u00a0(?=\d{2}:\d{2})/, ' ');
}

/** The same without " UTC", for a column whose heading says UTC */
export function formatDateInUtc(ms: number | null | undefined): string {
  return ms ? unbroken(dateTime.format(ms)) : '–';
}

/** The UTC day of a moment, without the time, or a dash */
export function formatDay(ms: number | null | undefined): string {
  return ms ? unbroken(dateOnly.format(ms)) : '–';
}

/** A UTC day written YYYY-MM-DD, short: "Dec 13" */
export function formatDayShort(day: string): string {
  return unbroken(monthDay.format(Date.parse(`${day}T00:00:00Z`)));
}

/** The month of a UTC day written YYYY-MM-DD, short: "Dec" */
export function formatMonth(day: string): string {
  return month.format(Date.parse(`${day}T00:00:00Z`));
}

/** A count with the reader's digit grouping, rounded to a whole number */
export function formatCount(n: number): string {
  return whole.format(Math.round(n));
}

export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
}

/** A share as a whole percentage, or a dash when there is nothing to divide by */
export function formatShare(part: number, whole: number): string {
  return whole ? `${Math.round((part / whole) * 100)}%` : '–';
}

/** A number and its unit, kept on one line: "29.9 h", "3 phones" */
const withUnit = (value: string | number, unit: string) => `${value}\u00a0${unit}`;

/** Time in use: hours with one decimal, whole minutes, or seconds */
export function formatDuration(ms: number): string {
  if (ms >= HOUR_MS) return withUnit((ms / HOUR_MS).toFixed(1), 'h');
  if (ms >= MINUTE_MS) return withUnit(Math.round(ms / MINUTE_MS), 'min');
  if (ms > 0) return withUnit(Math.round(ms / 1000), 's');
  return '0';
}

/** The upper bound of a timing bucket: "≤ 250 ms", "≤ 2 s", "≤ 5 min", or past the last bucket. One unbreakable piece */
export function formatBucket(v: number | null): string {
  if (v === null) return '–';
  if (v === Infinity) return 'slower than the last bucket';
  if (v >= MINUTE_MS) return `≤\u00a0${withUnit(v / MINUTE_MS, 'min')}`;
  if (v >= 1000) return `≤\u00a0${withUnit(v / 1000, 's')}`;
  return `≤\u00a0${withUnit(v, 'ms')}`;
}

/** "1 phone", "3 phones" */
export function plural(n: number, one: string, many: string): string {
  return withUnit(formatCount(n), n === 1 ? one : many);
}

/** A language code by its English name, in one piece: "pt-BR" is "Brazilian Portuguese" */
export function formatLanguage(code: string): string {
  return unbroken(languageNameIn(code, 'en') ?? code);
}

/** A country Cloudflare reported as a two-letter code, by its English name: "BR" is "Brazil" */
export function formatCountry(code: string): string {
  try {
    return regions.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** A value the app reports in lower case, as a label: "browser tab" is "Browser tab", "study" is "Study" */
export function formatLabel(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
