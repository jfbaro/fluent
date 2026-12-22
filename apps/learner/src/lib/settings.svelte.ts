/** Learner preferences, persisted in the account database and applied immediately. */
import { DEFAULT_TOPIC_CHOICES, type TopicChoice } from '@fluent/shared/catalog';
import { SCHEDULER_DEFAULTS } from '@fluent/shared/fsrs-settings';
import type { SettingChange } from '@fluent/shared/progress-sync';
import { SYNCED_SETTINGS, type SyncedSetting } from '@fluent/shared/synced-settings';
import type { LocaleCode } from '@fluent/shared/release';
import type { UserDb } from './storage/db.ts';
import { APPEARANCE_KEY, pendingPrefsKey } from './storage/local-prefs.ts';
import { transactionDone } from './storage/idb.ts';
import {
  changeAt,
  chosenBeforeSync,
  queue,
  queued,
  settingChange,
  winningSettings,
  type SettingTimes
} from './progress/progress-log.ts';
import { DEFAULT_LAYOUT, readSavedLayout, type SwipeLayout } from './study/gestures.ts';
import { keptTopics } from './study/new-card-choice.ts';
import {
  assistedLanguageFor,
  ownLanguageFor,
  pickedBefore0093,
  translateLanguageFor
} from './i18n/interface-language.ts';
import {
  SPEED_CHOICES,
  DEFAULT_THINK,
  savedThinkTime,
  type Guidance,
  type ListenSpeed,
  type ThinkSeconds
} from './listen/listen-choices.ts';
import { prefersDark } from './platform/platform.ts';

export type Appearance = 'auto' | 'day' | 'night';
export type InterfaceLanguage = 'auto' | 'en' | 'pt-BR' | 'es' | 'fr';
export type ContentLanguage = 'en' | LocaleCode;

export interface Preferences {
  appearance: Appearance;
  interface: InterfaceLanguage;
  explanations: ContentLanguage;
  /**
   * What Translate shows once the learner picks it in Settings: a language, or nothing (decision 0093). Without a pick
   * it keeps the language picked last, for Translation assistance to start from (decision 0118).
   */
  translateTo: LocaleCode | 'off';
  /**
   * Translate to was picked in Settings, or Translation assistance is on. Until then Translate follows the interface
   * language: none in English (decision 0118), the learner's own language in the others (decision 0093).
   */
  translateToChosen: boolean;
  accent: 'us' | 'uk';
  speed: 1 | 0.75 | 0.5;
  /** Plays a card's expression once when it appears, and its meaning once when its back first shows (decision 0059) */
  autoPlayExpression: boolean;
  autoPlayMeaning: boolean;
  newPerDay: number;
  /** The topics new catalog cards come from, at least one (decision 0082) */
  topics: TopicChoice[];
  /** Hide card asks first until Don't ask me again; the answer follows the account to every phone (decision 0550) */
  confirmHide: boolean;
  /** Save asks before an expression goes to the editor, until Don't ask me again (decision 0184) */
  confirmShare: boolean;
  /** What each swipe did rises from its side and fades (docs/decisions/0020) */
  swipeFeedback: boolean;
  /** The rating each side carries on the study card (docs/decisions/0030, 0059) */
  gestures: SwipeLayout;
  /** Your way has been answered or skipped, so it never comes again on this phone (decision 0079) */
  choicesMade: boolean;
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
  /** Listen plays the missed expressions in a shuffled order instead of hardest first (decision 0099) */
  listenShuffle: boolean;
  /** A tap on the Listen tab opens it already playing, from where it stopped (decision 0533) */
  listenAutoPlay: boolean;
  /** Progress goes to the account on its own (decision 0114); off, only Save now sends it. Each phone's own choice. */
  autoSync: boolean;
  /** When each study setting that syncs was chosen, so the latest choice wins on every phone (decision 0115) */
  syncAt: SettingTimes;
}

const isSynced = (key: keyof Preferences): key is SyncedSetting => SYNCED_SETTINGS.includes(key as SyncedSetting);

/** Settings saved before decision 0093 have no translateToChosen: it is worked out from the language they kept */
function translateToPicked<T extends Partial<Preferences>>(saved: T): T {
  if (saved.translateToChosen !== undefined || !saved.translateTo || saved.translateTo === 'off') return saved;
  return { ...saved, translateToChosen: pickedBefore0093(saved.translateTo, navigator.languages ?? []) };
}

/**
 * Defaults. `gestures`, `topics` and `syncAt` are copied wherever DEFAULTS is spread, so they are never shared by
 * reference.
 */
