/**
 * The study card's swipe (docs/decisions/0030-two-grade-study-card.md).
 *
 * Sideways only. On the front, a drag turns the card like a coin around its upright axis; released far or fast
 * enough it finishes the turn to the back, and it never rates. On the back, a drag slides the card toward the
 * rating its side carries; released past the threshold it rates. A drag that starts up or down belongs to
 * scrolling and is left to the browser. A short touch that does not move is a tap.
 *
 * Performance: pointer moves never touch Svelte state. The card follows the finger through one requestAnimationFrame
 * write of `transform` and a CSS custom property that drives the rating label, so the browser only composites. The
 * card's width is read once, when a drag starts. Commit and return animations use the Web Animations API.
 *
 * Semantics (docs/product/requirements.md, Gestures): follow the finger, show only the intended action, return an
 * ambiguous, reversed or interrupted drag to rest without recording it, and act once on release.
 */

import { TURN_ORIGIN, turnPose } from './card-turn.ts';
import type { Side } from './gestures.ts';
import { hapticTick } from './haptics.ts';
import { EASE_OUT } from './motion.ts';
import { prefersReducedMotion } from './platform.ts';
import type { Face } from './study.svelte.ts';

/** Where the card leaves to: a rating's side, or down for Hide */
export type Exit = Side | 'down';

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
  /**
   * A front swipe passed: turn the card over toward `side`. `fromDeg` is how far the finger already turned it; the
   * card is back at rest when this returns, so the turn takes over from that angle in the same frame.
   */
  turn: (side: Side, fromDeg: number) => void;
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
/** The front never turns past this angle under the finger, so it stays readable until the turn takes over */
const MAX_TURN_DEG = 70;
/** How far, as a share of the width, the finger travels to turn the front most of the way */
const TURN_SPAN = 0.4;
/** The back tilts this much at a full card width of travel */
const SLIDE_TILT_DEG = 9;
/** The other axis follows the finger this much on the back, like native card stacks */
const CROSS_GIVE = 0.12;
/** With Reduce Motion, the card moves this share of the finger's travel, so it never looks frozen */
const STILL_SHARE = 0.25;
const SETTLE_MS = 340;
const FLY_MS = 230;
const FLY_STILL_MS = 120;
const ENTER_MS = 260;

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

