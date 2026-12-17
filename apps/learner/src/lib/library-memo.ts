/**
 * What the Library was showing (search, filter, scroll) while the learner opens an expression and comes back.
 *
 * Search text is private: it belongs to one account and one visit. It is kept in memory only, tied to the
 * account that typed it, given back only on Back into the Library, and dropped at sign-out and account change.
 * The rows' heights are kept for the whole visit, so the Library opens with every row where it was (decision 0103).
 */
import { RowHeights } from './row-heights.ts';

export type LibraryFilter = 'all' | 'mine' | 'hidden';

export interface LibraryView {
  q: string;
  f: LibraryFilter;
  top: number;
}

const FRESH: LibraryView = { q: '', f: 'all', top: 0 };

/** A row not drawn yet counts as a one-line name over a three-line meaning, the commonest row at 390 pt */
const ROW_ESTIMATE = 140;

/** Library rows as tall as their text, measured as they are drawn */
export const rowHeights = new RowHeights(ROW_ESTIMATE);

let memo: (LibraryView & { account: string }) | null = null;
/** The filter another screen asked the next opening of the Library to show, once */
let asked: LibraryFilter | null = null;

/** Opens the Library at one filter next time, as Study's See hidden cards does */
export function openLibraryAt(filter: LibraryFilter): void {
  asked = filter;
}

/** The view to open with: the remembered one when coming back to the Library as the same account, else a fresh one */
export function recallLibrary(account: string | undefined, returning: boolean): LibraryView {
  const filter = asked;
  asked = null;
  if (filter) {
    memo = null;
    return { ...FRESH, f: filter };
  }
  if (!returning || !account || !memo || memo.account !== account) {
    memo = null;
    return { ...FRESH };
  }
  return { q: memo.q, f: memo.f, top: memo.top };
}

export function rememberLibrary(account: string | undefined, view: LibraryView): void {
  memo = account ? { ...view, account } : null;
}

/** Sign-out and account change: nothing the last learner searched for survives */
export function forgetLibrary(): void {
  memo = null;
}
