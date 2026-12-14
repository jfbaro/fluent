/**
 * The interface languages (decision 0036) and the one a phone's own languages ask for; the learner's own language and
 * the one Translate shows (decision 0093)
 */
import type { LocaleCode } from '@fluent/shared/release';

export type InterfaceLanguage = 'en' | 'pt-BR' | 'es' | 'fr';

/** The translation Fluent has for a language code: Brazilian Portuguese for any Portuguese, and so on */
function translationFor(lang: string): LocaleCode | null {
  const l = lang.toLowerCase();
  if (l.startsWith('pt')) return 'pt-BR';
  if (l.startsWith('es')) return 'es';
  if (l.startsWith('fr')) return 'fr';
  return null;
}

/** The first of the phone's languages Fluent speaks, in its order of preference; English when none */
export function interfaceFor(languages: readonly string[]): InterfaceLanguage {
  for (const lang of languages) {
    const translation = translationFor(lang);
    if (translation) return translation;
    if (lang.toLowerCase().startsWith('en')) return 'en';
  }
  return 'en';
}

/** The first of the browser's languages that Fluent translates into, anywhere in the list; null when there is none */
export function browserTranslation(languages: readonly string[]): LocaleCode | null {
  for (const lang of languages) {
    const translation = translationFor(lang);
    if (translation) return translation;
  }
  return null;
}

/**
 * The learner's own language, the one "your language" means in Fluent's copy (decision 0093): the interface
 * language when the learner chose Portuguese, Spanish or French for it, otherwise the first of those the browser
 * lists. Null when there is none (an English or a German phone, say): Fluent then offers no translation.
 */
export function ownLanguageFor(languages: readonly string[], chosenInterface: string): LocaleCode | null {
  return translationFor(chosenInterface) ?? browserTranslation(languages);
}

/** What the settings hold about Translate to (settings.svelte.ts) */
export interface TranslateChoice {
  translateTo: LocaleCode | 'off';
  translateToChosen: boolean;
  /** The interface language chosen in Settings, or 'auto' */
  interface: string;
}

/** The language Translate shows, or null for no Translate: the one picked in Settings, else the learner's own */
export function translateLanguageFor(choice: TranslateChoice, languages: readonly string[]): LocaleCode | null {
  if (!choice.translateToChosen) return ownLanguageFor(languages, choice.interface);
  return choice.translateTo === 'off' ? null : choice.translateTo;
}

/**
 * Whether a Translate to saved before decision 0093 was picked by the learner. It always held a language then: the
 * browser's Portuguese, Spanish or French, else Portuguese. One that is still what this browser gives was not picked,
 * so it follows the learner's own language from now on, and is off where the browser speaks none of the three.
 */
export function pickedBefore0093(saved: LocaleCode, languages: readonly string[]): boolean {
  return saved !== (browserTranslation(languages) ?? 'pt-BR');
}
