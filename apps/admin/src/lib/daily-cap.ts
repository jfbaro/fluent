/**
 * The daily cap on codes to new addresses, as typed on Overview (decision 0014). An empty field is a missing value,
 * never 0: 0 stops every code to a new address, so it is only ever typed on purpose, and the admin confirms it first
 * (decision 0133).
 */

/** The server's own limit (worker/src/admin.ts) */
const MAX_CAP = 100_000;

export type CapInput = { cap: number } | { error: string };

/** The cap a field holds: a whole number from 0 to 100,000, or what to say instead */
export function readDailyCap(value: unknown): CapInput {
  const text = value === null || value === undefined ? '' : String(value).trim();
  if (!text) return { error: 'Enter a daily cap.' };
  const cap = Number(text);
  if (!Number.isInteger(cap) || cap < 0 || cap > MAX_CAP)
    return { error: 'The daily cap is a whole number from 0 to 100,000.' };
  return { cap };
}

/** The question before a cap of 0 is saved */
export const ZERO_CAP_QUESTION =
  'Set the daily cap to 0?\n\nNew email addresses get no sign-in codes until you raise it. Existing accounts and Google sign-in are not affected.';
