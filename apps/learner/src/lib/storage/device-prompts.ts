/**
 * Device-level prompt state, kept in localStorage because it belongs to the phone, not to an account:
 * the Add to Home Screen note, the invitation to share Fluent and the passkey question are answered once per phone, and
 * the reminder choice belongs to the phone's push subscription.
 */
import { readLocal, writeLocal } from './local-record.ts';

export interface PromptState {
  /** Epoch ms before which the Add to Home Screen note stays hidden */
  installSnoozedUntil: number;
  /**
   * Times the learner chose Not now or closed the browser's own install prompt; after three the note no longer
   * appears (Settings still offers it)
   */
  installSnoozes: number;
  /**
   * Fluent was installed from this browser, or opened from the Home Screen with its storage (Android), so a browser
   * tab offers no install until the browser offers its prompt again, which it does only while Fluent is not installed
   */
  installed: boolean;
  /** The first open from the Home Screen with this storage was counted (`install.opened`) */
  openedInstalled: boolean;
  /** How often this phone is reminded, while it has a push subscription */
  reminders: 'off' | 'daily' | 'weekly' | 'monthly';
  /** The invitation to share Fluent was shown; it never shows again on this phone (Settings keeps the row) */
  shareInvited: boolean;
  /** The gesture demonstration has played, or was stopped, on this phone; Show the gestures plays it again (0290) */
  gestureDemoShown: boolean;
  /** The line on where Translation assistance is was shown on a round summary; it never shows again here (0538) */
  assistanceNoted: boolean;
  /** The question after a sign-in, whether to use a passkey next time, was answered on this phone (0537) */
  passkeyAsked: boolean;
}

const KEY = 'fluent.prompts';
const EMPTY: PromptState = {
  installSnoozedUntil: 0,
  installSnoozes: 0,
  installed: false,
  openedInstalled: false,
  reminders: 'off',
  shareInvited: false,
  gestureDemoShown: false,
  assistanceNoted: false,
  passkeyAsked: false
};

export function readPrompts(): PromptState {
  return { ...EMPTY, ...readLocal<Partial<PromptState>>(KEY) };
}

/** Private browsing without storage keeps nothing: the prompt simply shows again next time */
export function writePrompts(change: Partial<PromptState>): PromptState {
  const next = { ...readPrompts(), ...change };
  writeLocal(KEY, next);
  return next;
}
