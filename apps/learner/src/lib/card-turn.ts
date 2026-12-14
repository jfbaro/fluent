/**
 * How the study card moves (docs/decisions/0100-the-face-flies-up.md and 0072-swipes-slide-away.md).
 *
 * - A turn between the faces moves only the words: a tap, Space or Enter, or Show meaning. A still copy of the face
 *   being left flies up and fades, and the other face, already rendered underneath, rises in after it. The card and
 *   its buttons stay where they are. The welcome card turns the same way.
 * - A rating or a hide slides the card away the way its swipe goes. Under the finger the card follows it, tilting a
 *   little sideways as a card held in the hand does; let go, it carries on off the screen at the finger's speed while
 *   the rating is saved, and the next card rises in from beneath. Undo slides the card back in from where it left.
 * - Reduce Motion fades every motion where the card is: opacity only.
 *
 * Only transform and opacity move, so the study state never waits for the motion. The card's size is read once, when
 * a motion starts.
 */
import type { Exit } from './gestures.ts';
import {
  DUR_FACE_IN_MS,
  DUR_FAST_MS,
  DUR_MS,
  DUR_SLOW_MS,
  DUR_TURN_MS,
  EASE_FOLLOW,
  EASE_IN,
  EASE_OUT,
  EASE_SPRING,
  FACE_LIFT_PX,
  FACE_RISE_PX
} from './motion.ts';
import { prefersReducedMotion } from './platform.ts';

/** How the card leaves and comes back: it slides, or it fades with Reduce Motion */
export type SlideMotion = 'slide' | 'fade';

/** Where a card leaving goes: toward a side, up or down */
export type Way = Exit;

/** A card sliding away, or back in for Undo */
export interface Flight {
  way: Way;
  mode: SlideMotion;
  /** Where the finger let go: pixels along the swipe, or the share faded with Reduce Motion; 0 for a button or key */
  offset: number;
  /** How fast the finger was going along the swipe at release, in px/ms; 0 for a button or key */
  speed: number;
  /** Half the card's size along the swipe: its width sideways, its height up and down */
  reach: number;
}

/** How far a card dragged sideways by its own width tilts, in degrees, as a card held in the hand does */
const TILT_DEG = 7;
/** A card leaving goes at least this fast, in px/ms, so a slow release or a button never drags it off */
const MIN_FLIGHT_SPEED = 1.8;
/** How far past the screen's size a leaving card goes, so its tilted corners are gone too */
const BEYOND = 1.15;
/** The scale the next card rises from, as if it was lying under the one that left */
const UNDER_SCALE = 0.95;
/** The part of the study card that holds a face's words, which a turn moves; the buttons under it stay */
const FACE = '.reading';

/** Up and down move along the level axis */
const level = (way: Way) => way === 'up' || way === 'down';

/** -1 toward the left or up, 1 toward the right or down: the sign of the finger's travel on screen */
export const signOf = (way: Way) => (way === 'left' || way === 'up' ? -1 : 1);

/** Half of `card`'s size across a motion toward `way`; read once, when the motion starts */
export function reachOf(card: HTMLElement, way: Way): number {
  return (level(way) ? card.offsetHeight : card.offsetWidth) / 2;
}

/** One part of a turn between the faces: its keyframes and timing */
type FaceMotion = [[Keyframe, Keyframe], KeyframeAnimationOptions];

/** Moved `y` px down, or up when negative */
const raised = (y: number) => `translate3d(0, ${y}px, 0)`;

/**
 * A turn between the faces (decision 0100): the face it leaves (`away`) flies up and fades, speeding up as it goes,
 * and the face it brings (`into`) rises a little into its place after it. With Reduce Motion they cross-fade where
 * they are. The face left keeps its last frame until it is removed or moves again; the face brought shows its first
 * frame from the start, so the two never show at rest together.
 */
export function faceTurn(fades: boolean): { away: FaceMotion; into: FaceMotion } {
  if (fades)
    return {
      away: [[{ opacity: 1 }, { opacity: 0 }], { duration: DUR_FAST_MS, fill: 'forwards' }],
      into: [[{ opacity: 0 }, { opacity: 1 }], { duration: DUR_FAST_MS, fill: 'backwards' }]
    };
  return {
    away: [
      [
        { transform: raised(0), opacity: 1 },
        { transform: raised(-FACE_LIFT_PX), opacity: 0 }
      ],
      { duration: DUR_MS, easing: EASE_IN, fill: 'forwards' }
    ],
    into: [
      [
        { transform: raised(FACE_RISE_PX), opacity: 0 },
        { transform: raised(0), opacity: 1 }
      ],
      { duration: DUR_FACE_IN_MS, delay: DUR_TURN_MS - DUR_FACE_IN_MS, easing: EASE_OUT, fill: 'backwards' }
    ]
  };
}

/** Turns from the face `leaving` to the face `coming`, both already on the screen: the study card and the welcome card */
export function swapFaces(leaving: HTMLElement, coming: HTMLElement): Animation[] {
  const { away, into } = faceTurn(prefersReducedMotion());
  return [leaving.animate(...away), coming.animate(...into)];
}

/**
 * The card moved `offset` px along `way`'s axis, by the finger or on its way off the screen. Sideways it tilts toward
 * the finger, a little more the further it goes; up and down it stays level.
 */
export function slid(way: Way, offset: number, reach: number): string {
  if (level(way)) return `translate3d(0, ${offset}px, 0) rotate(0deg)`;
  const tilt = TILT_DEG * Math.max(-1, Math.min(1, offset / (2 * reach)));
  return `translate3d(${offset}px, 0, 0) rotate(${tilt}deg)`;
}

