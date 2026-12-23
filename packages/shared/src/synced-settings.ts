/**
 * The settings that follow the learner to every phone (decisions 0114, 0550 and 0551). A module of its own, so the
 * learner's first screen reads this list without loading the format and its checks (progress-sync.ts), which only the
 * Worker and the sync code loaded after the first card use.
 */
import { DEFAULT_TOPIC_CHOICES, type TopicChoice } from './catalog.ts';
import { SCHEDULER_DEFAULTS } from './fsrs-settings.ts';
import { DEFAULT_LAYOUT, type SwipeLayout } from './swipe-layout.ts';

/** The accents a card can play in (UK is parked until its recordings are published, decision 0105) */
export const ACCENTS = ['us', 'uk'] as const;
export type Accent = (typeof ACCENTS)[number];
/** The playback speeds offered on cards and in Listen, with the pitch kept */
export const SPEED_CHOICES = [0.5, 0.75, 1] as const;
export type PlaybackSpeed = (typeof SPEED_CHOICES)[number];
/** Seconds Listen leaves to recall a meaning before it plays (decision 0050) */
export const THINK_CHOICES = [2, 5, 10] as const;
export type ThinkSeconds = (typeof THINK_CHOICES)[number];
/** Listen's narration; Automatic is Guided until the first introduction has been heard on the phone, then Minimal */
export const GUIDANCE_CHOICES = ['auto', 'guided', 'minimal'] as const;
export type Guidance = Exclude<(typeof GUIDANCE_CHOICES)[number], 'auto'>;

/**
 * Every choice on Settings › Study, Pronunciation and Listen: the study settings that shape every phone's plan and
 * schedule, whether Hide card asks first, how cards sound and swipe, and how Listen plays. Explanations and everything
 * under This phone stay on each phone.
 */
export interface SyncedSettings {
  /** New catalog cards a day (decision 0065) */
  newPerDay: number;
  /** The topics new catalog cards come from, at least one (decision 0082) */
  topics: TopicChoice[];
  retention: number;
  /** Days */
  maxInterval: number;
  /** Hide card asks first until Don't ask me again (decision 0550) */
  confirmHide: boolean;
  accent: Accent;
  speed: PlaybackSpeed;
  /** Plays a card's expression once when it appears, and its meaning once when its back first shows (decision 0059) */
  autoPlayExpression: boolean;
  autoPlayMeaning: boolean;
  /** What each swipe did rises from its side and fades (decision 0020) */
  swipeFeedback: boolean;
  /** The action each swipe carries on the study card (decision 0130) */
  gestures: SwipeLayout;
  /** Listen (decision 0050): seconds to recall each meaning, and its own playback speed */
  listenThink: ThinkSeconds;
  listenSpeed: PlaybackSpeed;
  listenGuidance: 'auto' | Guidance;
  /** Listen plays the missed expressions in a shuffled order instead of hardest first (decision 0099) */
  listenShuffle: boolean;
  /** A tap on the Listen tab opens it already playing, from where it stopped (decision 0533) */
  listenAutoPlay: boolean;
}
export type SyncedSetting = keyof SyncedSettings;

/** What each setting is until the learner chooses: a phone that never chose takes any other phone's choice */
export const SYNCED_DEFAULTS: Readonly<SyncedSettings> = {
  newPerDay: SCHEDULER_DEFAULTS.newCardsPerDay,
  topics: DEFAULT_TOPIC_CHOICES as TopicChoice[],
  retention: SCHEDULER_DEFAULTS.desiredRetention,
  maxInterval: SCHEDULER_DEFAULTS.maximumIntervalDays,
  confirmHide: true,
  accent: 'us',
  speed: 1,
  autoPlayExpression: false,
  autoPlayMeaning: false,
  swipeFeedback: true,
  gestures: DEFAULT_LAYOUT,
  listenThink: 5,
  listenSpeed: 1,
  listenGuidance: 'auto',
  listenShuffle: false,
  listenAutoPlay: false
};

/** In the order they came to follow the account */
export const SYNCED_SETTINGS = Object.keys(SYNCED_DEFAULTS) as readonly SyncedSetting[];
