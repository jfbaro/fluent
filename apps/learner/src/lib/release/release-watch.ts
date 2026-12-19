/**
 * Keeps an open app on the newest release (decision 0055). The service worker stages a new release in the background
 * and switches to it at the next launch (decision 0039). On a phone, opening Fluent again usually brings back the page
 * that was left open instead of loading it, so a launch can be days away. This module:
 *
 *  - asks the worker to look for a new release whenever the app comes back to the front or back online, and
 *  - opens a release that is ready when the learner comes back to the study card for a new session, as a launch would.
 */
import type { RouteName } from '../router.svelte.ts';
import { startsNewSession } from '../usage/session.ts';
import { sw } from './sw-client.svelte.ts';

/** How long coming back waits for the worker to say whether a release is ready; later, it waits for the next launch */
const READY_ANSWER_MS = 1500;

/**
 * Whether coming back opens the ready release now: only on the study card, where nothing typed or playing is lost,
 * and only after a new session's time away, when the learner was not in the middle of anything.
 */
export function opensReadyRelease(awayMs: number, updateReady: boolean, screen: RouteName): boolean {
  return updateReady && screen === 'study' && startsNewSession(awayMs);
}

/** Starts watching; `screen` names the screen showing now */
export function watchForReleases(screen: () => RouteName): void {
  let hiddenAt = 0;
  addEventListener('online', () => sw.discover());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    const awayMs = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    void cameBack(awayMs, screen);
  });
}

async function cameBack(awayMs: number, screen: () => RouteName): Promise<void> {
  if (opensReadyRelease(awayMs, true, screen())) {
    // A touch or key while the worker answers means the learner has started: leave them be.
    let started = false;
    const start = () => (started = true);
    addEventListener('pointerdown', start, { capture: true });
    addEventListener('keydown', start, { capture: true });
    const status = await sw.request({ type: 'status' }, READY_ANSWER_MS);
    removeEventListener('pointerdown', start, { capture: true });
    removeEventListener('keydown', start, { capture: true });
    const visible = document.visibilityState === 'visible';
    if (status && visible && !started && opensReadyRelease(awayMs, status.updateReady, screen())) {
      location.reload();
      return;
    }
  }
  sw.discover();
}