/** How far the front has turned, in degrees, after the finger moved `dx` px on a card `width` px wide */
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
  let dy = 0;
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

  const still = () => prefersReducedMotion();

  function sideOf(x: number): Side {
    return x < 0 ? 'left' : 'right';
  }

  function showLabel(side: string, isArmed: boolean): void {
    if (side !== labelSide) node.dataset.swipe = labelSide = side;
    const a = isArmed ? 'true' : '';
    if (a !== labelArmed) node.dataset.armed = labelArmed = a;
  }

  function poseFor(x: number, y: number): string {
    if (still()) return `translate3d(${x * STILL_SHARE}px, 0, 0)`;
    if (dragFace === 'question') return turnPose(turnAngle(x, width));
    return `translate3d(${x}px, ${y}px, 0) rotate(${(x / width) * SLIDE_TILT_DEG}deg)`;
  }

  function paint(): void {
    frame = 0;
    node.style.transform = poseFor(dx, dy);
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
    node.style.transformOrigin = '';
    node.style.removeProperty('--swipe');
    showLabel('', false);
    node.style.willChange = '';
  }

  /** Springs back to rest from wherever the card is, along the same kind of motion it followed */
  async function settle(): Promise<void> {
    const from = node.style.transform || 'none';
    const turning = dragFace === 'question' && !still();
    node.style.setProperty('--swipe', '0');
    showLabel('', false);
    const frames: Keyframe[] = turning
      ? [
          { transform: from, transformOrigin: TURN_ORIGIN },
          { transform: turnPose(0), transformOrigin: TURN_ORIGIN }
        ]
      : [{ transform: from }, { transform: 'translate3d(0, 0, 0) rotate(0deg)' }];
    const anim = node.animate(frames, {
      duration: still() ? 1 : SETTLE_MS,
      easing: 'cubic-bezier(0.34, 1.32, 0.64, 1)'
    });
    reset();
    await anim.finished.catch(() => undefined);
  }

  function flyOut(exit: Exit): Animation {
    const from = node.style.transform || 'none';
    const w = innerWidth * 1.25;
    const target =
      exit === 'left'
        ? `translate3d(${-w}px, ${dy * 0.3}px, 0) rotate(-14deg)`
        : exit === 'right'
          ? `translate3d(${w}px, ${dy * 0.3}px, 0) rotate(14deg)`
          : `translate3d(0, ${innerHeight * 0.35}px, 0) scale(0.92)`;
    return node.animate(
      still()
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { transform: from, opacity: 1 },
            { transform: target, opacity: exit === 'down' ? 0 : 0.6 }
          ],
      { duration: still() ? FLY_STILL_MS : FLY_MS, easing: 'cubic-bezier(0.4, 0, 0.9, 0.6)', fill: 'forwards' }
    );
  }

  /**
   * The card starts leaving at once while the commit is saved. A commit that fails stops the flight where it is and
   * brings the card back from there, so a rating that did not count never looks as if it left.
   */
  async function commitAndFly(exit: Exit): Promise<Animation | null> {
    const flight = flyOut(exit);
    const ok = await opts.commit(exit).catch(() => false);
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

  /** The next card's entrance */
  async function enter(previous: Animation): Promise<void> {
    // Let the new card content render before the outgoing animation is released.
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    reset();
    if (still()) {
      previous.cancel();
      return;
    }
    const anim = node.animate(
      [
        { transform: 'translate3d(0, 14px, 0) scale(0.965)', opacity: 0 },
        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
      ],
      { duration: ENTER_MS, easing: EASE_OUT }
    );
    previous.cancel();
    await anim.finished.catch(() => undefined);
  }

  /** Saves, flies out and brings in the next card; the card is busy until it is at rest */
  async function leave(exit: Exit): Promise<boolean> {
    busy = true;
    let result: MotionResult = 'declined';
    try {
      const flight = await commitAndFly(exit);
      if (!flight) return false;
      opts.flown?.(exit);
      await enter(flight);
      result = 'committed';
      return true;
    } finally {
      dx = dy = 0;
      busy = false;
      opts.motionEnd?.(result);
    }
  }

  /** Runs a full exit without a gesture (the rating buttons, Hide card and the keyboard) */
  async function run(exit: Exit): Promise<boolean> {
    if (busy) return false;
    if (dragging) abandon();
    opts.motionStart?.();
    dragFace = 'answer';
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
    dx = dy = 0;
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
      dragFace = opts.face();
      node.setPointerCapture(e.pointerId);
      node.style.willChange = 'transform';
      if (dragFace === 'question') node.style.transformOrigin = TURN_ORIGIN;
      opts.motionStart?.();
    }
    dx = x;
    dy = dragFace === 'answer' ? y * CROSS_GIVE : 0;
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
    dragging = false;
    if (e.type === 'pointerup') {
      // Where and when the finger actually lifted, not the last move it reported
      dx = e.clientX - startX;
      dy = dragFace === 'answer' ? (e.clientY - startY) * CROSS_GIVE : 0;
    }
    const v = releaseVelocity(samples, { x: e.clientX, y: e.clientY, t: e.timeStamp }, 'x');
    const acts = e.type === 'pointerup' && releaseActs(dx, v, width) && !locked(e.timeStamp) && opts.active();
    if (!acts) {
      await settle();
      opts.motionEnd?.('returned');
      return;
    }
    if (dragFace === 'question') {
      const fromDeg = still() ? 0 : turnAngle(dx, width);
      opts.turn(sideOf(dx), fromDeg);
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
    void settle();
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
