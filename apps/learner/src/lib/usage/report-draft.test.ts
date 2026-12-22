import { beforeEach, expect, it } from 'vitest';
import { DAY_MS } from '@fluent/shared/time';
import { forgetReportDraft, loadReportDraft, REPORT_DRAFT_DAYS, saveReportDraft } from './report-draft.ts';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k)
    }
  });
});

it('keeps a draft for its account and gives it back', () => {
  saveReportDraft('one', 'The card flickers', 'data:image/jpeg;base64,/9j/AAAA', 1000);
  expect(loadReportDraft('one', 2000)).toEqual({
    accountId: 'one',
    at: 1000,
    message: 'The card flickers',
    picture: 'data:image/jpeg;base64,/9j/AAAA'
  });
});

it('never shows one account the draft of another, and drops it', () => {
  saveReportDraft('one', 'Private words', '', 1000);
  expect(loadReportDraft('two', 2000)).toBeNull();
  expect(loadReportDraft('one', 2000)).toBeNull();
});

it('drops a draft after a week', () => {
  saveReportDraft('one', 'Old words', '', 1000);
  expect(loadReportDraft('one', 1000 + (REPORT_DRAFT_DAYS * DAY_MS - 1))).not.toBeNull();
  expect(loadReportDraft('one', 1000 + REPORT_DRAFT_DAYS * DAY_MS + 1)).toBeNull();
});

it('keeps nothing for an empty report and forgets on request', () => {
  saveReportDraft('one', 'Words', '', 1000);
  saveReportDraft('one', '   ', '', 1500);
  expect(loadReportDraft('one', 2000)).toBeNull();
  saveReportDraft('one', 'Words', '', 1000);
  forgetReportDraft();
  expect(loadReportDraft('one', 2000)).toBeNull();
});