const DEFAULTS: Preferences = {
  appearance: 'auto',
  interface: 'auto',
  explanations: 'en',
  translateTo: 'off',
  translateToChosen: false,
  accent: 'us',
  speed: 1,
  autoPlayExpression: false,
  autoPlayMeaning: false,
  newPerDay: SCHEDULER_DEFAULTS.newCardsPerDay,
  topics: [...DEFAULT_TOPIC_CHOICES],
  confirmHide: true,
  confirmShare: true,
  swipeFeedback: true,
  gestures: { ...DEFAULT_LAYOUT },
  choicesMade: false,
  retention: SCHEDULER_DEFAULTS.desiredRetention,
  maxInterval: SCHEDULER_DEFAULTS.maximumIntervalDays,
  bulkOnMobileData: false,
  downloadAll: false,
  shareUsage: true,
  listenThink: DEFAULT_THINK,
  listenSpeed: 1,
  listenGuidance: 'auto',
  listenIntroHeard: false,
  listenStarted: false,
  listenShuffle: false,
  listenAutoPlay: false,
  autoSync: true,
  syncAt: {}
};

const fresh = (): Preferences => ({
  ...DEFAULTS,
  gestures: { ...DEFAULT_LAYOUT },
  topics: [...DEFAULT_TOPIC_CHOICES],
  syncAt: {}
});

/** Keeps the known topics a backup or an older version saved, with General always on (decision 0451) */
function validTopics(p: Preferences): void {
  p.topics = keptTopics(p.topics);
}

/** Puts back the default of any Listen choice a backup or an older version saved in another form */
function validListen(p: Preferences): void {
  p.listenThink = savedThinkTime(p.listenThink);
  if (!SPEED_CHOICES.includes(p.listenSpeed)) p.listenSpeed = DEFAULTS.listenSpeed;
  if (!['auto', 'guided', 'minimal'].includes(p.listenGuidance)) p.listenGuidance = DEFAULTS.listenGuidance;
  if (typeof p.listenShuffle !== 'boolean') p.listenShuffle = DEFAULTS.listenShuffle;
  if (typeof p.listenAutoPlay !== 'boolean') p.listenAutoPlay = DEFAULTS.listenAutoPlay;
}

/** The page colour in each look, as in tokens.css; the browser bar and the launch screen use it */
const PAGE_DAY = '#eef0f5';
const PAGE_NIGHT = '#0b0b10';

/** Night is showing: the learner chose it, or chose Automatic while the phone is in dark mode */
export function nightShown(value: Appearance): boolean {
  return value === 'night' || (value === 'auto' && prefersDark());
}

