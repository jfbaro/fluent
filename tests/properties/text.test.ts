/**
 * Properties of how text is shown (decisions 0048 and 0159, R30, R41): curly punctuation, words that never break at a
 * hyphen, the largest size that fits, and facts joined on one line. Each changes only what it promises to change, and
 * doing it twice changes nothing more.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { largestFit, wholeWords } from '../../packages/shared/src/fit-text.ts';
import { META_SEPARATOR, joinMeta, plainQuotes, stackable, typeset } from '../../packages/shared/src/typeset.ts';
import { runs } from './property-runs.ts';

/** Text with many of the characters these functions look at: quotes, hyphens, dots, spaces, letters, digits */
const tricky = fc.string({
  unit: fc.oneof(
    { weight: 6, arbitrary: fc.constantFrom(...'aZéß9 ') },
    {
      weight: 4,
      arbitrary: fc.constantFrom(
        "'",
        '"',
        '.',
        '-',
        '\u2010',
        '\u2011',
        '\u00a0',
        '\u2018',
        '\u2019',
        '\u201c',
        '\u201d',
        '\u2026',
        '(',
        '\u2014',
        '@',
        ':',
        '/',
        '\n',
        '\u0301'
      )
    },
    { weight: 1, arbitrary: fc.string({ unit: 'grapheme', maxLength: 1 }) }
  ),
  maxLength: 60
});
const anyText = fc.oneof(tricky, fc.string({ unit: 'grapheme' }), fc.string({ unit: 'binary' }));

describe('curly punctuation', () => {
  it('changes only quotes and dots, leaves no straight quote, and twice is the same as once', async () => {
    await fc.assert(
      fc.asyncProperty(anyText, async (text) => {
        const shown = typeset(text);
        expect(plainQuotes(shown)).toBe(plainQuotes(text));
        expect(shown).not.toMatch(/['"]/);
        expect(typeset(shown)).toBe(shown);
        expect(shown.length).toBeLessThanOrEqual(text.length);
      }),
      runs(1000)
    );
  });

  it('an apostrophe inside a word is always the curly apostrophe', async () => {
    const word = fc.string({ unit: fc.constantFrom(...'abcdéLX'), minLength: 1, maxLength: 6 });
    await fc.assert(
      fc.asyncProperty(word, word, tricky, async (a, b, around) => {
        expect(typeset(`${around} ${a}'${b} ${around}`)).toContain(`${a}\u2019${b}`);
      }),
      runs(500)
    );
  });
});

describe('words that never break at a hyphen (decision 0159)', () => {
  it('only turns hyphens into the nonbreaking one, never in an address or a code, and twice is the same as once', async () => {
    await fc.assert(
      fc.asyncProperty(anyText, async (text) => {
        const shown = wholeWords(text);
        expect(shown.length).toBe(text.length);
        for (let i = 0; i < text.length; i++)
          if (shown[i] !== text[i]) {
            expect(['-', '\u2010']).toContain(text[i]);
            expect(shown[i]).toBe('\u2011');
          }
        expect(wholeWords(shown)).toBe(shown);
      }),
      runs(1000)
    );
  });

  it('leaves email addresses, links and UUIDs exactly as they were', async () => {
    const part = fc.string({ unit: fc.constantFrom(...'ab-c9.'), minLength: 1, maxLength: 8 });
    const machine = fc.oneof(
      fc.tuple(part, part).map(([a, b]) => `${a}@${b}`),
      fc.tuple(part, part).map(([a, b]) => `https://${a}/${b}`),
      fc.uuid()
    );
    await fc.assert(
      fc.asyncProperty(machine, tricky, async (value, around) => {
        const text = `${around.replace(/\S+$/u, '')} ${value} ${around.replace(/^\S+/u, '')}`;
        expect(wholeWords(text).split(/\s+/u)).toContain(value);
      }),
      runs(500)
    );
  });

  it('keeps every hyphenated word of letters on one line', async () => {
    const word = fc.string({ unit: fc.constantFrom(...'abzéÇ'), minLength: 1, maxLength: 5 });
    await fc.assert(
      fc.asyncProperty(fc.array(word, { minLength: 2, maxLength: 4 }), async (parts) => {
        expect(wholeWords(parts.join('-'))).toBe(parts.join('\u2011'));
      }),
      runs(300)
    );
  });
});

describe('the largest size that fits (decision 0048)', () => {
  it('finds the same size as trying every size, in a handful of tries', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: -10, max: 210 }),
        async (a, b, limit) => {
          const [low, high] = [a / 100, b / 100];
          let tries = 0;
          const fits = (scale: number) => {
            tries++;
            return Math.round(scale * 100) <= limit;
          };
          let best: number | null = null;
          for (let k = a; k <= b; k++) if (k <= limit) best = k / 100;
          expect(largestFit(low, high, fits)).toBe(best);
          expect(tries).toBeLessThanOrEqual(Math.ceil(Math.log2(Math.max(1, b - a + 1))) + 2);
        }
      ),
      runs(1000)
    );
  });
});

describe('facts on one line (R30, R41)', () => {
  const fact = fc.oneof(
    fc.string({ maxLength: 12 }).filter((s) => !s.includes('\u00b7')),
    fc.constant('')
  );
  const part = fc.oneof(fact, fc.constant(false as const), fc.constant(null), fc.constant(undefined));

  it('joins the facts that say something, in order, with nothing empty and no dot at either end', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(part, { maxLength: 6 }), async (parts) => {
        const said = parts.filter((p): p is string => typeof p === 'string' && p.trim() !== '');
        const line = joinMeta(parts);
        expect(line === '' ? [] : line.split(META_SEPARATOR)).toEqual(said);
        expect(line.startsWith(META_SEPARATOR) || line.endsWith(META_SEPARATOR)).toBe(false);
      }),
      runs(500)
    );
  });

  it('a label may stack only between a number and its word, and stacking twice changes nothing', async () => {
    await fc.assert(
      fc.asyncProperty(anyText, async (label) => {
        const stacked = stackable(label);
        expect(stacked.length).toBe(label.length);
        expect(stackable(stacked)).toBe(stacked);
        for (let i = 0; i < label.length; i++)
          if (stacked[i] !== label[i]) {
            expect(label[i]).toBe('\u00a0');
            expect(stacked[i]).toBe(' ');
            expect(label.slice(i + 1)).toMatch(/^\p{L}/u);
          }
        // A thousands separator, a no-break space before a digit, stays
        const separators = (text: string) => text.match(/\u00a0(?=\d)/g)?.length ?? 0;
        expect(separators(stacked)).toBe(separators(label));
      }),
      runs(500)
    );
  });
});
