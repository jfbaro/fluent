/**
 * Listen's three choices (decision 0050), shared by its screens and Settings. Kept apart from the narration script
 * so the app's first download carries only these few names, not Listen itself. The values on offer are with the
 * settings that follow the account (decision 0551).
 */
import { SYNCED_DEFAULTS, THINK_CHOICES, type Guidance, type ThinkSeconds } from '@fluent/shared/synced-settings';

export {
  SPEED_CHOICES,
  THINK_CHOICES,
  type Guidance,
  type PlaybackSpeed as ListenSpeed,
  type ThinkSeconds
} from '@fluent/shared/synced-settings';
export const DEFAULT_THINK = SYNCED_DEFAULTS.listenThink;

/** Keep a chosen pause when it is still offered, including on a restored phone. */
export function savedThinkTime(value: unknown): ThinkSeconds {
  return THINK_CHOICES.find((seconds) => seconds === value) ?? DEFAULT_THINK;
}

/** The narration a new session uses: an explicit choice, else Guided until the first introduction was heard */
export function guidanceFor(choice: 'auto' | Guidance, introHeard: boolean): Guidance {
  if (choice !== 'auto') return choice;
  return introHeard ? 'minimal' : 'guided';
}
