/** Which phone and browser the learner app runs in, read once per call and never sent with any card or text. */
import type { Platform } from '@fluent/shared/usage';

export function platform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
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
