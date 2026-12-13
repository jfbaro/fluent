/**
 * Listen's three choices (decision 0044), shared by its screens and Settings. Kept apart from the narration script
 * so the app's first download carries only these few names, not Listen itself.
 */

export type Guidance = 'guided' | 'minimal';
/** Seconds to recall a meaning before it plays */
export type ThinkSeconds = 5 | 10 | 15;
export type ListenSpeed = 0.5 | 0.75 | 1;
export const THINK_CHOICES: ThinkSeconds[] = [5, 10, 15];
export const SPEED_CHOICES: ListenSpeed[] = [0.5, 0.75, 1];

/** The narration a new session uses: an explicit choice, else Guided until the first introduction was heard */
export function guidanceFor(choice: 'auto' | Guidance, introHeard: boolean): Guidance {
  if (choice !== 'auto') return choice;
  return introHeard ? 'minimal' : 'guided';
}
