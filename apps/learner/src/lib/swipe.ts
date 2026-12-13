/**
 * The study card's swipe (docs/decisions/0030-two-grade-study-card.md).
 *
 * Both faces follow the finger. A front swipe reveals and never rates. A back swipe rates according to the
 * learner's layout. Vertical drags belong to scrolling. A short touch that does not move is a tap.
 *
 * Performance: pointer moves never touch Svelte state. The card follows the finger through one requestAnimationFrame
 * write of `transform` and a CSS custom property that drives the rating label, so the browser only composites. The
 * card's width is read once, when a drag starts. Commit and return animations use the Web Animations API.
 *
 * Semantics (docs/product/requirements.md, Gestures): follow the finger, show only the intended action, return an
 * ambiguous, reversed or interrupted drag to rest without recording it, and act once on release.
 */

import { depart, pose, type CardMotion, type CardTurn, type Exit, type TurnStart } from './card-turn.ts';
import type { Side } from './gestures.ts';
import { hapticTick } from './haptics.ts';
import type { Face } from './study.svelte.ts';

export type { Exit } from './card-turn.ts';

/**
 * How a motion ended. `committed`: the card left and the next one entered. `turned`: a front swipe turned the card
 * over. `returned`: a drag released short, back at rest. `declined`: the commit said no.
 */
export type MotionResult = 'committed' | 'turned' | 'returned' | 'declined';

export interface SwipeOptions {
  /** The face the card shows: a swipe on the front turns it over, a swipe on the back rates */
  face: () => Face;
  /** Whether the card takes gestures now: a card is showing and no sheet is open */
  active: () => boolean;
  /** A tap on the card, away from its buttons */
  tap?: () => void;
  turn: CardTurn;
  /** Hand off the front at the angle or position where the finger lifted. */
  reveal: (start: TurnStart) => void;
  /** Saves what leaving through `exit` means. Resolve true to fly out, false to return to rest. */
  commit: (exit: Exit) => Promise<boolean>;
  /** The card left and the next one is about to enter; swap the card content here */
  flown?: (exit: Exit) => void;
  /** Releases are not acted on until this performance.now() time (a reveal never runs into a rating) */
  lockedUntil?: () => number;
  /** A drag took the card, or a run started: the card is about to move */
  motionStart?: () => void;
  /** The card is at rest again */
  motionEnd?: (result: MotionResult) => void;
}

const AXIS_SLOP = 10;
/** One axis must lead the other by this much before a drag locks to it */
const AXIS_LEAD = 1.15;
/** Past this distance a drag with no clear lead takes the larger axis, so it never hangs */
const AXIS_FORCE = 28;
/** Moves this recent, counted back from the last one, say how fast the finger was going */
const VELOCITY_WINDOW_MS = 100;
/**
 * A finger that stayed still this long before lifting has no speed left, so a flick followed by a pause returns to
 * rest instead of acting. A quick flick released at once keeps its speed.
 */
export const RELEASE_IDLE_MS = 80;
/** A release past this share of the card's width acts, however slow */
export const COMMIT_SHARE = 0.28;
/** A flick acts from this speed, in px/ms, once it has moved FLICK_MIN_PX */
const FLICK_SPEED = 0.55;
const FLICK_MIN_PX = 44;
/** A touch lifted within this time, without moving, is a tap */
const TAP_MS = 500;
/** The card never turns past this angle under the finger, so it stays readable until the turn takes over */
const MAX_TURN_DEG = 70;
/** How far, as a share of the width, the finger travels to turn the card most of the way */
const TURN_SPAN = 0.4;
// Without rotation, a short slide keeps both edges and the action label in view.
const SLIDE_SHARE = 0.25;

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

/**
 * Whether a release `distance` px from the start, at `velocity` px/ms, on a card `width` px wide, acts: far enough,
 * or a quick flick, and not moving back toward the start.
 */