function applyAppearance(value: Appearance): void {
  const root = document.documentElement;
  if (value === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', value);
  // Automatic keeps each look's own colour (the tags' media queries pick one as the phone changes); Day or Night
  // chosen here must win over the phone, so both tags take that colour
  const [light, dark] = document.querySelectorAll('meta[name="theme-color"]');
  light?.setAttribute('content', value === 'night' ? PAGE_NIGHT : PAGE_DAY);
  dark?.setAttribute('content', value === 'day' ? PAGE_DAY : PAGE_NIGHT);
  try {
    localStorage.setItem(APPEARANCE_KEY, value);
  } catch {
    /* storage may be unavailable; the database copy still applies on next start */
  }
}

/** Called before first paint so an explicit Day or Night choice never flashes the other theme. */
export function applyStoredAppearance(): void {
  try {
    const v = localStorage.getItem(APPEARANCE_KEY);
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
class Settings {
  prefs = $state<Preferences>(fresh());
  private db: UserDb | null = null;
  /** Writes run one after another, so an older one never lands after a newer one */
  private writes: Promise<void> = Promise.resolve();
  private revision = 0;
  /**
   * Told of each preference set to a new value. Usage statistics listen here (decision 0064), so this module never
   * imports them: Listen's choices load on demand with settings and must not pull the whole app in with them.
   */
  private changed: ((key: keyof Preferences) => void)[] = [];

  async load(db: UserDb): Promise<void> {
    this.db = db;
    const saved = await db.meta<Partial<Preferences>>('settings');
    let pending: Partial<Preferences> | null = null;
    try {
      const raw = localStorage.getItem(pendingPrefsKey(db));
      pending = raw ? (JSON.parse(raw) as Partial<Preferences>) : null;
    } catch {
      pending = null;
    }
    // Coin animations was a switch until decision 0100, tipsLeft counted the first card's tips until 0290 and
    // twoRatingsNote kept the note about 0030 until 0515: whatever an older version saved for them is left behind
    const {
      swipeGuideSeen,
      coinAnimations,
      tipsLeft,
      twoRatingsNote,
      ...stored
    }: Partial<Preferences> & {
      swipeGuideSeen?: boolean;
      coinAnimations?: boolean;
      tipsLeft?: number;
      twoRatingsNote?: string;
    } = translateToPicked({
      ...(saved ?? {}),
      ...(pending ?? {})
    });
    this.prefs = { ...DEFAULTS, ...stored, gestures: readSavedLayout(stored.gestures), syncAt: { ...stored.syncAt } };
    validListen(this.prefs);
    validTopics(this.prefs);
    applyAppearance(this.prefs.appearance);
    // A study setting chosen just before the page went away reached only the copy in localStorage: it is queued now
    const unsent = SYNCED_SETTINGS.filter((key) => {
      const at = pending?.syncAt?.[key];
      return at !== undefined && at !== saved?.syncAt?.[key];
    }).map((key) => settingChange(key, $state.snapshot(this.prefs[key]) as never, this.prefs.syncAt[key]!));
    // A setting chosen here before it followed the account, such as the answer to Hide card's question before 0550,
    // goes once with the time of a choice made long ago
    const untimed = chosenBeforeSync($state.snapshot(this.prefs));
    for (const change of untimed) this.prefs.syncAt = { ...this.prefs.syncAt, [change.key]: change.at };
    if (pending || untimed.length) await this.persist([...unsent, ...untimed]);
  }

  /** Calls `listener` with the key of each preference set to a new value */
  onChange(listener: (key: keyof Preferences) => void): void {
    this.changed.push(listener);
  }

  /**
   * Translate to, picked in Settings, or Translation assistance switched on with a language: from then on Translate
   * shows that language, or nothing (decisions 0093 and 0118)
   */
  async chooseTranslation(value: LocaleCode | 'off'): Promise<void> {
    await this.translate({ translateTo: value, translateToChosen: true });
  }

  /**
   * Translation assistance switched off (decision 0118): the pick is forgotten, so Translate follows the interface
   * language again, which in English means none. The language stays, for the next time it is switched on.
   */
  async clearTranslationChoice(): Promise<void> {
    await this.translate({ translateToChosen: false });
  }

  private async translate(choice: Partial<Pick<Preferences, 'translateTo' | 'translateToChosen'>>): Promise<void> {
    const shown = translateLanguage();
    Object.assign(this.prefs, choice);
    if (translateLanguage() !== shown) for (const listener of this.changed) listener('translateTo');
    await this.persist();
  }

  async set<K extends keyof Preferences>(key: K, value: Preferences[K]): Promise<void> {
    if (this.prefs[key] !== value) for (const listener of this.changed) listener(key);
    this.prefs[key] = value;
    if (key === 'appearance') applyAppearance(value as Appearance);
    if (!isSynced(key)) return this.persist();
    // A study setting goes to the learner's other phones with the time it was chosen (decision 0114), never before
    // the choice it replaces (R391)
    const at = changeAt(Date.now(), this.prefs.syncAt[key]);
    this.prefs.syncAt = { ...this.prefs.syncAt, [key]: at };
    await this.persist([settingChange(key, $state.snapshot(this.prefs[key]) as never, at)]);
  }

  /**
   * Study settings from the learner's other phones: each one chosen later than this phone's choice replaces it
   * (decision 0115). Returns the settings that changed. Not counted in usage statistics: chosen elsewhere.
   */
  async applySynced(db: UserDb, changes: readonly SettingChange[]): Promise<SyncedSetting[]> {
    if (this.db !== db) return [];
    const wins = winningSettings($state.snapshot(this.prefs), changes);
    if (!wins.length) return [];
    const times = { ...this.prefs.syncAt };
    for (const change of wins) {
      (this.prefs as Record<SyncedSetting, unknown>)[change.key] = Array.isArray(change.value)
        ? [...change.value]
        : change.value;
      times[change.key] = change.at;
    }
    this.prefs.syncAt = times;
    validTopics(this.prefs);
    await this.persist();
    return wins.map((change) => change.key);
  }

  /** Saves the preferences, with study settings to queue for progress sync in the same transaction */
  private persist(changes: readonly SettingChange[] = []): Promise<void> {
    const db = this.db;
    if (!db) return Promise.resolve();
    const snapshot = $state.snapshot(this.prefs);
    const revision = ++this.revision;
    const key = pendingPrefsKey(db);
    try {
      localStorage.setItem(key, JSON.stringify(snapshot));
    } catch {
      /* storage may be unavailable; the database write below still runs */
    }
    const write = this.writes.then(async () => {
      const tx = db.tx(['meta'], 'readwrite');
      tx.objectStore('meta').put(snapshot, 'settings');
      if (changes.length) queue(tx, ...changes);
      await transactionDone(tx);
      if (changes.length) queued();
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
    this.prefs = fresh();
  }
}

export const settings = new Settings();

/**
 * The learner's own language, "your language" in the copy (decision 0093): the browser's Portuguese, Spanish or
 * French, or the one chosen for the interface. Null on a phone that speaks none of them.
 */
export function ownLanguage(): LocaleCode | null {
  return ownLanguageFor(navigator.languages ?? [], settings.prefs.interface);
}

/**
 * The language Translate shows, or null when there is no Translate: the one picked in Settings; without a pick, none
 * in an English interface (decision 0118) and the learner's own language in the others (decision 0093)
 */
export function translateLanguage(): LocaleCode | null {
  return translateLanguageFor(settings.prefs, navigator.languages ?? []);
}

/** The language Translation assistance shows once switched on: the one picked last, the own one, or Portuguese (0118) */
export function assistedLanguage(): LocaleCode {
  return assistedLanguageFor(settings.prefs, navigator.languages ?? []);
}
