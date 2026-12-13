import { describe, expect, it } from 'vitest';
import { languageNameIn } from './languages.ts';

describe('languageNameIn', () => {
  it('names a language in the language asked for', () => {
    expect(languageNameIn('pt-BR', 'en')).toBe('Brazilian Portuguese');
    expect(languageNameIn('es', 'en')).toBe('Spanish');
  });

  it('gives nothing for a code the browser cannot read, so the caller can fall back', () => {
    expect(languageNameIn('not a code', 'en')).toBeUndefined();
  });
});
