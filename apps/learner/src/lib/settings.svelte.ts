/** Learner preferences, persisted in the account database and applied immediately. */
import { SCHEDULER_DEFAULTS } from '@fluent/shared/fsrs-settings';
import type { LocaleCode } from '@fluent/shared/release';
import type { UserDb } from './db.ts';

export type Appearance = 'auto' | 'day' | 'night';
export type InterfaceLanguage = 'auto' | 'en' | 'pt-BR' | 'es' | 'fr';
export type ContentLanguage = 'en' | LocaleCode;

export interface Preferences {
  appearance: Appearance;
  interface: InterfaceLanguage;
  explanations: ContentLanguage;
  translateTo: LocaleCode;
  accent: 'us' | 'uk';
  speed: 1 | 0.75 | 0.5;
  newPerDay: number;
  confirmHide: boolean;
  swipeGuideSeen: boolean;
  retention: number;
  maxInterval: number;
  bulkOnMobileData: boolean;
  downloadAll: boolean;
}

function deviceTranslation(): LocaleCode {
  for (const lang of navigator.languages ?? []) {
    const l = lang.toLowerCase();
    if (l.startsWith('pt')) return 'pt-BR';
    if (l.startsWith('es')) return 'es';
    if (l.startsWith('fr')) return 'fr';
  }
  return 'pt-BR';
}

export const DEFAULTS: Preferences = {
  appearance: 'auto',
  interface: 'auto',
  explanations: 'en',
  translateTo: 'pt-BR',
  accent: 'us',
  speed: 1,
  newPerDay: SCHEDULER_DEFAULTS.newCardsPerDay,
  confirmHide: true,
  swipeGuideSeen: false,
  retention: SCHEDULER_DEFAULTS.desiredRetention,
  maxInterval: SCHEDULER_DEFAULTS.maximumIntervalDays,
  bulkOnMobileData: false,
  downloadAll: false
};

const THEME_KEY = 'fluent.appearance';

export function applyAppearance(value: Appearance): void {
  const root = document.documentElement;
  if (value === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', value);
  const night = value === 'night' || (value === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', night ? '#0b0b10' : '#eef0f5');
  try {
    localStorage.setItem(THEME_KEY, value);
  } catch {
    /* storage may be unavailable; the database copy still applies on next start */
  }
}

/** Called before first paint so an explicit Day or Night choice never flashes the other theme. */
export function applyStoredAppearance(): void {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'day' || v === 'night' || v === 'auto') applyAppearance(v);
  } catch {
    /* ignore */
  }
}

class Settings {
  prefs = $state<Preferences>({ ...DEFAULTS, translateTo: deviceTranslation() });
  private db: UserDb | null = null;

  async load(db: UserDb): Promise<void> {
    this.db = db;
    const saved = await db.meta<Partial<Preferences>>('settings');
    this.prefs = { ...DEFAULTS, translateTo: deviceTranslation(), ...(saved ?? {}) };
    applyAppearance(this.prefs.appearance);
  }

  async set<K extends keyof Preferences>(key: K, value: Preferences[K]): Promise<void> {
    this.prefs[key] = value;
    if (key === 'appearance') applyAppearance(value as Appearance);
    await this.db?.setMeta('settings', $state.snapshot(this.prefs));
  }

  reset(): void {
    this.db = null;
    this.prefs = { ...DEFAULTS, translateTo: deviceTranslation() };
  }
}

export const settings = new Settings();
