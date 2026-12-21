/**
 * The study card's swipe (docs/decisions/0059-card-turns-both-ways.md, 0070-a-round-then-the-missed-cards.md and
 * 0072-swipes-slide-away.md).
 *
 * The same on both faces. The card follows the finger: a sideways drag heads for the rating its side carries
 * (lib/study/gestures.ts), a drag up for Mastered, and a drag down for Hide card. Released past the threshold, it
 * acts and the card slides away. Up and down are the card's only while its text fits: when the text scrolls, they belong to
 * scrolling and the buttons stay. A short touch that does not move is a tap.
 *
 * On touch screens the browser pans the live card sideways (0423). Passive touch events feed the same
 * axis, velocity and release logic as pointers. One requestAnimationFrame writes the tilt, label strength
 * and any movement the browser does not own. No Svelte or layout work per move. Commit and return animations use
 * the Web Animations API (lib/study/card-turn.ts).
 *
 * Semantics (docs/product/requirements.md, Gestures): follow the finger, show only the intended action, return an
 * ambiguous, reversed or interrupted drag to rest without recording it, and act once on release.
 */

import { fly, reachOf, slid, type CardTurn, type Flight, type SlideMotion } from './card-turn.ts';
import type { Exit } from './gestures.ts';
import { canPanCard } from '../platform/platform.ts';
import { hapticTick } from '../platform/haptics.ts';

/**
 * How a motion ended. `committed`: the card left and the next one entered. `returned`: a drag released short, back
 * at rest. `declined`: the commit said no.
 */
export type MotionResult = 'committed' | 'returned' | 'declined';

export interface SwipeOptions {
  /** Whether the card takes gestures now: a card is showing and no sheet is open */
  active: () => boolean;
  /** Whether a drag up or down is the card's: its text fits, so up and down are not needed to scroll it */
  verticalAllowed: () => boolean;
  /** A tap on the card, away from its buttons */
  tap?: () => void;
  /** The card's motion, shared with the turn a tap makes */
  turn: CardTurn;
  /** Saves what leaving through `exit` means. Resolve true to leave, false to return to rest. */
  commit: (exit: Exit) => Promise<boolean>;
  /** A save succeeded. Replace the live content beneath the departing face. */
  arriving: () => void;
  /** The card has left. Show its result and honour any queued Undo. */
  flown?: (exit: Exit) => void;
  /** Releases are not acted on until this performance.now() time (a turn never runs into a rating) */
  lockedUntil?: () => number;
  /** A drag took the card, or a run started: the card is about to move */
  motionStart?: () => void;
  /** The card is at rest again */
  motionEnd?: (result: MotionResult) => void;
}

// Native scrolling cancels the pointer. Track that one contact through its touchend instead.
const PAN = -2;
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
/** A release past this share of the card's width acts, however slow, up as well as sideways */
export const COMMIT_SHARE = 0.28;
/** A flick acts from this speed, in px/ms, once it has moved FLICK_MIN_PX */
const FLICK_SPEED = 0.55;
const FLICK_MIN_PX = 44;
/** A touch lifted within this time, without moving, is a tap */
const TAP_MS = 500;
/** The closest the top of a card dragged up comes to the top of the screen, in px, so its label stays in sight */
const TOP_GAP = 8;

/** How far a card can rise before its top reaches TOP_GAP from the top of the screen, in px; read when a drag starts */
export function headroomOf(card: HTMLElement): number {
  return card.getBoundingClientRect().top - TOP_GAP;
}

/**
 * Where a card dragged `travel` px up stands: with the finger at first, then slower as its top nears the top of the
 * screen, so the label at its top never leaves it
 */
export function risen(travel: number, headroom: number): number {
  return headroom <= 0 ? travel : -headroom * Math.tanh(-travel / headroom);
}
/** With Reduce Motion, the card fades at most this much under the finger, so it never looks frozen */
const MAX_FADE = 0.18;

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

