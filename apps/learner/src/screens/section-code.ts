/**
 * The code of the sections that are not in the first download (0455), each loaded once when first needed and then
 * kept. A tab waits for its section's code before it switches, so its first visit never shows an empty screen for a
 * frame (R483, decision 0470).
 */
import { pause } from '@fluent/shared/time';
import { loadOnce } from '../lib/load-once.ts';
import { DUR_SLOW_MS } from '../lib/motion.ts';
import type { Tab } from '../lib/router.svelte.ts';

export const libraryPages = loadOnce(() => import('./library-pages.ts'));
export const listenScreens = loadOnce(() => import('./listen-screens.ts'));
export const settingsPages = loadOnce(() => import('./settings-pages.ts'));

/** The code a tab's first screen needs, or null for Study, which comes with the first download */
function sectionOf(tab: Tab): Promise<unknown> | null {
  switch (tab) {
    case '/listen':
      return listenScreens();
    case '/library':
    case '/progress':
      return libraryPages();
    case '/settings':
      return settingsPages();
    default:
      return null;
  }
}

/**
 * Resolves once `tab`'s first screen can be drawn whole: its code is here, or failed to come (the screen then says
 * so), or a slow first download took longer than a sheet takes to open, so the tap never looks ignored.
 */
export function tabReady(tab: Tab): Promise<void> {
  const code = sectionOf(tab);
  if (!code) return Promise.resolve();
  return Promise.race([
    code.then(
      () => undefined,
      () => undefined
    ),
    pause(DUR_SLOW_MS)
  ]);
}
