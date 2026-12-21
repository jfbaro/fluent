/**
 * The code of the sections that are not in the first download (0455), each loaded once when first needed and then
 * kept. A tab waits for its section's code before it switches, so its first visit never shows an empty screen for a
 * frame (R473, decision 0470).
 */
import { loadOnce } from '../lib/load-once.ts';
import { DUR_SLOW_MS } from '../lib/motion.ts';
import type { Tab } from '../lib/router.svelte.ts';

export const libraryPages = loadOnce(() => import('./library-pages.ts'));
export const listenScreens = loadOnce(() => import('./listen-screens.ts'));
export const settingsPages = loadOnce(() => import('./settings-pages.ts'));

const SECTION: Record<Tab, (() => Promise<unknown>) | null> = {
  '/': null,
  '/listen': listenScreens,
  '/library': libraryPages,
  '/progress': libraryPages,
  '/settings': settingsPages
};

/**
 * Resolves once `tab`'s first screen can be drawn whole: its code is here, or failed to come (the screen then says
 * so), or a slow first download took longer than a sheet takes to open, so the tap never looks ignored.
 */
export function tabReady(tab: Tab): Promise<void> {
  const load = SECTION[tab];
  if (!load) return Promise.resolve();
  return Promise.race([
    load().then(
      () => undefined,
      () => undefined
    ),
    new Promise<void>((done) => setTimeout(done, DUR_SLOW_MS))
  ]);
}
