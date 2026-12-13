/** Learner preferences, persisted in the account database and applied immediately. */
import { SCHEDULER_DEFAULTS } from '@fluent/shared/fsrs-settings';
import type { LocaleCode } from '@fluent/shared/release';
import type { UserDb } from './db.ts';
import { DEFAULT_LAYOUT, isLayout, type GestureLayout } from './gestures.ts';
import { SPEED_CHOICES, THINK_CHOICES, type Guidance, type ListenSpeed, type ThinkSeconds } from './listen-choices.ts';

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
  /** What each swipe did rises from its side and fades (docs/decisions/0020) */
  swipeFeedback: boolean;
  swipeGuideSeen: boolean;
  /** Action of each swipe direction (docs/decisions/0012) */
  gestures: GestureLayout;
  retention: number;
  maxInterval: number;
  bulkOnMobileData: boolean;
  downloadAll: boolean;
  /** Usage statistics: counts, speed and errors uploaded about once a day (docs/decisions/0011) */
  shareUsage: boolean;
  /** Listen (decision 0046): seconds to recall each meaning, and its own playback speed */
  listenThink: ThinkSeconds;
  listenSpeed: ListenSpeed;
  /** Narration; 'auto' is Guided until the first introduction has been heard or skipped, then Minimal */
  listenGuidance: 'auto' | Guidance;
  listenIntroHeard: boolean;
  /** A Listen session has played: from then on Listen stays open even with fewer than five missed expressions */
  listenStarted: boolean;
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

/** Defaults. `gestures` is copied wherever DEFAULTS is spread, so a layout is never shared by reference. */
const DEFAULTS: Preferences = {
  appearance: 'auto',
  interface: 'auto',
  explanations: 'en',
  translateTo: 'pt-BR',
  accent: 'us',
  speed: 1,
  newPerDay: SCHEDULER_DEFAULTS.newCardsPerDay,
  confirmHide: true,
  swipeFeedback: true,
  swipeGuideSeen: false,
  gestures: { ...DEFAULT_LAYOUT },
  retention: SCHEDULER_DEFAULTS.desiredRetention,
  maxInterval: SCHEDULER_DEFAULTS.maximumIntervalDays,
  bulkOnMobileData: false,
  downloadAll: false,
  shareUsage: true,
  listenThink: 10,
  listenSpeed: 1,
  listenGuidance: 'auto',
  listenIntroHeard: false,
  listenStarted: false
};

/** Puts back the default of any Listen choice a backup or an older version saved in another form */
function validListen(p: Preferences): void {
  if (!THINK_CHOICES.includes(p.listenThink)) p.listenThink = DEFAULTS.listenThink;
  if (!SPEED_CHOICES.includes(p.listenSpeed)) p.listenSpeed = DEFAULTS.listenSpeed;
  if (!['auto', 'guided', 'minimal'].includes(p.listenGuidance)) p.listenGuidance = DEFAULTS.listenGuidance;
}

const THEME_KEY = 'fluent.appearance';

function applyAppearance(value: Appearance): void {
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

/**
 * A choice is shown at once, but IndexedDB can lose a write when the page goes away a moment later (Chrome drops
 * it on an immediate reload). So each change is first copied synchronously to a small record for this account in
 * localStorage, removed once the database has it, and applied on the next start if it is still there. It holds
 * preferences only, never learning history, and stays on the device.
 */
const PENDING_PREFIX = 'fluent.prefs.pending.';

class Settings {
  prefs = $state<Preferences>({ ...DEFAULTS, gestures: { ...DEFAULT_LAYOUT }, translateTo: deviceTranslation() });
  private db: UserDb | null = null;
  /** Writes run one after another, so an older one never lands after a newer one */
  private writes: Promise<void> = Promise.resolve();
  private revision = 0;

  private pendingKey(db: UserDb): string {
    return PENDING_PREFIX + db.db.name;
  }

  async load(db: UserDb): Promise<void> {
    this.db = db;
    const saved = await db.meta<Partial<Preferences>>('settings');
    let pending: Partial<Preferences> | null = null;
    try {
      const raw = localStorage.getItem(this.pendingKey(db));
      pending = raw ? (JSON.parse(raw) as Partial<Preferences>) : null;
    } catch {
      pending = null;
    }
    this.prefs = { ...DEFAULTS, translateTo: deviceTranslation(), ...(saved ?? {}), ...(pending ?? {}) };
    if (!isLayout(this.prefs.gestures)) this.prefs.gestures = { ...DEFAULT_LAYOUT };
    validListen(this.prefs);
    applyAppearance(this.prefs.appearance);
    if (pending) await this.persist();
  }

  async set<K extends keyof Preferences>(key: K, value: Preferences[K]): Promise<void> {
    this.prefs[key] = value;
    if (key === 'appearance') applyAppearance(value as Appearance);
    await this.persist();
  }

  private persist(): Promise<void> {
    const db = this.db;
    if (!db) return Promise.resolve();
    const snapshot = $state.snapshot(this.prefs);
    const revision = ++this.revision;
    const key = this.pendingKey(db);
    try {
      localStorage.setItem(key, JSON.stringify(snapshot));
    } catch {
      /* storage may be unavailable; the database write below still runs */
    }
    const write = this.writes.then(async () => {
      await db.setMeta('settings', snapshot);
      if (revision === this.revision) {
        try {
          localStorage.removeItem(key);
        } catch {
          /* ignore */
        }
      }
    });
    this.writes = write.catch(() => undefined);
    return write;
  }

  reset(): void {
    this.db = null;
    this.prefs = { ...DEFAULTS, gestures: { ...DEFAULT_LAYOUT }, translateTo: deviceTranslation() };
  }
}

export const settings = new Settings();
