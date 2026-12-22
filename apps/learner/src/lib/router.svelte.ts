/**
 * History-based routing with native-style push and pop direction.
 * Learner paths only; /admin and /api are never handled here.
 */

export type RouteName =
  | 'study'
  | 'welcome'
  | 'your-way'
  | 'sign-in'
  | 'sign-in-email'
  | 'sign-in-code'
  | 'sign-in-google'
  | 'library'
  | 'expression'
  | 'add'
  | 'edit'
  | 'progress'
  | 'settings'
  | 'pronunciation'
  | 'downloads'
  | 'account'
  | 'passkeys'
  | 'appearance'
  | 'interface'
  | 'explanations'
  | 'new-cards'
  | 'topics'
  | 'swipe-guide'
  | 'settings-study'
  | 'invitations'
  | 'about'
  | 'report-issue'
  | 'reminders'
  | 'listen'
  | 'settings-listen';

export interface Route {
  name: RouteName;
  param: string | null;
  path: string;
  from?: string;
}

const TABLE: [RegExp, RouteName][] = [
  [/^\/$/, 'study'],
  [/^\/welcome$/, 'welcome'],
  [/^\/your-way$/, 'your-way'],
  [/^\/sign-in$/, 'sign-in'],
  [/^\/sign-in\/email$/, 'sign-in-email'],
  [/^\/sign-in\/code$/, 'sign-in-code'],
  [/^\/sign-in\/google$/, 'sign-in-google'],
  [/^\/library$/, 'library'],
  [/^\/library\/new$/, 'add'],
  [/^\/library\/(u-[A-Za-z0-9-]+)\/edit$/, 'edit'],
  [/^\/library\/([A-Za-z0-9-]+)$/, 'expression'],
  [/^\/progress$/, 'progress'],
  [/^\/settings$/, 'settings'],
  [/^\/settings\/pronunciation$/, 'pronunciation'],
  [/^\/settings\/downloads$/, 'downloads'],
  [/^\/settings\/account$/, 'account'],
  [/^\/settings\/passkeys$/, 'passkeys'],
  [/^\/settings\/appearance$/, 'appearance'],
  [/^\/settings\/interface$/, 'interface'],
  [/^\/settings\/explanations$/, 'explanations'],
  [/^\/settings\/new-cards$/, 'new-cards'],
  [/^\/settings\/topics$/, 'topics'],
  [/^\/settings\/swipe-guide$/, 'swipe-guide'],
  [/^\/settings\/study$/, 'settings-study'],
  [/^\/settings\/invitations$/, 'invitations'],
  [/^\/settings\/about$/, 'about'],
  [/^\/settings\/report-issue$/, 'report-issue'],
  [/^\/settings\/reminders$/, 'reminders'],
  [/^\/settings\/listen$/, 'settings-listen'],
  [/^\/listen$/, 'listen']
];

/** The tabs at the bottom, by the path of each one's first screen (decision 0084) */
export const TABS = ['/', '/listen', '/library', '/progress', '/settings'] as const;
export type Tab = (typeof TABS)[number];

/**
 * The tab a screen belongs to; null for the screens with no tab bar: signing in, Your way, Add expression and its
 * editing, and Report an issue
 */
export function tabOf(route: Route): Tab | null {
  switch (route.name) {
    case 'study':
      return '/';
    case 'listen':
      return '/listen';
    case 'library':
      return '/library';
    case 'expression':
      return route.from === '/progress' ? '/progress' : '/library';
    case 'progress':
      return '/progress';
    case 'settings':
    case 'pronunciation':
    case 'downloads':
    case 'account':
    case 'passkeys':
    case 'appearance':
    case 'interface':
    case 'explanations':
    case 'new-cards':
    case 'topics':
    case 'swipe-guide':
    case 'settings-study':
    case 'invitations':
    case 'about':
    case 'reminders':
    case 'settings-listen':
      return '/settings';
    default:
      return null;
  }
}

/** The screen a Back button returns to when there is no history entry: the path one level up */
function parentPath(path: string): string {
  const i = path.lastIndexOf('/');
  return i <= 0 ? '/' : path.slice(0, i);
}

export function parse(path: string): Route {
  // The player had an address of its own before decision 0533: a reload or a Back that lands there opens Listen.
  if (path === '/listen/player') path = '/listen';
  for (const [re, name] of TABLE) {
    const m = re.exec(path);
    if (m)
      return {
        name,
        param: m[1] ?? null,
        path,
        ...(name === 'expression' && path === location.pathname && { from: history.state?.from })
      };
  }
  return { name: 'study', param: null, path: '/' };
}

