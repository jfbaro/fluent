/**
 * What the Library was showing (search, filter, scroll) while the learner opens an expression and comes back.
 *
 * Search text is private: it belongs to one account and one visit. It is kept in memory only, tied to the
 * account that typed it, given back only on Back into the Library, and dropped at sign-out and account change.
 */

export type LibraryFilter = 'all' | 'mine' | 'hidden';

export interface LibraryView {
  q: string;
  f: LibraryFilter;
  top: number;
}

const FRESH: LibraryView = { q: '', f: 'all', top: 0 };

let memo: (LibraryView & { account: string }) | null = null;

/** The view to open with: the remembered one when coming back to the Library as the same account, else a fresh one */
export function recallLibrary(account: string | undefined, returning: boolean): LibraryView {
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
