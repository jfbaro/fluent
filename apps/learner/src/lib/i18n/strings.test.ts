import { describe, expect, it } from 'vitest';
import es from './strings-es.ts';
import fr from './strings-fr.ts';
import ptBR from './strings-pt-br.ts';
import { en, type Dictionary } from './strings.ts';

const LANGUAGES: Record<string, Dictionary> = { 'pt-BR': ptBR, es, fr };
const SAME_IN_EVERY_LANGUAGE = new Set(['appName']);
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('interface strings', () => {
  for (const [code, dictionary] of Object.entries(LANGUAGES)) {
    it(`${code} translates every English string with the same placeholders`, () => {
      for (const [key, english] of Object.entries(en)) {
        if (SAME_IN_EVERY_LANGUAGE.has(key)) continue;
        const text = dictionary[key as keyof typeof en];
        expect(text, key).toBeTypeOf('string');
        expect(placeholders(text!), key).toEqual(placeholders(english));
      }
      expect(Object.keys(dictionary).filter((k) => !(k in en))).toEqual([]);
    });
  }

  it('keeps French punctuation with its word: a no-break space before : ; ? ! » and after «', () => {
    for (const [key, text] of Object.entries(fr)) expect(text, key).not.toMatch(/ [:;?!»]|« /);
  });

  it('keeps a dot between facts on the line of the fact before it, in every language', () => {
    for (const dictionary of [en, ...Object.values(LANGUAGES)]) {
      for (const [key, text] of Object.entries(dictionary)) expect(text, key).not.toMatch(/ ·/);
    }
  });

  it('keeps a number with its unit, so "Next card in 1 min" never ends a line with "1" (R41)', () => {
    for (const [code, dictionary] of Object.entries({ en, ...LANGUAGES }))
      for (const [key, text] of Object.entries(dictionary))
        expect(text, `${code} ${key}`).not.toMatch(/\} (min|s|days|dias|días|jours)\b/);
  });

  it('keeps Listen’s "1 of 5" in one piece, so it never breaks across two lines (R42)', () => {
    // Since the Listen tab (decision 0084) the count is on Listen's locked screen, no longer in Study's menu
    for (const [code, dictionary] of Object.entries({ en, ...LANGUAGES })) {
      expect(dictionary.listenLockedProgress, code).toMatch(/\{n\}(\u00a0\p{L}+)+\u00a05/u);
    }
  });

  it('uses no em dashes in any language', () => {
    for (const dictionary of [en, ...Object.values(LANGUAGES)]) {
      for (const [key, text] of Object.entries(dictionary)) expect(text, key).not.toContain('—');
    }
  });
});