class Router {
  route = $state<Route>(parse(location.pathname));
  direction = $state<'forward' | 'back' | 'none'>('none');
  private depth = (history.state as { depth?: number } | null)?.depth ?? 0;
  /** The direction of the history move asked for in code, used by the popstate it causes */
  private popDirection: 'back' | 'none' | null = null;
  /** The path that takes the place of the entry a history move asked for in code lands on */
  private landOn: string | null = null;
  /** Path of each history depth seen in this page's life; earlier entries are unknown after a reload */
  private paths: string[] = [];
  /** The active editor may ask before leaving. */
  confirmBack?: () => boolean;
  private returning = false;

  constructor() {
    if (!history.state || typeof (history.state as { depth?: number }).depth !== 'number')
      history.replaceState({ depth: 0 }, '');
    this.paths[this.depth] = location.pathname;
    addEventListener('popstate', (e) => {
      const depth = (e.state as { depth?: number } | null)?.depth ?? 0;
      if (this.returning) {
        this.returning = false;
        return;
      }
      if (depth < this.depth && this.confirmBack?.()) {
        this.returning = true;
        history.go(this.depth - depth);
        return;
      }
      this.direction = this.popDirection ?? (depth < this.depth ? 'back' : 'forward');
      if (this.popDirection && e.state?.returnRow) history.replaceState({ depth }, '');
      this.popDirection = null;
      if (this.landOn) history.replaceState({ depth }, '', this.landOn);
      this.landOn = null;
      this.depth = depth;
      this.paths[depth] = location.pathname;
      this.route = parse(location.pathname);
    });
  }

  go(path: string, opts: { replace?: boolean; direction?: 'forward' | 'back' | 'none' } = {}): void {
    if (path === location.pathname && !opts.replace) return;
    this.direction = opts.direction ?? 'forward';
    if (opts.replace) history.replaceState({ depth: this.depth }, '', path);
    else {
      if (location.pathname.startsWith('/settings') && path.startsWith('/settings/')) {
        const list = document.querySelector('.stack .layer:not(.under):not([inert]) .scroll');
        history.replaceState({ depth: this.depth, returnRow: path, top: list?.scrollTop ?? 0 }, '');
      }
      this.depth += 1;
      history.pushState({ depth: this.depth, from: location.pathname }, '', path);
    }
    this.paths.length = this.depth;
    this.paths[this.depth] = path;
    this.route = parse(path);
  }

  /** Native back: pops history when there is somewhere to go, otherwise replaces with the fallback. */
  back(fallback = parentPath(this.route.path)): void {
    if (this.confirmBack?.()) return;
    if (this.depth > 0) history.back();
    else this.go(fallback, { replace: true, direction: 'back' });
  }

  /**
   * A tap on a tab (decision 0084). History keeps one line with Study at its foot, so Back, Android's included, always
   * leads home: another tab opens just above Study, in place of the tab that was there, and Study's own tab goes back
   * down to it. The tab of the screen on show returns to its first screen with the slide of a Back; a change of tab
   * shows the new one at once. Entries this page did not see (after a reload) are left alone: the screen on show is
   * replaced instead.
   */
  toTab(tab: Tab): void {
    const here = this.route;
    if (here.path === tab) return;
    const sameTab = tabOf(here) === tab;
    const direction = sameTab ? 'back' : 'none';
    if (here.name === 'study') return this.go(tab, { direction });
    // The most recent entry below this one that showed `path`
    const below = (path: string) => (this.depth > 0 ? this.paths.lastIndexOf(path, this.depth - 1) : -1);
    const home = below('/');
    const at = tab === '/' ? home : sameTab ? below(tab) : home >= 0 ? home + 1 : -1;
    if (at < 0 || at === this.depth) return this.go(tab, { replace: true, direction });
    this.popDirection = direction;
    if (this.paths[at] !== tab) this.landOn = tab;
    history.go(at - this.depth);
  }

  /** Back down to a screen opened before this one, however many ago; in place of this one after a reload */
  returnTo(path: string): void {
    const at = this.depth > 0 ? this.paths.lastIndexOf(path, this.depth - 1) : -1;
    if (at < 0) return this.go(path, { replace: true, direction: 'back' });
    this.popDirection = 'back';
    history.go(at - this.depth);
  }

  /** Where back() will land, or null when that history entry is not known (after a reload deep in history) */
  backTarget(): string | null {
    if (this.depth === 0) return parentPath(this.route.path);
    return this.paths[this.depth - 1] ?? null;
  }
}

export const router = new Router();
