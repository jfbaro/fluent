/**
 * Listen's three choices (decision 0050), shared by its screens and Settings. Kept apart from the narration script
 * so the app's first download carries only these few names, not Listen itself.
 */

export type Guidance = 'guided' | 'minimal';
/** Seconds to recall a meaning before it plays */
export const THINK_CHOICES = [2, 5, 10] as const;
export type ThinkSeconds = (typeof THINK_CHOICES)[number];
export const DEFAULT_THINK: ThinkSeconds = 5;
export type ListenSpeed = 0.5 | 0.75 | 1;
export const SPEED_CHOICES: ListenSpeed[] = [0.5, 0.75, 1];

/** Keep a chosen pause when it is still offered, including on a restored phone. */
export function savedThinkTime(value: unknown): ThinkSeconds {
  return THINK_CHOICES.find((seconds) => seconds === value) ?? DEFAULT_THINK;
}

/** The narration a new session uses: an explicit choice, else Guided until the first introduction was heard */
export function guidanceFor(choice: 'auto' | Guidance, introHeard: boolean): Guidance {
  if (choice !== 'auto') return choice;
  return introHeard ? 'minimal' : 'guided';
}
