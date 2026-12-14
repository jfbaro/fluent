/** Which phone and browser the learner app runs in, read once per call and never sent with any card or text. */
import type { Platform } from '@fluent/shared/usage';

export function platform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

/**
 * How a phone's browser adds a page to the Home Screen when it offers no one-step prompt (decisions 0074, 0088):
 * - `more-menu`: Safari 26 or later, Share under ⋯ at the bottom right in the default Compact tabs layout;
 * - `toolbar`: earlier Safari, Share in the middle of the toolbar at the bottom;
 * - `other-browser`: Chrome, Firefox, Edge and others on an iPhone, or an iPad, where Share sits elsewhere and no
 *   arrow is drawn;
 * - `in-app`: a page opened inside Instagram, Facebook and the like on an iPhone, which cannot add it; Safari must
 *   open it first;
 * - `android-menu`: an Android browser without Chrome's prompt (Firefox, Samsung Internet, or Chrome once it holds
 *   the prompt back): its own menu, ⋮ or ☰, then Add to Home screen or Install;
 * - `android-in-app`: a page opened inside an app on Android, which must open it in a browser first.
 */
export type HomeScreenPath = 'more-menu' | 'toolbar' | 'other-browser' | 'in-app' | 'android-menu' | 'android-in-app';

/** Apps that open links inside themselves and name themselves in the user agent */
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|TikTok|musical_ly|Snapchat|Line\//;

/**
 * Safari 26 reports iOS 18.6 whatever the system is, so its own `Version/` is what tells the layouts apart. Other
 * browsers name themselves (`CriOS`, `FxiOS`, `EdgiOS`); apps that open links inside themselves leave out `Safari/`
 * or name the app. On Android, a page inside an app runs in a WebView, which says `wv`.
 */
export function homeScreenPath(ua: string = navigator.userAgent): HomeScreenPath {
  if (/Android/.test(ua)) return IN_APP.test(ua) || /; wv\)/.test(ua) ? 'android-in-app' : 'android-menu';
  if (!/iPhone|iPod/.test(ua)) return 'other-browser';
  if (!/ Safari\//.test(ua) || IN_APP.test(ua)) return 'in-app';
  if (/(CriOS|FxiOS|EdgiOS|OPiOS|OPT|GSA|DuckDuckGo)\//.test(ua)) return 'other-browser';
  const version = /Version\/(\d+)/.exec(ua);
  if (!version) return 'other-browser';
  return Number(version[1]) >= 26 ? 'more-menu' : 'toolbar';
}

/** Opened from the home screen rather than in a browser tab */
export function standalone(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** The learner asked the system for less motion (Reduce Motion on iPhone, Remove animations on Android) */
export function prefersReducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A computer with a mouse and a wide window, where the learner app shows a note to open it on a phone */
export const DESKTOP_QUERY = '(hover: hover) and (pointer: fine) and (min-width: 700px)';

/**
 * Device-level prompt state, kept in localStorage because it belongs to the phone, not to an account:
 * the Add to Home Screen note, the reminder offer and the invitation to share Fluent are answered once per phone.
 */
export interface PromptState {
  /** Epoch ms before which the Add to Home Screen note stays hidden */
  installSnoozedUntil: number;
  /** Times the learner chose Not now; after three the note no longer appears (Settings still offers it) */
  installSnoozes: number;
  /** The reminder offer after a finished session was answered, either way */
  remindersAsked: boolean;
  /** How often this phone is reminded, while it has a push subscription */
  reminders: 'off' | 'daily' | 'weekly' | 'monthly';
  /** The invitation to share Fluent was shown; it never shows again on this phone (Settings keeps the row) */
  shareInvited: boolean;
}

const KEY = 'fluent.prompts';
const EMPTY: PromptState = {
  installSnoozedUntil: 0,
  installSnoozes: 0,
  remindersAsked: false,
  reminders: 'off',
  shareInvited: false
};

export function readPrompts(): PromptState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PromptState>;
    return { ...EMPTY, ...raw };
  } catch {
    return { ...EMPTY };
  }
}

export function writePrompts(change: Partial<PromptState>): PromptState {
  const next = { ...readPrompts(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private browsing without storage: the prompt simply shows again next time */
  }
  return next;
}
