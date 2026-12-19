/**
 * An expression being added, kept while the learner looks at a suggested match and comes back.
 * Memory only, tied to the account; dropped on save, Cancel, sign-out and account change.
 */

export interface AddDraft {
  term: string;
  meaning: string;
  note: string;
  keepPrivate: boolean;
  showMeaning: boolean;
  showNote: boolean;
}

let draft: (AddDraft & { account: string }) | null = null;

/** The draft to open with when coming back to Add expression as the same account */
export function recallDraft(account: string | undefined, returning: boolean): AddDraft | null {
  if (!returning || !account || draft?.account !== account) {
    draft = null;
    return null;
  }
  const { account: _account, ...rest } = draft;
  return rest;
}

export function keepDraft(account: string | undefined, value: AddDraft): void {
  draft = account ? { ...value, account } : null;
}

export function forgetDraft(): void {
  draft = null;
}
