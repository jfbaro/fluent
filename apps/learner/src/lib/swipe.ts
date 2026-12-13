/**
 * Four-way swipe gesture for the study card.
 *
 * Performance: pointer moves never touch Svelte state. The card follows the finger through a single
 * requestAnimationFrame write of `transform` plus two CSS custom properties that drive the outcome
 * label, so the browser only composites. Commit and return animations use the Web Animations API.
 *
 * Semantics (docs/product/requirements.md, Gestures): follow the finger, show only the intended action, return
 * an ambiguous, reversed or interrupted drag to rest without recording it, and commit once on release.
 */

import { hapticTick } from './haptics.ts';
import { prefersReducedMotion } from './platform.ts';

export type SwipeDirection = 'left' | 'right' | 'up' | 'down';

export interface SwipeOptions {
  /** Which directions may commit right now */
  allowed: () => Record<SwipeDirection, boolean>;
  /**
   * Directions that may not commit yet but still answer a drag with a short rubber-band pull, so the card
   * never looks frozen (for example the ratings on the question face). Defaults to none.
   */
  resists?: () => Record<SwipeDirection, boolean>;
  /** A drag toward a resisting direction was released; point the learner at what unlocks it */
  refused?: (dir: SwipeDirection) => void;
  /** Called on release past the threshold. Resolve true to fly out, false to return to rest. */
  commit: (dir: SwipeDirection) => Promise<boolean>;
  /** Whether a release in this direction asks for confirmation first (for example the Hide sheet) */
  needsConfirm?: (dir: SwipeDirection) => boolean;
  /** Confirmation; the card returns to rest while it is open and flies out only if confirmed */
  confirm?: (dir: SwipeDirection) => Promise<boolean>;
  /** Called after a successful fly-out finished; swap the card content here */
  flown?: (dir: SwipeDirection) => void;
  /** Pointer commits are ignored until this performance.now() time (a reveal tap never becomes a rating) */
  lockedUntil?: () => number;
  /** A drag locked to an allowed axis, or a run started: the card is about to move */
  motionStart?: () => void;
  /**
   * The card is back at rest. `committed`: flown out and the next card entered. `returned`: a drag
   * released short of a commit. `declined`: the commit or its confirmation said no.
   */
  motionEnd?: (result: 'committed' | 'returned' | 'declined') => void;
}

const AXIS_SLOP = 10;
/** One axis must lead the other by this much before a drag locks to it */
const AXIS_LEAD = 1.15;
/** Past this distance a drag with no clear lead takes the larger axis, so it never hangs */
const AXIS_FORCE = 28;
/** Moves this recent, counted back from the last one, say how fast the finger was going */
const VELOCITY_WINDOW_MS = 100;
/**
 * A finger that stayed still this long before lifting has no speed left, so a flick followed by a pause
 * returns to rest instead of rating. A quick flick released at once keeps its speed.
 */
export const RELEASE_IDLE_MS = 80;

export interface PointerSample {
  x: number;
  y: number;
  t: number;
}

/** Speed along one axis at release, in px/ms, from the latest moves up to where the finger actually lifted */
export function releaseVelocity(samples: readonly PointerSample[], release: PointerSample, axis: 'x' | 'y'): number {
  const last = samples.at(-1);
  if (!last || release.t - last.t > RELEASE_IDLE_MS) return 0;
  const first = samples.find((s) => last.t - s.t <= VELOCITY_WINDOW_MS) ?? last;
  const dt = Math.max(16, last.t - first.t);
  return axis === 'x' ? (release.x - first.x) / dt : (release.y - first.y) / dt;
}

/** The axis a drag of (x, y) locks to, or null while it is still too short or too diagonal to say */
export function axisOf(x: number, y: number): 'x' | 'y' | null {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (Math.hypot(x, y) < AXIS_SLOP) return null;
  if (ax > ay * AXIS_LEAD) return 'x';
  if (ay > ax * AXIS_LEAD) return 'y';
  if (Math.hypot(x, y) < AXIS_FORCE) return null;
  return ax >= ay ? 'x' : 'y';
}
/** Farthest a resisting drag can pull the card, in CSS pixels */
const RESIST_MAX = 44;
/** A resisting drag released past this distance counts as an attempt */
const REFUSE_DISTANCE = 24;

