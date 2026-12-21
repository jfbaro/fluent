/**
 * Admin lists in pages (decision 0401). A page walks an index in the list's own order and stops after `size` rows,
 * so it reads about the same few rows for a dozen people or a million. `next` names the last row; the admin passes it
 * back as `before` for the following page, and a list ends when `next` is null.
 */

/** Rows in one page of People or Submissions */
export const ADMIN_PAGE = 50;

/** The two parts of a cursor ("1766000000000.<id>" or "2026-12-20.<id>"), or `start` when there is none or it is not one */
export function cursorOf<T extends string | number>(value: string | null, start: [T, string]): [T, string] {
  const parts = /^([0-9-]{1,20})\.([\w-]{1,64})$/.exec(value ?? '');
  if (!parts) return start;
  const first = typeof start[0] === 'number' ? Number(parts[1]) : parts[1];
  if (typeof first === 'number' && !Number.isSafeInteger(first)) return start;
  return [first as T, parts[2]!];
}

/** A page of `size` rows read with one more: the rows to show, and the cursor of the last one when more follow */
export function pageOf<R>(rows: R[], size: number, cursor: (row: R) => [string | number, string]) {
  const items = rows.slice(0, size);
  return { items, next: rows.length > size ? cursor(items.at(-1)!).join('.') : null };
}
