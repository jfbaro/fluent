import { wording } from './wording.ts';
/**
 * The daily cap on codes to new addresses, as typed on Overview (decision 0014). An empty field is a missing value,
 * never 0: 0 stops every code to a new address, so it is only ever typed on purpose, and the admin confirms it first
 * (decision 0185).
 */

/** The server's own limit (worker/src/admin.ts) */
const MAX_CAP = 100_000;

export type CapInput = { cap: number } | { error: string };

/** The cap a field holds: a whole number from 0 to 100,000, or what to say instead */
export function readDailyCap(value: unknown): CapInput {
  const text = value === null || value === undefined ? '' : String(value).trim();
  if (!text) return { error: wording.missing };
  const cap = Number(text);
  if (!Number.isInteger(cap) || cap < 0 || cap > MAX_CAP) return { error: wording.whole };
  return { cap };
}

/** The question before a cap of 0 is saved */
export const ZERO_CAP_QUESTION = wording.zero;