/** A diagonal can leave tap range before it has a direction (0464). */
export function outsideTap(x: number, y: number): boolean {
  return Math.hypot(x, y) >= AXIS_SLOP;
}

/** The axis a drag of (x, y) locks to, or null while it is still too short or too diagonal to say */
export function axisOf(x: number, y: number): 'x' | 'y' | null {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (!outsideTap(x, y)) return null;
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

/** Where a drag of `travel` px along `axis` heads: a side, up, or down */
export function wayOf(axis: 'x' | 'y', travel: number): Exit {
  if (axis === 'x') return travel < 0 ? 'left' : 'right';
  return travel < 0 ? 'up' : 'down';
}

export function swipe(node: HTMLElement, options: SwipeOptions) {
  const rail = canPanCard() ? node.parentElement : null;
  function centre(): void {
    if (rail) rail.scrollLeft = rail.clientWidth;
  }
  rail?.classList.add('pan');
  centre();
  let opts = options;
  let pointerId: number | null = null;
  let onControl = false;
  let cancelledTap = false;
  let startX = 0;
  let startY = 0;
  let downAt = 0;
  /** The axis the drag locked to, and how far the finger has gone along it, in px */
  let axis: 'x' | 'y' = 'x';
  let travel = 0;
  /** The card's width, read once when a drag takes the card; it sets the distance that acts on both axes */
  let width = 0;
  /** Half the card's size along the drag, read with the width */
  let reach = 0;
  /** How far the card can rise before its top reaches TOP_GAP from the top of the screen, read with the width */
  let headroom = 0;
  let mode: SlideMotion = 'slide';
  let dragging = false;
  let frame = 0;
  let busy = false;
  /** Whether the drag is past the commit distance, for one haptic tick and one "Release to rate" per crossing */
  let armed = false;
  /** What the rating label shows now, so the DOM is only written when it changes */
  let labelWay = '';
  let labelArmed = '';
  const samples: PointerSample[] = [];

  function showLabel(way: string, isArmed: boolean): void {
    if (way !== labelWay) node.dataset.swipe = labelWay = way;
    const a = isArmed ? 'true' : '';
    if (a !== labelArmed) node.dataset.armed = labelArmed = a;
  }

  /**
   * How far the card has gone under the finger: pixels, or the share faded with Reduce Motion. Dragged up, it follows
   * the finger and then slows as its top nears the top of the screen, so the label at its top never leaves it.
   */
  function progress(): number {
    if (mode === 'fade') return Math.min(MAX_FADE, Math.abs(travel) / width);
    return axis === 'x' || travel >= 0 ? travel : risen(travel, headroom);
  }

  function paint(): void {
    frame = 0;
    const way = wayOf(axis, travel);
    if (mode === 'fade') node.style.opacity = String(1 - progress());
    else node.style.transform = slid(way, progress(), reach, pointerId === PAN);
    const moved = travel !== 0;
    node.style.setProperty('--swipe', moved ? String(Math.min(1, Math.abs(travel) / (width * COMMIT_SHARE))) : '0');
    showLabel(moved ? way : '', moved && armed);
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

  /** Springs back to rest from wherever the card is, along the same kind of motion it followed */
  function settle(): Promise<void> {
    const returning = opts.turn.settle(node, wayOf(axis, travel), reach);
    reset();
    return returning;
  }

  /**
   * The card starts leaving at once while the commit is saved, and the next card comes in once it is. A commit that
   * fails retraces the motion from where it is and returns to rest, so a rating that did not count never looks as if
   * it left. The card is busy until it is at rest.
   */
  async function leave(exit: Exit, start: Flight): Promise<boolean> {
    busy = true;
    let result: MotionResult = 'declined';
    try {
      const flight = fly(node, start);
      const ok = await opts.commit(exit).catch(() => false);
      if (!ok) {
        flight.reverse();
        await flight.finished.catch(() => undefined);
        flight.cancel();
        await settle();
        return false;
      }
      // Only the scheduler knows which expression comes next, and only after the write (0423).
      // Let the old face finish its original flight while the live one rises underneath.
      // A round summary has its own actions. Offer them only once the last card has left (R35).
      const outgoing = opts.active() ? opts.turn.depart(node, flight, start.mode) : null;
      if (!outgoing) await flight.finished.catch(() => undefined);
      reset();
      opts.arriving();
      const arrival = opts.turn.arrive(node, start.mode);
      if (outgoing) {
        await flight.finished.catch(() => undefined);
        outgoing.remove();
      }
      flight.cancel();
      opts.flown?.(exit);
      await arrival;
      result = 'committed';
      return true;
    } finally {
      travel = 0;
      busy = false;
      opts.motionEnd?.(result);
    }
  }

  /** Runs a full exit without a gesture (the rating buttons, Hide card and the keyboard) */
  async function run(exit: Exit): Promise<boolean> {
    if (busy) return false;
    if (dragging) abandon();
    opts.motionStart?.();
    mode = opts.turn.slideMode();
    return leave(exit, { way: exit, mode, offset: 0, speed: 0, reach: reachOf(node, exit) });
  }

  /** Drops a drag in progress without acting, for an action that arrives from somewhere else */
  function abandon(): void {
    if (pointerId === PAN) centre();
    else if (pointerId !== null && node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
    clearContact();
    dragging = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    reset();
    opts.motionEnd?.('returned');
  }

  /**
   * iOS Safari can still turn a drag that starts on scrollable text into a scroll and cancel the pointer. Once a drag
   * owns its axis, its touch moves are not the page's to use.
   */
  function guardReading(e: TouchEvent): void {
    if (dragging && e.cancelable) e.preventDefault();
  }

  function clearContact(): void {
    node.removeEventListener('touchmove', guardReading);
    pointerId = null;
  }

  function onTouch(e: TouchEvent): void {
    if (pointerId !== PAN) return;
    if (e.touches.length > 1 || e.type === 'touchcancel') return onBlur();
    if (e.type === 'touchmove') move(e.touches[0]!, e.timeStamp);
    if (e.type === 'touchend') void release(e.changedTouches[0]!, e.timeStamp, true);
  }

  function onDown(e: PointerEvent): void {
    if (!e.isPrimary) return onBlur();
    if (pointerId !== null || e.button !== 0) return;
    cancelledTap = false;
    if (busy || !opts.active()) return;
    const target = e.target as HTMLElement;
    if (target.closest('a, input, textarea, select, [data-no-swipe]')) return;
    // Every card button keeps its native click until the finger moves (0464).
    onControl = !!target.closest('button');
    const touch = e.pointerType === 'touch';
    pointerId = rail && touch && opts.verticalAllowed() && opts.turn.slideMode() === 'slide' ? PAN : e.pointerId;
    if (touch && pointerId !== PAN) node.addEventListener('touchmove', guardReading, { passive: false });
    startX = e.clientX;
    startY = e.clientY;
    downAt = e.timeStamp;
    travel = 0;
    dragging = false;
    armed = false;
    samples.length = 0;
    samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  }

  function onMove(e: PointerEvent): void {
    if (e.pointerId !== pointerId) return;
    move(e, e.timeStamp);
    if (dragging) e.preventDefault();
  }

  function move(e: Touch | PointerEvent, t: number): void {
    const x = e.clientX - startX;
    const y = e.clientY - startY;
    if (!dragging) {
      const locked = axisOf(x, y);
      if (locked || outsideTap(x, y)) cancelledTap = true;
      if (!locked) return;
      if (locked === 'y' && !opts.verticalAllowed()) {
        // While the text scrolls, up and down are the text's.
        clearContact();
        return;
      }
      axis = locked;
      dragging = true;
      width = node.offsetWidth || innerWidth;
      reach = axis === 'x' ? width / 2 : (node.offsetHeight || innerHeight) / 2;
      headroom = axis === 'y' ? headroomOf(node) : 0;
      mode = opts.turn.slideMode();
      if (pointerId !== PAN) node.setPointerCapture(pointerId!);
      node.style.willChange = mode === 'fade' ? 'opacity' : 'transform';
      opts.motionStart?.();
    }
    travel = axis === 'x' ? x : y;
    samples.push({ x: e.clientX, y: e.clientY, t });
    while (samples.length > 2 && t - samples[0]!.t > VELOCITY_WINDOW_MS) samples.shift();
    const past = Math.abs(travel) >= width * COMMIT_SHARE;
    if (past !== armed) {
      armed = past;
      if (past) hapticTick();
    }
    schedule();
  }

  function locked(at: number): boolean {
    return (opts.lockedUntil?.() ?? 0) > at;
  }

  function onUp(e: PointerEvent): void {
    if (e.pointerId === pointerId) void release(e, e.timeStamp, e.type === 'pointerup');
  }

  async function release(e: PointerEvent | Touch, t: number, lifted: boolean): Promise<void> {
    const panned = pointerId === PAN && rail;
    clearContact();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!dragging) {
      if (!lifted || outsideTap(e.clientX - startX, e.clientY - startY)) cancelledTap = true;
      if (!cancelledTap && !onControl && t - downAt < TAP_MS && !locked(t) && opts.active()) opts.tap?.();
      return;
    }
    if (lifted) travel = axis === 'x' ? e.clientX - startX : e.clientY - startY;
    const way = wayOf(axis, travel);
    const v = releaseVelocity(samples, { x: e.clientX, y: e.clientY, t }, axis);
    const acts = lifted && releaseActs(travel, v, width) && !locked(t) && opts.active();
    if (panned) {
      // The finger decides the action. The last visible position starts the spring or flight.
      if (axis === 'x') travel = panned.clientWidth - panned.scrollLeft;
      centre();
      node.style.transform = slid(way, progress(), reach);
    }
    if (!acts) {
      dragging = false;
      await settle();
      opts.motionEnd?.('returned');
      return;
    }
    const start: Flight = { way, mode, offset: progress(), speed: v, reach };
    dragging = false;
    await leave(way, start);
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
    if (pointerId !== null) cancelledTap = true;
    if (!dragging) {
      clearContact();
      return;
    }
    abandon();
  }

  // A browser may still click the starting button after a return or a cancelled touch.
  // A new press starts fresh. Keyboard and assistive clicks have no click count.
  function onClick(e: MouseEvent): void {
    if (!cancelledTap || !e.detail) return;
    e.preventDefault();
    e.stopPropagation();
  }

  node.addEventListener('click', onClick, true);
  node.addEventListener('pointerdown', onDown);
  node.addEventListener('pointermove', onMove, { passive: false });
  node.addEventListener('pointerup', onUp);
  node.addEventListener('pointercancel', onUp);
  node.addEventListener('lostpointercapture', onLostCapture);
  const touches = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
  if (rail) for (const name of touches) node.addEventListener(name, onTouch, { passive: true });
  addEventListener('blur', onBlur);
  (node as SwipeNode).swipeRun = run;

  return {
    update(next: SwipeOptions) {
      opts = next;
    },
    destroy() {
      node.removeEventListener('click', onClick, true);
      node.removeEventListener('pointerdown', onDown);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerup', onUp);
      node.removeEventListener('pointercancel', onUp);
      node.removeEventListener('lostpointercapture', onLostCapture);
      clearContact();
      if (rail) for (const name of touches) node.removeEventListener(name, onTouch);
      removeEventListener('blur', onBlur);
      if (frame) cancelAnimationFrame(frame);
    }
  };
}

export type SwipeNode = HTMLElement & { swipeRun?: (exit: Exit) => Promise<boolean> };
