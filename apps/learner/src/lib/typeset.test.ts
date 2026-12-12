import { describe, expect, it } from 'vitest';
import { plainQuotes, typeset } from './typeset.ts';

describe('typeset', () => {
  it('curls apostrophes inside and at the end of words', () => {
    expect(typeset("Let's circle back, it's the workers' call")).toBe(
      'Let\u2019s circle back, it\u2019s the workers\u2019 call'
    );
  });
  it('pairs quotes and keeps them balanced', () => {
    expect(typeset(`She said "move the needle" and 'fair enough'.`)).toBe(
      'She said \u201Cmove the needle\u201D and \u2018fair enough\u2019.'
    );
  });
  it('turns three dots into an ellipsis and leaves other text alone', () => {
    expect(typeset('wait... and see')).toBe('wait\u2026 and see');
    expect(typeset('the 30,000-foot view')).toBe('the 30,000-foot view');
  });
  it('folds back for search', () => {
    expect(plainQuotes(typeset(`don't "say"...`))).toBe(`don't "say"...`);
  });
});
