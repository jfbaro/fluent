import { describe, expect, it } from 'vitest';
import { joinMeta, plainQuotes, stackable, typeset } from './typeset.ts';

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

describe('joinMeta', () => {
  it('puts a space on each side of the dot, and the one before it never breaks', () => {
    expect(joinMeta(['Verbs', 'Next review now'])).toBe('Verbs\u00a0· Next review now');
    expect(joinMeta(['US', '1×', 'beta'])).toBe('US\u00a0· 1×\u00a0· beta');
  });
  it('leaves out facts that are missing, so no dot is left dangling', () => {
    expect(joinMeta([false, 'Not studied yet', undefined, ' '])).toBe('Not studied yet');
    expect(joinMeta([])).toBe('');
  });
});

describe('stackable', () => {
  it('lets a number and its unit stack in a narrow control, but keeps a thousands separator whole', () => {
    expect(stackable('36\u00a0500\u00a0jours')).toBe('36\u00a0500 jours');
    expect(stackable('36,500\u00a0days')).toBe('36,500 days');
    expect(stackable('10\u00a0s')).toBe('10 s');
    expect(stackable('0,75×')).toBe('0,75×');
  });
});