export function swipe(node: HTMLElement, options: SwipeOptions) {
  let opts = options;
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let dy = 0;
  let axis: 'x' | 'y' | null = null;
  let frame = 0;
  let busy = false;
  /** Whether the drag is past the commit distance, for one haptic tick per crossing */
  let armed = false;
  const samples: PointerSample[] = [];

  const width = () => node.offsetWidth || innerWidth;
  const height = () => node.offsetHeight || innerHeight;

  function directionOf(x: number, y: number): SwipeDirection | null {
    if (axis === 'x') return x < 0 ? 'left' : x > 0 ? 'right' : null;
    if (axis === 'y') return y < 0 ? 'up' : y > 0 ? 'down' : null;
    return null;
  }

  function resisting(dir: SwipeDirection | null): boolean {
    return !!dir && !opts.allowed()[dir] && !!opts.resists?.()[dir];
  }

  /** Rubber band: follows the finger at first, then stiffens toward RESIST_MAX */
  function band(v: number): number {
    return Math.sign(v) * RESIST_MAX * (1 - 1 / (1 + Math.abs(v) / (RESIST_MAX * 2)));
  }

  function progressOf(dir: SwipeDirection | null): number {
    if (!dir) return 0;
    const dist = dir === 'left' || dir === 'right' ? Math.abs(dx) / (width() * 0.28) : Math.abs(dy) / (height() * 0.2);
    return Math.min(1, dist);
  }

  function transformFor(x: number, y: number): string {
    if (prefersReducedMotion()) return `translate3d(${x * 0.25}px, ${y * 0.25}px, 0)`;
    const rot = axis === 'x' ? (x / width()) * 9 : 0;
    return `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg)`;
  }

  function paint(): void {
    frame = 0;
    const dir = directionOf(dx, dy);
    const allowed = dir ? opts.allowed()[dir] : false;
    node.style.transform = resisting(dir) ? transformFor(band(dx), band(dy)) : transformFor(dx, dy);
    node.style.setProperty('--swipe', allowed ? String(progressOf(dir)) : '0');
    node.dataset.swipe = allowed && dir ? dir : '';
  }

  function schedule(): void {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function reset(): void {
    node.style.transform = '';
    node.style.removeProperty('--swipe');
    node.dataset.swipe = '';
    node.style.willChange = '';
  }

  async function settle(): Promise<void> {
    const from = node.style.transform || 'none';
    node.style.setProperty('--swipe', '0');
    const anim = node.animate([{ transform: from }, { transform: 'translate3d(0,0,0) rotate(0deg)' }], {
      duration: prefersReducedMotion() ? 1 : 340,
      easing: 'cubic-bezier(0.34, 1.32, 0.64, 1)'
    });
    reset();
    await anim.finished.catch(() => undefined);
  }

  function flyOut(dir: SwipeDirection): Animation {
    const from = node.style.transform || 'none';
    const w = innerWidth * 1.25;
    const h = innerHeight * 1.1;
    const target =
      dir === 'left'
        ? `translate3d(${-w}px, ${dy * 0.3}px, 0) rotate(-14deg)`
        : dir === 'right'
          ? `translate3d(${w}px, ${dy * 0.3}px, 0) rotate(14deg)`
          : dir === 'up'
            ? `translate3d(0, ${-h}px, 0)`
            : `translate3d(0, ${h}px, 0)`;
    const anim = node.animate(
      prefersReducedMotion()
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { transform: from, opacity: 1 },
            { transform: target, opacity: 0.6 }
          ],
      { duration: prefersReducedMotion() ? 120 : 230, easing: 'cubic-bezier(0.4, 0, 0.9, 0.6)', fill: 'forwards' }
    );
    return anim;
  }

  /**
   * The card starts leaving at once while the commit is saved. A commit that fails stops the flight where it is
   * and brings the card back from there, so a rating that did not count never looks as if it left.
   */
  async function commitAndFly(dir: SwipeDirection): Promise<Animation | null> {
    const flight = flyOut(dir);
    const ok = await opts.commit(dir).catch(() => false);
    if (!ok) {
      flight.pause();
      const pose = getComputedStyle(node).transform;
      flight.cancel();
      node.style.transform = pose === 'none' ? '' : pose;
      await settle();
      return null;
    }
    await flight.finished.catch(() => undefined);
    return flight;
  }

  /** Plays the next card's entrance. Exposed so keyboard and button ratings share the same motion. */
  async function enter(previous?: Animation): Promise<void> {
    // Let the new card content render before the outgoing animation is released.
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    reset();
    if (prefersReducedMotion()) {
      previous?.cancel();
      return;
    }
    const anim = node.animate(
      [
        { transform: 'translate3d(0, 14px, 0) scale(0.965)', opacity: 0 },
        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
      ],
      { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
    );
    previous?.cancel();
    await anim.finished.catch(() => undefined);
  }

  /** Runs a full commit sequence without a gesture (buttons, keyboard, Review menu). */
  async function run(dir: SwipeDirection): Promise<boolean> {
    if (busy) return false;
    busy = true;
    let result: 'committed' | 'declined' = 'declined';
    opts.motionStart?.();
    try {
      axis = dir === 'left' || dir === 'right' ? 'x' : 'y';
      dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
      dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
      if (opts.confirm && opts.needsConfirm?.(dir) && !(await opts.confirm(dir))) return false;
      const fly = await commitAndFly(dir);
      if (fly) {
        opts.flown?.(dir);
        await enter(fly);
        result = 'committed';
      }
      return !!fly;
    } finally {
      axis = null;
      dx = dy = 0;
      busy = false;
      opts.motionEnd?.(result);
    }
  }

  /**
   * iOS Safari can still turn a sideways drag that starts on scrollable text into a scroll and cancel the
   * pointer. Once a drag owns the horizontal axis, its touch moves are not the page's to use.
   */
  function onTouchMove(e: TouchEvent): void {
    if (pointerId !== null && axis === 'x' && e.cancelable) e.preventDefault();
  }

  function onDown(e: PointerEvent): void {
    if (busy || pointerId !== null || !e.isPrimary || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, [data-no-swipe]')) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    dx = dy = 0;
    axis = null;
    armed = false;
    samples.length = 0;
    samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  }

  function onMove(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return;
    const x = e.clientX - startX;
    const y = e.clientY - startY;
    if (!axis) {
      axis = axisOf(x, y);
      if (!axis) return;
      const allowed = opts.allowed();
      const resists = opts.resists?.() ?? { left: false, right: false, up: false, down: false };
      const axisAllowed =
        axis === 'x'
          ? allowed.left || allowed.right || resists.left || resists.right
          : allowed.up || allowed.down || resists.up || resists.down;
      if (!axisAllowed) {
        pointerId = null;
        axis = null;
        return;
      }
      node.setPointerCapture(e.pointerId);
      node.style.willChange = 'transform';
      opts.motionStart?.();
    }
    // Lock to the chosen axis with a little give on the other one, like native card stacks.
    dx = axis === 'x' ? x : x * 0.12;
    dy = axis === 'y' ? y : y * 0.12;
    samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    while (samples.length > 2 && e.timeStamp - samples[0]!.t > VELOCITY_WINDOW_MS) samples.shift();
    e.preventDefault();
    const dir = directionOf(dx, dy);
    const past = !!dir && opts.allowed()[dir] && progressOf(dir) >= 1;
    if (past !== armed) {
      armed = past;
      if (past) hapticTick();
    }
    schedule();
  }

  async function onUp(e: PointerEvent): Promise<void> {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!axis) return;
    if (e.type === 'pointerup') {
      // Where and when the finger actually lifted, not the last move it reported
      const x = e.clientX - startX;
      const y = e.clientY - startY;
      dx = axis === 'x' ? x : x * 0.12;
      dy = axis === 'y' ? y : y * 0.12;
    }
    const v = releaseVelocity(samples, { x: e.clientX, y: e.clientY, t: e.timeStamp }, axis);
    const dist = axis === 'x' ? dx : dy;
    const dir = directionOf(dx, dy);
    const threshold = axis === 'x' ? width() * 0.28 : height() * 0.2;
    const sameWay = Math.sign(v) === Math.sign(dist) || Math.abs(v) < 0.05;
    const passes = Math.abs(dist) > threshold || (Math.abs(v) > 0.55 && Math.abs(dist) > 44);
    const locked = (opts.lockedUntil?.() ?? 0) > e.timeStamp;
    if (resisting(dir)) {
      const tried = e.type === 'pointerup' && Math.abs(dist) > REFUSE_DISTANCE;
      axis = null;
      await settle();
      if (tried) opts.refused?.(dir!);
      opts.motionEnd?.('returned');
      return;
    }
    if (e.type !== 'pointerup' || !dir || !opts.allowed()[dir] || !passes || !sameWay || locked) {
      axis = null;
      await settle();
      opts.motionEnd?.('returned');
      return;
    }
    busy = true;
    let result: 'committed' | 'declined' = 'declined';
    try {
      if (opts.confirm && opts.needsConfirm?.(dir)) {
        await settle();
        if (!(await opts.confirm(dir))) return;
      }
      const fly = await commitAndFly(dir);
      if (fly) {
        opts.flown?.(dir);
        await enter(fly);
        result = 'committed';
      }
    } finally {
      axis = null;
      dx = dy = 0;
      busy = false;
      opts.motionEnd?.(result);
    }
  }

  node.addEventListener('pointerdown', onDown);
  node.addEventListener('pointermove', onMove, { passive: false });
  node.addEventListener('pointerup', onUp);
  node.addEventListener('pointercancel', onUp);
  node.addEventListener('touchmove', onTouchMove, { passive: false });
  (node as SwipeNode).swipeRun = run;

  return {
    update(next: SwipeOptions) {
      opts = next;
    },
    destroy() {
      node.removeEventListener('pointerdown', onDown);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerup', onUp);
      node.removeEventListener('pointercancel', onUp);
      node.removeEventListener('touchmove', onTouchMove);
      if (frame) cancelAnimationFrame(frame);
    }
  };
}

export type SwipeNode = HTMLElement & { swipeRun?: (dir: SwipeDirection) => Promise<boolean> };