export function releaseActs(distance: number, velocity: number, width: number): boolean {
  if (distance === 0) return false;
  const sameWay = Math.sign(velocity) === Math.sign(distance) || Math.abs(velocity) < 0.05;
  const far = Math.abs(distance) > width * COMMIT_SHARE;
  const flick = Math.abs(velocity) > FLICK_SPEED && Math.abs(distance) > FLICK_MIN_PX;
  return sameWay && (far || flick);
}

/** How far the card has turned, in degrees, after the finger moved `dx` px on a card `width` px wide */
export function turnAngle(dx: number, width: number): number {
  return MAX_TURN_DEG * Math.tanh(dx / (width * TURN_SPAN));
}

export function swipe(node: HTMLElement, options: SwipeOptions) {
  let opts = options;
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let downAt = 0;
  let dx = 0;
  let mode: CardMotion = 'fade';
  /** The card's width, read once when a drag takes the card */
  let width = 0;
  /** The face the current drag started on; it decides what the drag does even if the face changes under it */
  let dragFace: Face = 'question';
  let dragging = false;
  let frame = 0;
  let busy = false;
  /** Whether the drag is past the commit distance, for one haptic tick and one "Release to rate" per crossing */
  let armed = false;
  /** What the rating label shows now, so the DOM is only written when it changes */
  let labelSide = '';
  let labelArmed = '';
  const samples: PointerSample[] = [];

  function sideOf(x: number): Side {
    return x < 0 ? 'left' : 'right';
  }

  function showLabel(side: string, isArmed: boolean): void {
    if (side !== labelSide) node.dataset.swipe = labelSide = side;
    const a = isArmed ? 'true' : '';
    if (a !== labelArmed) node.dataset.armed = labelArmed = a;
  }

  function progress(): number {
    if (mode === 'fade') return Math.min(0.18, Math.abs(dx) / width);
    return mode === 'coin' ? turnAngle(dx, width) : dx * SLIDE_SHARE;
  }

  function paint(): void {
    frame = 0;
    if (mode === 'fade') node.style.opacity = String(1 - progress());
    else node.style.transform = pose(mode, progress());
    if (dragFace === 'answer') {
      node.style.setProperty('--swipe', String(Math.min(1, Math.abs(dx) / (width * COMMIT_SHARE))));
      showLabel(dx ? sideOf(dx) : '', armed);
    }
  }

  function schedule(): void {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function reset(): void {
    node.style.transform = '';
    node.style.opacity = '';
    node.style.removeProperty('--swipe');
    showLabel('', false);
    node.style.willChange = '';
  }

  function settle(): Promise<void> {
    const returning = opts.turn.settle(node, mode);
    reset();
    return returning;
  }

  /** Save while turning away. If the write fails, retrace the motion from its current time. */
  async function leave(exit: Exit): Promise<boolean> {
    busy = true;
    let result: MotionResult = 'declined';
    const start = { side: exit, mode, from: dragging ? progress() : 0 };
    dragging = false;
    try {
      const flight = depart(node, start);
      const ok = await opts.commit(exit).catch(() => false);
      if (!ok) {
        flight.reverse();
        await flight.finished.catch(() => undefined);
        flight.cancel();
        await settle();
        return false;
      }
      await flight.finished.catch(() => undefined);
      opts.flown?.(exit);
      reset();
      flight.cancel();
      await opts.turn.enter(node, start);
      result = 'committed';
      return true;
    } finally {
      dx = 0;
      busy = false;
      opts.motionEnd?.(result);
    }
  }

  /** Runs a full exit without a gesture (the rating buttons, Hide card and the keyboard) */
  async function run(exit: Exit): Promise<boolean> {
    if (busy) return false;
    if (dragging) abandon();
    opts.motionStart?.();
    mode = opts.turn.mode(exit);
    return leave(exit);
  }

  /** Drops a drag in progress without acting, for an action that arrives from somewhere else */
  function abandon(): void {
    if (pointerId !== null && node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
    pointerId = null;
    dragging = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    reset();
    opts.motionEnd?.('returned');
  }

  /**
   * iOS Safari can still turn a sideways drag that starts on scrollable text into a scroll and cancel the pointer.
   * Once a drag owns the horizontal axis, its touch moves are not the page's to use.
   */
  function onTouchMove(e: TouchEvent): void {
    if (dragging && e.cancelable) e.preventDefault();
  }

  function onDown(e: PointerEvent): void {
    if (busy || pointerId !== null || !e.isPrimary || e.button !== 0 || !opts.active()) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, select, [data-no-swipe]')) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    downAt = e.timeStamp;
    dragFace = opts.face();
    dx = 0;
    dragging = false;
    armed = false;
    samples.length = 0;
    samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  }

  function onMove(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return;
    const x = e.clientX - startX;
    const y = e.clientY - startY;
    if (!dragging) {
      const axis = axisOf(x, y);
      if (!axis) return;
      if (axis === 'y') {
        // Up and down scroll the answer; the card has no vertical gesture.
        pointerId = null;
        return;
      }
      dragging = true;
      width = node.offsetWidth || innerWidth;
      mode = opts.turn.mode();
      node.setPointerCapture(e.pointerId);
      node.style.willChange = mode === 'fade' ? 'opacity' : 'transform';
      opts.motionStart?.();
    }
    dx = x;
    samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    while (samples.length > 2 && e.timeStamp - samples[0]!.t > VELOCITY_WINDOW_MS) samples.shift();
    e.preventDefault();
    const past = Math.abs(dx) >= width * COMMIT_SHARE;
    if (past !== armed) {
      armed = past;
      if (past) hapticTick();
    }
    schedule();
  }

  function locked(at: number): boolean {
    return (opts.lockedUntil?.() ?? 0) > at;
  }

  async function onUp(e: PointerEvent): Promise<void> {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!dragging) {
      const quick = e.timeStamp - downAt < TAP_MS;
      if (e.type === 'pointerup' && quick && !locked(e.timeStamp) && opts.active()) opts.tap?.();
      return;
    }
    if (e.type === 'pointerup') {
      // Where and when the finger actually lifted, not the last move it reported
      dx = e.clientX - startX;
    }
    const v = releaseVelocity(samples, { x: e.clientX, y: e.clientY, t: e.timeStamp }, 'x');
    const acts = e.type === 'pointerup' && releaseActs(dx, v, width) && !locked(e.timeStamp) && opts.active();
    if (!acts || opts.face() !== dragFace) {
      dragging = false;
      await settle();
      opts.motionEnd?.('returned');
      return;
    }
    if (dragFace === 'question') {
      dragging = false;
      opts.reveal({ side: sideOf(dx), from: progress(), mode });
      reset();
      opts.motionEnd?.('turned');
      return;
    }
    await leave(sideOf(dx));
  }

  /**
   * The card lost its own capture of the pointer. A touch is first captured by the element under the finger, and
   * taking it for the card makes that child lose it; that loss bubbles here and is not the card's.
   */
  function onLostCapture(e: PointerEvent): void {
    if (e.target === node) void onUp(e);
  }

  /** The window lost focus mid-drag (a call, the app switcher): the card goes back to rest */
  function onBlur(): void {
    if (!dragging) {
      pointerId = null;
      return;
    }
    abandon();
  }

  node.addEventListener('pointerdown', onDown);
  node.addEventListener('pointermove', onMove, { passive: false });
  node.addEventListener('pointerup', onUp);
  node.addEventListener('pointercancel', onUp);
  node.addEventListener('lostpointercapture', onLostCapture);
  node.addEventListener('touchmove', onTouchMove, { passive: false });
  addEventListener('blur', onBlur);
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
      node.removeEventListener('lostpointercapture', onLostCapture);
      node.removeEventListener('touchmove', onTouchMove);
      removeEventListener('blur', onBlur);
      if (frame) cancelAnimationFrame(frame);
    }
  };
}

export type SwipeNode = HTMLElement & { swipeRun?: (exit: Exit) => Promise<boolean> };
