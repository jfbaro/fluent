import { describe, expect, it } from 'vitest';
import {
  browserTranslation,
  interfaceFor,
  ownLanguageFor,
  pickedBefore0093,
  translateLanguageFor
} from './interface-language.ts';

describe('the interface language', () => {
  it('is the first of the phone’s languages Fluent speaks, English when none', () => {
    expect(interfaceFor(['pt-PT'])).toBe('pt-BR');
    expect(interfaceFor(['es-MX', 'en-US'])).toBe('es');
    expect(interfaceFor(['fr-CA'])).toBe('fr');
    expect(interfaceFor(['en-US', 'pt-BR'])).toBe('en');
    expect(interfaceFor(['de-DE', 'fr-FR'])).toBe('fr');
    expect(interfaceFor(['ja-JP'])).toBe('en');
    expect(interfaceFor([])).toBe('en');
  });
});

describe('the learner’s own language (decision 0093)', () => {
  it('is the browser’s Portuguese, Spanish or French, whatever the region', () => {
    expect(browserTranslation(['pt-PT'])).toBe('pt-BR');
    expect(browserTranslation(['es-419'])).toBe('es');
    expect(browserTranslation(['fr-CA'])).toBe('fr');
    expect(ownLanguageFor(['pt-BR', 'pt', 'en-US'], 'auto')).toBe('pt-BR');
  });

  it('is found after English in a list such as Chrome’s, where the learner added a second language', () => {
    expect(ownLanguageFor(['en-US', 'en', 'pt-BR'], 'auto')).toBe('pt-BR');
  });

  it('is none on a browser that speaks only English, or languages Fluent has no translation for', () => {
    expect(ownLanguageFor(['en-US'], 'auto')).toBeNull();
    expect(ownLanguageFor(['en-GB', 'de-DE'], 'auto')).toBeNull();
    expect(ownLanguageFor([], 'auto')).toBeNull();
  });

  it('is the interface language the learner chose in Settings, when it is Portuguese, Spanish or French', () => {
    expect(ownLanguageFor(['en-US'], 'pt-BR')).toBe('pt-BR');
    expect(ownLanguageFor(['pt-BR'], 'es')).toBe('es');
    // An English interface on a Brazilian phone, to read more English: the browser still says Portuguese
    expect(ownLanguageFor(['pt-BR'], 'en')).toBe('pt-BR');
  });
});

describe('the language Translate shows (decision 0093)', () => {
  const choice = (translateTo: 'pt-BR' | 'es' | 'fr' | 'off', translateToChosen: boolean, iface = 'auto') => ({
    translateTo,
    translateToChosen,
    interface: iface
  });

  it('follows the learner’s own language until one is picked in Settings', () => {
    expect(translateLanguageFor(choice('off', false), ['es-MX'])).toBe('es');
    expect(translateLanguageFor(choice('off', false), ['en-US'])).toBeNull();
    expect(translateLanguageFor(choice('pt-BR', false), ['en-US'])).toBeNull();
  });

  it('is the one picked in Settings, or none, whatever the browser speaks', () => {
    expect(translateLanguageFor(choice('pt-BR', true), ['en-US'])).toBe('pt-BR');
    expect(translateLanguageFor(choice('fr', true), ['pt-BR'])).toBe('fr');
    expect(translateLanguageFor(choice('off', true), ['pt-BR'])).toBeNull();
  });
});

describe('a Translate to saved before decision 0093', () => {
  it('was not picked when it is what the browser gave then: its language, else Portuguese', () => {
    expect(pickedBefore0093('pt-BR', ['pt-BR'])).toBe(false);
    expect(pickedBefore0093('es', ['en-US', 'es-ES'])).toBe(false);
    // Portuguese on an English or a German browser came from the old fallback, not from the learner
    expect(pickedBefore0093('pt-BR', ['en-US'])).toBe(false);
    expect(pickedBefore0093('pt-BR', ['de-DE'])).toBe(false);
  });

  it('was picked when it differs from what the browser gave', () => {
    expect(pickedBefore0093('es', ['pt-BR'])).toBe(true);
    expect(pickedBefore0093('fr', ['en-US'])).toBe(true);
  });
});