/** How far a card goes along `way` to be off the screen, in px, from where it rests */
function offScreen(way: Way): number {
  return BEYOND * (level(way) ? innerHeight : innerWidth);
}

/**
 * How long the rest of a card's way off the screen takes: at the finger's speed when it let go, never slower than
 * a quick toss, and within the usual lengths of a motion
 */
export function flightTime(offset: number, speed: number, distance: number): number {
  const left = Math.max(0, distance - Math.abs(offset));
  const ms = left / Math.max(Math.abs(speed), MIN_FLIGHT_SPEED);
  return Math.round(Math.min(DUR_SLOW_MS, Math.max(DUR_FAST_MS, ms)));
}

/**
 * Sends `node` off the screen from where the finger let it go, or fades it with Reduce Motion. A rating holds the
 * real card there until its save is done.
 */
export function fly(node: HTMLElement, { way, mode, offset, speed, reach }: Flight): Animation {
  if (mode === 'fade') return node.animate([{ opacity: 1 - offset }, { opacity: 0 }], DUR_FAST_MS);
  const distance = offScreen(way);
  return node.animate(
    [{ transform: slid(way, offset, reach) }, { transform: slid(way, signOf(way) * distance, reach) }],
    {
      duration: flightTime(offset, speed, distance),
      easing: speed ? EASE_FOLLOW : EASE_IN,
      fill: 'forwards'
    }
  );
}

export class CardTurn {
  private running: Animation[] = [];

  /** How the next rating, hide or Undo moves, read once as it starts */
  slideMode(): SlideMotion {
    return prefersReducedMotion() ? 'fade' : 'slide';
  }

  /** Whether a turn or an arrival is still moving */
  get busy(): boolean {
    return this.running.length > 0;
  }

  /** Ends a motion in progress at once, so an action that arrives mid-turn never acts on a card seen edge-on */
  land(): void {
    for (const a of this.running) a.finish();
    this.running = [];
  }

  /** Springs a card let go short of acting back to rest, from where the finger left it */
  async settle(node: HTMLElement, way: Way, reach: number): Promise<void> {
    if (!node.style.transform) return;
    const back = node.animate([{ transform: node.style.transform }, { transform: slid(way, 0, reach) }], {
      duration: DUR_MS,
      easing: EASE_SPRING
    });
    this.running = [back];
    await back.finished.catch(() => undefined);
    if (this.running[0] === back) this.running = [];
  }

  /**
   * Lays a still, inert copy of the card's current face over the card, or `under` it for Undo, where the card comes
   * back on top. Call it before the face changes; the copy is hidden from assistive technology and removed when the
   * motion ends or is landed. A turn shows only the copy's words (its `turning` class, styled in Study.svelte).
   */
  cover(card: HTMLElement, under = false): HTMLElement {
    this.land();
    const copy = document.createElement('div');
    copy.className = card.className;
    copy.classList.add('card-copy');
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    for (const child of card.children) copy.append(child.cloneNode(true));
    for (const el of copy.querySelectorAll('[class]')) el.classList.remove('show');
    if (under) card.before(copy);
    else card.after(copy);
    // A copy starts unscrolled: show the face as the learner left it, even halfway down a long answer.
    const copied = copy.querySelectorAll('*');
    card.querySelectorAll('*').forEach((el, i) => {
      if (el.scrollTop > 0 && copied[i]) copied[i].scrollTop = el.scrollTop;
    });
    return copy;
  }

  /** The next card rises in from beneath the one that left, or fades in with Reduce Motion */
  async arrive(card: HTMLElement, mode: SlideMotion): Promise<void> {
    const frames =
      mode === 'fade'
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { transform: `scale(${UNDER_SCALE})`, opacity: 0 },
            { transform: 'scale(1)', opacity: 1 }
          ];
    await this.track([
      card.animate(frames, { duration: mode === 'fade' ? DUR_FAST_MS : DUR_MS, easing: EASE_OUT, fill: 'backwards' })
    ]);
  }

  /**
   * Undo: the card slides back in from where it left (`flight.way`) over a still copy of the card it replaces, which
   * sinks back beneath; the copy is removed at the end
   */
  async comeBack(card: HTMLElement, copy: HTMLElement, flight: Flight): Promise<void> {
    const { way, mode, reach } = flight;
    const fades = mode === 'fade';
    const sinking = copy.animate(
      fades
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { transform: 'scale(1)', opacity: 1 },
            { transform: `scale(${UNDER_SCALE})`, opacity: 0 }
          ],
      { duration: DUR_FAST_MS, easing: EASE_IN, fill: 'forwards' }
    );
    const back = card.animate(
      fades
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ transform: slid(way, signOf(way) * offScreen(way), reach) }, { transform: slid(way, 0, reach) }],
      { duration: fades ? DUR_FAST_MS : DUR_SLOW_MS, easing: EASE_OUT, fill: 'backwards' }
    );
    try {
      await this.track([sinking, back]);
    } finally {
      copy.remove();
    }
  }

  /**
   * Turns from the covering copy to the face beneath it (decision 0100): the copy's words fly up and fade, the card's
   * new words rise in, and the card itself and its buttons stay still. The copy is removed at the end.
   */
  async play(card: HTMLElement, copy: HTMLElement): Promise<void> {
    copy.classList.add('turning');
    const face = (el: HTMLElement) => el.querySelector<HTMLElement>(FACE) ?? el;
    try {
      await this.track(swapFaces(face(copy), face(card)));
    } finally {
      copy.remove();
    }
  }

  /** Keeps `motions` as the ones running until the last of them ends, unless another motion took over */
  private async track(motions: Animation[]): Promise<void> {
    this.running = motions;
    const last = motions.at(-1)!;
    await last.finished.catch(() => undefined);
    if (this.running.includes(last)) this.running = [];
  }
}
