/**
 * The report a learner has begun but not sent (decision 0523). It waits on this phone, in this browser, so closing the
 * app or losing the connection does not lose it, and goes only when the learner taps Send report. It is for one account,
 * is dropped after a week or on sign out, and a sent or discarded report removes it.
 */
import { DAY_MS } from '@fluent/shared/time';
import { readLocal, removeLocal, writeLocal } from '../storage/local-record.ts';

export const REPORT_DRAFT_KEY = 'fluent.reportDraft';
/** Days a draft is kept */
export const REPORT_DRAFT_DAYS = 7;

export interface ReportDraft {
  accountId: string;
  at: number;
  message: string;
  /** A JPEG data URL, or empty */
  picture: string;
}

/** The kept draft of `accountId`, or null. Another account's or an old one is removed. */
export function loadReportDraft(accountId: string, now = Date.now()): ReportDraft | null {
  const kept = readLocal<ReportDraft>(REPORT_DRAFT_KEY);
  if (!kept) return null;
  const fresh =
    kept.accountId === accountId &&
    typeof kept.message === 'string' &&
    typeof kept.picture === 'string' &&
    kept.at > now - REPORT_DRAFT_DAYS * DAY_MS;
  if (!fresh) {
    removeLocal(REPORT_DRAFT_KEY);
    return null;
  }
  return kept;
}

/** Keeps the draft; an empty one removes it. False when the browser refused (a picture can fill its quota). */
export function saveReportDraft(accountId: string, message: string, picture: string, now = Date.now()): boolean {
  if (!message.trim() && !picture) {
    removeLocal(REPORT_DRAFT_KEY);
    return true;
  }
  if (writeLocal(REPORT_DRAFT_KEY, { accountId, at: now, message, picture } satisfies ReportDraft)) return true;
  // Without room for the picture, the words are still worth keeping.
  return !!picture && writeLocal(REPORT_DRAFT_KEY, { accountId, at: now, message, picture: '' } satisfies ReportDraft);
}

export function forgetReportDraft(): void {
  removeLocal(REPORT_DRAFT_KEY);
}
