import { describe, expect, it } from 'vitest';
import {
  assistanceHintDue,
  assistedChoices,
  assistedLanguageFor,
  browserTranslation,
  interfaceFor,
  interfaceOf,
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

  it('is the one chosen in Settings, and the phone’s while the choice is Automatic', () => {
    expect(interfaceOf('en', ['pt-BR'])).toBe('en');
    expect(interfaceOf('es', ['en-US'])).toBe('es');
    expect(interfaceOf('auto', ['pt-BR'])).toBe('pt-BR');
    expect(interfaceOf('auto', ['en-US', 'pt-BR'])).toBe('en');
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

describe('the language Translate shows (decisions 0093 and 0118)', () => {
  const choice = (translateTo: 'pt-BR' | 'es' | 'fr' | 'off', translateToChosen: boolean, iface = 'auto') => ({
    translateTo,
    translateToChosen,
    interface: iface
  });

  it('follows the learner’s own language until one is picked in Settings, in Portuguese, Spanish or French', () => {
    expect(translateLanguageFor(choice('off', false), ['es-MX'])).toBe('es');
    expect(translateLanguageFor(choice('off', false), ['fr-FR', 'en-US'])).toBe('fr');
    expect(translateLanguageFor(choice('off', false, 'pt-BR'), ['en-US'])).toBe('pt-BR');
  });

  it('is none in English until Translation assistance is switched on, whatever else the browser speaks (0118)', () => {
    expect(translateLanguageFor(choice('off', false), ['en-US'])).toBeNull();
    expect(translateLanguageFor(choice('pt-BR', false), ['en-US'])).toBeNull();
    // Chrome lists the language the learner added after English; an English interface still starts without Translate
    expect(translateLanguageFor(choice('pt-BR', false), ['en-US', 'en', 'pt-BR'])).toBeNull();
    // English chosen on a Brazilian phone, to read more English
    expect(translateLanguageFor(choice('pt-BR', false, 'en'), ['pt-BR'])).toBeNull();
  });

  it('is the one picked in Settings, or none, whatever the browser speaks', () => {
    expect(translateLanguageFor(choice('pt-BR', true), ['en-US'])).toBe('pt-BR');
    expect(translateLanguageFor(choice('es', true, 'en'), ['pt-BR'])).toBe('es');
    expect(translateLanguageFor(choice('fr', true), ['pt-BR'])).toBe('fr');
    expect(translateLanguageFor(choice('off', true), ['pt-BR'])).toBeNull();
  });
});

describe('Translation assistance in English (decision 0118)', () => {
  const choice = (translateTo: 'pt-BR' | 'es' | 'fr' | 'off', iface = 'en') => ({
    translateTo,
    translateToChosen: false,
    interface: iface
  });

  it('starts with the language picked last, then the learner’s own, then Portuguese', () => {
    expect(assistedLanguageFor(choice('es'), ['pt-BR'])).toBe('es');
    expect(assistedLanguageFor(choice('off'), ['en-US', 'es-419'])).toBe('es');
    expect(assistedLanguageFor(choice('off'), ['en-US'])).toBe('pt-BR');
  });

  it('offers only Portuguese and Spanish: French picked before gives way to the learner’s own or Portuguese', () => {
    expect(assistedLanguageFor(choice('fr'), ['fr-FR', 'es-ES'])).toBe('es');
    expect(assistedLanguageFor(choice('fr'), ['fr-FR'])).toBe('pt-BR');
  });

  it('lists Portuguese and Spanish, and a language picked before that it does not offer, so the pick shows', () => {
    expect(assistedChoices(null)).toEqual(['pt-BR', 'es']);
    expect(assistedChoices('es')).toEqual(['pt-BR', 'es']);
    expect(assistedChoices('fr')).toEqual(['pt-BR', 'es', 'fr']);
  });
});

describe('the pointer to Translation assistance (decision 0538)', () => {
  const choice = (translateTo: 'pt-BR' | 'es' | 'fr' | 'off') => ({
    translateTo,
    translateToChosen: false,
    interface: 'auto'
  });

  it('is for an English interface with assistance off, on a phone that lists Portuguese or Spanish', () => {
    expect(assistanceHintDue(choice('off'), ['en-US', 'pt-BR'])).toBe(true);
    expect(assistanceHintDue(choice('off'), ['en-GB', 'de-DE', 'es-MX'])).toBe(true);
    expect(assistanceHintDue({ ...choice('off'), interface: 'en' }, ['pt-BR'])).toBe(true);
  });

  it('is not for a phone that lists none of the languages assistance offers', () => {
    expect(assistanceHintDue(choice('off'), ['en-US'])).toBe(false);
    expect(assistanceHintDue(choice('off'), ['en-US', 'de-DE'])).toBe(false);
    expect(assistanceHintDue(choice('off'), ['en-US', 'fr-FR'])).toBe(false);
  });

  it('is not for a learner who turned assistance on, or for an interface with Translate on every card already', () => {
    expect(assistanceHintDue({ ...choice('pt-BR'), translateToChosen: true }, ['en-US', 'pt-BR'])).toBe(false);
    expect(assistanceHintDue(choice('off'), ['pt-BR', 'en-US'])).toBe(false);
    expect(assistanceHintDue({ ...choice('off'), interface: 'es' }, ['en-US', 'es-ES'])).toBe(false);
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
