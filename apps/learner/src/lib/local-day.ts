/**
 * The learner's own calendar day. The learner app is the only part of Fluent that uses local time (decision 0015):
 * the study day, the dates it shows and the names of files it saves follow the phone's time zone.
 */

/** The local calendar day of a moment, YYYY-MM-DD */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The first millisecond of a local day. Shift the date before finding midnight, which some days skip. */
export function startOfDay(ms: number, offsetDays = 0): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offsetDays).getTime();
}

/** The last millisecond of the local day of a moment */
export function endOfDay(ms: number): number {
  return startOfDay(ms, 1) - 1;
}

/** Whether two moments fall on the same local day */
export function sameLocalDay(a: number, b: number): boolean {
  return dayKey(a) === dayKey(b);
}
