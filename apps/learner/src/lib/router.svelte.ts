/**
 * History-based routing with native-style push and pop direction.
 * Learner paths only; /admin and /api are never handled here.
 */

export type RouteName =
  | 'study'
  | 'sign-in'
  | 'code'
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
  | 'advanced';

export interface Route {
  name: RouteName;
  param: string | null;
  path: string;
}

const TABLE: [RegExp, RouteName][] = [
  [/^\/$/, 'study'],
  [/^\/sign-in$/, 'sign-in'],
  [/^\/sign-in\/code$/, 'code'],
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
  [/^\/settings\/advanced$/, 'advanced']
];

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

  constructor() {
    if (!history.state || typeof (history.state as { depth?: number }).depth !== 'number') history.replaceState({ depth: 0 }, '');
    addEventListener('popstate', (e) => {
      const depth = (e.state as { depth?: number } | null)?.depth ?? 0;
      this.direction = depth < this.depth ? 'back' : 'forward';
      this.depth = depth;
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
    this.route = parse(path);
  }

  /** Native back: pops history when there is somewhere to go, otherwise replaces with the fallback. */
  back(fallback = '/'): void {
    if (this.depth > 0) history.back();
    else this.go(fallback, { replace: true, direction: 'back' });
  }
}

export const router = new Router();
