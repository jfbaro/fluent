/**
 * The interface language (decisions 0036 and 0083): loads only the chosen language's copy, gives `t()` and the
 * number, date and language-name formats in that language.
 */
import { languageNameIn } from '@fluent/shared/languages';
import { en, readDictionary, stringKey, type Dictionary, type StringKey } from './strings.ts';
import type { PersonalStatus } from '../storage/db.ts';
import { interfaceOf, type InterfaceLanguage } from './interface-language.ts';
import { settings } from '../settings.svelte.ts';
import { MINUTE_MS, HOUR_MS, DAY_MS } from '@fluent/shared/time';

/** Each language but English is a module of its own, so a phone downloads and reads only its own (decision 0083) */
function importCopy(lang: Exclude<InterfaceLanguage, 'en'>): Promise<{ default: Dictionary | string[] }> {
  switch (lang) {
    case 'pt-BR':
      return import('./strings-pt-br.ts');
    case 'es':
      return import('./strings-es.ts');
    case 'fr':
      return import('./strings-fr.ts');
  }
}

/** The copy loaded so far. A language that arrives replaces the record, so every t() reads again. */
let loaded = $state.raw<Partial<Record<InterfaceLanguage, Dictionary>>>({ en });
/** The language last ready, still shown for the moment a newly chosen one takes to load */
let shown: InterfaceLanguage = 'en';
const loading = new Map<InterfaceLanguage, Promise<void>>();

/**
 * Loads the copy of the interface language. Fluent waits for it before its first screen, so nothing shows in English
 * first; a language chosen later replaces the old one as soon as it has loaded. The modules are part of the release,
 * so this works offline. Copy that cannot load leaves English on screen, never an error.
 */
export function prepareInterface(lang: InterfaceLanguage = uiLanguage()): Promise<void> {
  if (lang === 'en' || loaded[lang]) {
    shown = lang;
    return Promise.resolve();
  }
  let pending = loading.get(lang);
  if (!pending) {
    pending = importCopy(lang).then(
      (module) => {
        shown = lang;
        loaded = { ...loaded, [lang]: readDictionary(module.default) };
      },
      (err: unknown) => {
        loading.delete(lang);
        console.warn('Interface copy did not load:', lang, err);
      }
    );
    loading.set(lang, pending);
  }
  return pending;
}

export const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  'pt-BR': 'Português',
  es: 'Español',
  fr: 'Français'
};

/**
 * A language's name in the interface language, as it reads inside a sentence ("Brazilian Portuguese", "portugais
 * (Brésil)"). Portuguese, Spanish and French write language names in lower case, but Safari gives them capitalised,
 * as for a menu ("Francês"), so their first letter is lowered (R92). English keeps its capital.
 */
export function languageName(code: string): string {
  const ui = uiLanguage();
  const name = languageNameIn(code, ui) ?? LANGUAGE_NAMES[code] ?? code;
  return ui === 'en' ? name : name.charAt(0).toLocaleLowerCase(ui) + name.slice(1);
}

export function uiLanguage(): InterfaceLanguage {
  return interfaceOf(settings.prefs.interface, navigator.languages ?? []);
}

/** Translate a key with {placeholders}. Reactive: reads settings.prefs.interface. */
export function t(label: StringKey, params?: Record<string, string | number>): string {
  const key = stringKey(label);
  let text = (loaded[uiLanguage()] ?? loaded[shown])?.[key] ?? en[key];
  if (params) for (const [k, v] of Object.entries(params)) text = text.replaceAll(`{${k}}`, String(v));
  return text;
}

/** A number written the way the interface language writes it (36,500 in English, 36.500 in Portuguese) */
export function formatNumber(n: number): string {
  return new Intl.NumberFormat(uiLanguage()).format(n);
}

/** A playback speed as the interface language writes it: 0.75× in English, 0,75× in Portuguese */
export function formatSpeed(rate: number): string {
  return `${formatNumber(rate)}×`;
}

/** A size in megabytes; a few kilobytes read 0.1 MB rather than 0 MB, which would say there is nothing */
export function formatBytes(bytes: number): string {
  const lang = uiLanguage();
  const mb = bytes > 0 ? Math.max(0.1, bytes / 1_000_000) : 0;
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: mb < 10 ? 1 : 0 });
  // A size never wraps between its number and its unit
  return `${fmt.format(mb)}\u00a0MB`;
}

/** A length of time in whole minutes, or hours and minutes from an hour on; a moment of study reads 1 min, not 0 */
export function formatDuration(ms: number): string {
  const minutes = ms > 0 ? Math.max(1, Math.round(ms / MINUTE_MS)) : 0;
  if (minutes < 60) return t('minutes', { n: minutes });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? t('hoursMinutes', { h, m }) : t('hours', { n: h });
}

/** Today labels the clock from 0 to 23. A fixed offset keeps a clock change from shifting the labels. */
export function dateFormatter(hourly = false): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(
    uiLanguage(),
    hourly ? { hour: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', year: 'numeric' }
  );
}

export function formatDate(ms: number): string {
  return dateFormatter().format(ms);
}

/** A moment the learner may look back on (Last synced): the time alone today, the day before it on other days */
export function formatMoment(ms: number, now = Date.now()): string {
  const at = new Date(ms);
  const today = new Date(now);
  const time: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  if (at.toDateString() === today.toDateString()) return new Intl.DateTimeFormat(uiLanguage(), time).format(ms);
  const year = at.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' as const };
  return new Intl.DateTimeFormat(uiLanguage(), { month: 'short', day: 'numeric', ...year, ...time }).format(ms);
}

/** The days a chart covers, in the interface language: "Nov 16 – Dec 15", "16 de nov. – 15 de dez." (decision 0191) */
export function formatDayRange(from: number, to: number): string {
  return new Intl.DateTimeFormat(uiLanguage(), { month: 'short', day: 'numeric' }).formatRange(from, to);
}

export function weekdayShort(date: Date): string {
  return new Intl.DateTimeFormat(uiLanguage(), { weekday: 'short' }).format(date).replace('.', '');
}

/** Human description of a future time relative to now: later today, tomorrow, in N days. */
export function when(target: number, now = Date.now()): string {
  const diff = target - now;
  if (diff <= MINUTE_MS) return t('whenNow');
  if (diff < HOUR_MS) return t('whenInMinutes', { n: Math.ceil(diff / MINUTE_MS) });
  const a = new Date(now);
  const b = new Date(target);
  const days = Math.round(
    (new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() -
      new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) /
      DAY_MS
  );
  if (days <= 0) return t('whenToday');
  if (days === 1) return t('whenTomorrow');
  return t('whenInDays', { n: days });
}

const PERSONAL_STATUS: Record<PersonalStatus, StringKey> = {
  private: 'statusPrivate',
  queued: 'statusQueued',
  with_editor: 'statusWithEditor',
  accepted: 'statusAccepted',
  rejected: 'statusRejected',
  withdrawn: 'statusWithdrawn'
};

/** Where a personal expression stands: kept private, waiting to send, or with the editor and after */
export function personalStatus(status: PersonalStatus): string {
  return t(PERSONAL_STATUS[status]);
}
