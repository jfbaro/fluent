/** Learner preferences, persisted in the account database and applied immediately. */
import { TOPICS, type Topic } from '@fluent/shared/catalog';
import { SCHEDULER_DEFAULTS } from '@fluent/shared/fsrs-settings';
import type { LocaleCode } from '@fluent/shared/release';
import type { UserDb } from './db.ts';
import { DEFAULT_LAYOUT, readSavedLayout, type SwipeLayout } from './gestures.ts';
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
  /** Plays a card's expression once when it appears, and its meaning once when its back first shows (decision 0059) */
  autoPlayExpression: boolean;
  autoPlayMeaning: boolean;
  newPerDay: number;
  /** The topics new catalog cards come from, at least one (decision 0082) */
  topics: Topic[];
  confirmHide: boolean;
  /** The study card turns like a coin; off, it slides and fades (docs/decisions/0059) */
  coinAnimations: boolean;
  /** What each swipe did rises from its side and fades (docs/decisions/0020) */
  swipeFeedback: boolean;
  /** The rating each side carries on the study card (docs/decisions/0030, 0059) */
  gestures: SwipeLayout;
  /** Ratings left before the hints on the study card go away (docs/decisions/0030, 0079) */
  tipsLeft: number;
  /** Your way has been answered or skipped, so it never comes again on this phone (decision 0079) */
  choicesMade: boolean;
  /**
   * The one-time note for a learner who used the four swipes from before 0030: still to show or not, and whether
   * their left swipe was Effortless, so the note can say what left means now
   */
  twoRatingsNote: TwoRatingsNote;
  retention: number;
  maxInterval: number;
  bulkOnMobileData: boolean;
  downloadAll: boolean;
  /** Usage statistics: counts, speed and errors uploaded about once a day (docs/decisions/0011) */
  shareUsage: boolean;
  /** Listen (decision 0050): seconds to recall each meaning, and its own playback speed */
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

export type TwoRatingsNote = 'none' | 'pending' | 'pendingLeftChanged';

/** How many ratings the study card shows its hints for, and again after Show tips */
export const TIPS_SHOWN = 3;

/** Defaults. `gestures` and `topics` are copied wherever DEFAULTS is spread, so they are never shared by reference. */
const DEFAULTS: Preferences = {
  appearance: 'auto',
  interface: 'auto',
  explanations: 'en',
  translateTo: 'pt-BR',
  accent: 'us',
  speed: 1,
  autoPlayExpression: false,
  autoPlayMeaning: false,
  newPerDay: SCHEDULER_DEFAULTS.newCardsPerDay,
  topics: [...TOPICS],
  confirmHide: true,
  coinAnimations: true,
  swipeFeedback: true,
  gestures: { ...DEFAULT_LAYOUT },
  tipsLeft: TIPS_SHOWN,
  choicesMade: false,
  twoRatingsNote: 'none',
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

/** Keeps the known topics a backup or an older version saved, once each; every topic when none is left */
function validTopics(p: Preferences): void {
  const known = TOPICS.filter((topic) => Array.isArray(p.topics) && p.topics.includes(topic));
  p.topics = known.length ? known : [...TOPICS];
}

/** Puts back the default of any Listen choice a backup or an older version saved in another form */
function validListen(p: Preferences): void {
  if (!THINK_CHOICES.includes(p.listenThink)) p.listenThink = DEFAULTS.listenThink;
  if (!SPEED_CHOICES.includes(p.listenSpeed)) p.listenSpeed = DEFAULTS.listenSpeed;
  if (!['auto', 'guided', 'minimal'].includes(p.listenGuidance)) p.listenGuidance = DEFAULTS.listenGuidance;
}

const THEME_KEY = 'fluent.appearance';

/** Night is showing: the learner chose it, or chose Automatic while the phone is in dark mode */
export function nightShown(value: Appearance): boolean {
  return value === 'night' || (value === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
}

function applyAppearance(value: Appearance): void {
  const root = document.documentElement;
  if (value === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', value);
  const pageColor = nightShown(value) ? '#0b0b10' : '#eef0f5';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', pageColor);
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
  prefs = $state<Preferences>({
    ...DEFAULTS,
    gestures: { ...DEFAULT_LAYOUT },
    topics: [...TOPICS],
    translateTo: deviceTranslation()
  });
  private db: UserDb | null = null;
  /** Writes run one after another, so an older one never lands after a newer one */
  private writes: Promise<void> = Promise.resolve();
  private revision = 0;
  /**
   * Told of each preference set to a new value. Usage statistics listen here (decision 0064), so this module never
   * imports them: Listen's choices load on demand with settings and must not pull the whole app in with them.
   */
  private changed: ((key: keyof Preferences) => void)[] = [];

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
    const { swipeGuideSeen, ...stored }: Partial<Preferences> & { swipeGuideSeen?: boolean } = {
      ...(saved ?? {}),
      ...(pending ?? {})
    };
    const swipes = readSavedLayout(stored.gestures);
    this.prefs = { ...DEFAULTS, translateTo: deviceTranslation(), ...stored, gestures: swipes.layout };
    // Learners who studied with the four swipes from before 0030 hear once what changed (0030).
    const upgraded = swipes.fourWay && swipeGuideSeen !== false;
    if (upgraded) this.prefs.twoRatingsNote = swipes.leftWasEffortless ? 'pendingLeftChanged' : 'pending';
    validListen(this.prefs);
    validTopics(this.prefs);
    applyAppearance(this.prefs.appearance);
    if (pending || swipes.fourWay) await this.persist();
  }

  /** Calls `listener` with the key of each preference set to a new value */
  onChange(listener: (key: keyof Preferences) => void): void {
    this.changed.push(listener);
  }

  async set<K extends keyof Preferences>(key: K, value: Preferences[K]): Promise<void> {
    if (this.prefs[key] !== value) for (const listener of this.changed) listener(key);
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
    this.prefs = {
      ...DEFAULTS,
      gestures: { ...DEFAULT_LAYOUT },
      topics: [...TOPICS],
      translateTo: deviceTranslation()
    };
  }
}

export const settings = new Settings();
