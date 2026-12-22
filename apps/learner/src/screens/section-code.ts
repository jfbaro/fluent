/** Sections outside the first download (0455). A tap gives the code and its first read one shared
 * window to finish while the current tab stays on screen (0470, 0501). */
import { app } from '../lib/app.svelte.ts';
import { loadOnce } from '../lib/load-once.ts';
import { DUR_SLOW_MS } from '../lib/motion.ts';
import { router, type Route, type Tab } from '../lib/router.svelte.ts';
import { study } from '../lib/study/study.svelte.ts';

export const libraryPages = loadOnce(() => import('./library-pages.ts'));
export const listenScreens = loadOnce(() => import('./listen-screens.ts'));
export const settingsPages = loadOnce(() => import('./settings-pages.ts'));

/** Pointer down may still be cancelled. Only fetch code until the actual tap. */
export function sectionOf(tab: Tab) {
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

interface FirstRead {
  ready: Promise<unknown>;
  attach(visit: Route): void;
}

export async function openTab(tab: Tab, latest: () => boolean) {
  const here = router.route;
  const db = app.db;
  const current = () => latest() && router.route === here && app.db === db;
  const code = sectionOf(tab);
  let first: FirstRead | undefined;
  if (code) {
    let waiting = true;
    let timer: ReturnType<typeof setTimeout>;
    const limit = new Promise<void>((done) => (timer = setTimeout(done, DUR_SLOW_MS)));
    const ready = code.then((pages) => {
      if (!db || !waiting || !current()) return;
      if (tab === '/progress' && 'progressRead' in pages) first = pages.progressRead.prepare(db, study.revision);
      if (tab === '/listen' && 'listenRead' in pages) first = pages.listenRead.prepare(db, study.revision);
      return first?.ready;
    });
    // The screen owns its error and retry path, including a failed first read.
    await Promise.race([ready, limit]).catch(() => undefined);
    waiting = false;
    clearTimeout(timer!);
  }
  if (!current()) return;
  router.toTab(tab);
  // A history pop can land later. In that case read on arrival, never on the route we are leaving.
  if (router.route.path === tab) first?.attach(router.route);
}
