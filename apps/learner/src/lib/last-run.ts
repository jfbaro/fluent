/**
 * How the last launch ended (decision 0116), read at the next one from one small record in localStorage. It is written
 * synchronously at each change, so a page that ends without warning still leaves it:
 *  - `shown`: the launch put up its first screen (the first card, Sign in, or the error screen);
 *  - `visible`: the page was on screen. Leaving the app or locking the phone hides it first, and a reload or another
 *    page fires pagehide, so a page that ended while still on screen did not close: the browser or the system ended
 *    it (out of memory, a crash).
 * The last launch on screen that never showed a first screen is a `launch` fault; one that showed it and ended on
 * screen is a `crash`, with the screen it was on. A page that ended while hidden says nothing: phones end apps in the
 * background all the time. The record holds no card, text or account, and never leaves the phone by itself.
 */
const KEY = 'fluent.run';

interface Run {
  /** Release generation */
  g: number;
  /** Shown its first screen */
  s: boolean;
  /** On screen */
  v: boolean;
  /** The screen it is on */
  w: string;
}

export interface LastRun {
  kind: 'crash' | 'launch';
  generation: number;
  /** The screen a crash happened on */
  where: string;
}

let run: Run | null = null;

function save(): void {
  try {
    if (run) localStorage.setItem(KEY, JSON.stringify(run));
  } catch {
    /* storage full or blocked: this launch says nothing next time */
  }
}

function mark(change: Partial<Run>): void {
  if (!run) return;
  Object.assign(run, change);
  save();
}

const onScreen = () => document.visibilityState === 'visible';

/** Reads how the last launch ended and starts this launch's record; once, first thing at startup. Never throws. */
export function beginRun(generation: number): LastRun | null {
  let last: LastRun | null = null;
  try {
    const raw = localStorage.getItem(KEY);
    const before = raw ? (JSON.parse(raw) as Partial<Run>) : null;
    if (before?.v === true) {
      const g = typeof before.g === 'number' && Number.isInteger(before.g) && before.g >= 0 ? before.g : 0;
      if (before.s === false) last = { kind: 'launch', generation: g, where: '' };
      else if (before.s === true)
        last = { kind: 'crash', generation: g, where: typeof before.w === 'string' ? before.w : '' };
    }
    run = { g: generation, s: false, v: onScreen(), w: '' };
    save();
    addEventListener('visibilitychange', () => mark({ v: onScreen() }));
    addEventListener('pagehide', () => mark({ v: false }));
    // A page brought back from the back-forward cache is on screen again
    addEventListener('pageshow', (e) => {
      if (e.persisted) mark({ v: onScreen() });
    });
  } catch {
    run = null;
  }
  return last;
}

/** The launch put up its first screen */
export function runShown(): void {
  if (run && !run.s) mark({ s: true });
}

/** The screen the app is on, for a crash to name */
export function runScreen(name: string): void {
  if (run && run.w !== name) mark({ w: name });
}
