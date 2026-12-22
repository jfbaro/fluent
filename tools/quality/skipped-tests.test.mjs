// A browser test may be skipped only where Safari cannot do what it needs, with the reason and the day it was checked (0515).
import { describe, expect, it } from 'vitest';
import { browserSkips, skipsIn } from './skipped-tests.mjs';

describe('skipped browser tests', () => {
  it('say what only Chrome can do, and when that was last checked', () => {
    const skips = browserSkips();
    expect(skips.length).toBeGreaterThan(0);
    expect(skips.filter((skip) => !skip.reason).map((skip) => skip.at)).toEqual([]);
  });

  it('never hide a fixture that is missing, a test put aside or a test left focused', () => {
    const sample = [
      "test.skip(browserName !== 'chromium', 'only Chrome can end a page (checked 2026-12-22)');",
      "test.skip(!id, 'requires a recorded card');",
      "test.fixme('later', async () => {});",
      "test.describe.only('now', () => {});",
      "test.skip(browserName !== 'chromium', 'no date');"
    ].join('\n');
    expect(skipsIn('a.spec.ts', sample)).toEqual([
      { at: 'a.spec.ts:1', reason: 'only Chrome can end a page', checked: '2026-12-22' },
      ...[2, 3, 4, 5].map((line) => ({ at: `a.spec.ts:${line}`, reason: undefined, checked: undefined }))
    ]);
  });
});
