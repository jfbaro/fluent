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
  | 'progress'
  | 'settings'
  | 'pronunciation'
  | 'downloads'
  | 'account'
  | 'appearance'
  | 'interface'
  | 'explanations'
  | 'new-cards'
  | 'topics'
  | 'swipe-guide'
  | 'advanced'
  | 'reminders'
  | 'listen'
  | 'listen-player'
  | 'settings-listen';

export interface Route {
  name: RouteName;
  param: string | null;
  path: string;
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
  [/^\/library\/([A-Za-z0-9-]+)$/, 'expression'],
  [/^\/progress$/, 'progress'],
  [/^\/settings$/, 'settings'],
  [/^\/settings\/pronunciation$/, 'pronunciation'],
  [/^\/settings\/downloads$/, 'downloads'],
  [/^\/settings\/account$/, 'account'],
  [/^\/settings\/appearance$/, 'appearance'],
  [/^\/settings\/interface$/, 'interface'],
  [/^\/settings\/explanations$/, 'explanations'],
  [/^\/settings\/new-cards$/, 'new-cards'],
  [/^\/settings\/topics$/, 'topics'],
  [/^\/settings\/swipe-guide$/, 'swipe-guide'],
  [/^\/settings\/advanced$/, 'advanced'],
  [/^\/settings\/reminders$/, 'reminders'],
  [/^\/settings\/listen$/, 'settings-listen'],
  [/^\/listen$/, 'listen'],
  [/^\/listen\/player$/, 'listen-player']
];

/** The screen a Back button returns to when there is no history entry: the path one level up */
function parentPath(path: string): string {
  const i = path.lastIndexOf('/');
  return i <= 0 ? '/' : path.slice(0, i);
}

export function parse(path: string): Route {
  for (const [re, name] of TABLE) {
    const m = re.exec(path);
    if (m) return { name, param: m[1] ?? null, path };
  }
  return { name: 'study', param: null, path: '/' };
}

class Router {
  route = $state<Route>(parse(location.pathname));
  direction = $state<'forward' | 'back' | 'none'>('none');
  private depth = (history.state as { depth?: number } | null)?.depth ?? 0;
  /** Path of each history depth seen in this page's life; earlier entries are unknown after a reload */
  private paths: string[] = [];

  constructor() {
    if (!history.state || typeof (history.state as { depth?: number }).depth !== 'number')
      history.replaceState({ depth: 0 }, '');
    this.paths[this.depth] = location.pathname;
    addEventListener('popstate', (e) => {
      const depth = (e.state as { depth?: number } | null)?.depth ?? 0;
      this.direction = depth < this.depth ? 'back' : 'forward';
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
      this.depth += 1;
      history.pushState({ depth: this.depth }, '', path);
    }
    this.paths.length = this.depth;
    this.paths[this.depth] = path;
    this.route = parse(path);
  }

  /** Native back: pops history when there is somewhere to go, otherwise replaces with the fallback. */
  back(fallback = parentPath(this.route.path)): void {
    if (this.depth > 0) history.back();
    else this.go(fallback, { replace: true, direction: 'back' });
  }

  /** Where back() will land, or null when that history entry is not known (after a reload deep in history) */
  backTarget(): string | null {
    if (this.depth === 0) return parentPath(this.route.path);
    return this.paths[this.depth - 1] ?? null;
  }
}

export const router = new Router();
