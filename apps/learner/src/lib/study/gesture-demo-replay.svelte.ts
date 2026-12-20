/**
 * Study and the Swipe guide can ask for another demonstration (0290, 0338).
 * It belongs to the visible card only. Showing its front leaves the rating and history alone.
 */
import { usage } from '../usage/usage.ts';
import { study } from './study.svelte.ts';

export const demoReplay = $state({ cardId: null as string | null });

export function replayGestures() {
  if (study.status !== 'card') return;
  study.showQuestion();
  demoReplay.cardId = study.currentId;
  usage.count('gestures.demoReplayed');
}
