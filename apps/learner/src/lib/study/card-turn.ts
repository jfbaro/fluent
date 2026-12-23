/**
 * How the study card moves (docs/decisions/0127-the-card-turns-like-a-coin-again.md, which brings back the coin of
 * 0021 and 0059 for a turn only; 0072 keeps every swipe sliding).
 *
 * - A turn between the faces is the only coin: a tap, Space or Enter, or Show meaning. A still copy of the face being
 *   left turns away to edge-on and the other face, already rendered underneath, turns in from the other edge. The
 *   welcome card turns the same way (`turnFaces`, from the same numbers).
 * - A rating or a hide slides the card away the way its swipe goes. Under the finger the card follows it, tilting a
 *   little sideways as a card held in the hand does; let go, it carries on off the screen at the finger's speed while
 *   the rating is saved. The next card comes up, opaque, from the card lying beneath (the stack, decision 0470). Undo
 *   slides the card back in from where it left while the one it replaces sinks back onto the stack.
 * - Reduce Motion fades every motion where the card is: opacity only.
 *
 * Only transform and opacity move, so the study state never waits for the motion, and the motions run on the
 * compositor. The card's size is read once, when a motion starts.
 */
import type { Exit } from './gestures.ts';
import {
  CARD_PERSPECTIVE_PX,
  DUR_FAST_MS,
  DUR_MS,
  DUR_SLOW_MS,
  DUR_TURN_MS,
  EASE_FOLLOW,
  EASE_IN,
  EASE_LAND,
  EASE_OUT,
  EASE_SPRING
} from '../motion.ts';
import { prefersReducedMotion } from '../platform/platform.ts';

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

const EDGE_DEG = 90;
const HALF_MS = DUR_TURN_MS / 2;
/** How far a card dragged sideways by its own width tilts, in degrees, as a card held in the hand does */
const TILT_DEG = 7;
/** A card leaving goes at least this fast, in px/ms, so a slow release or a button never drags it off */
const MIN_FLIGHT_SPEED = 1.8;
/** How far past the screen's size a leaving card goes, so its tilted corners are gone too */
const BEYOND = 1.15;
/** The scale the next card rises from when no card lies beneath to start from */
const UNDER_SCALE = 0.95;

/** Up and down move along the level axis */
const level = (way: Way) => way === 'up' || way === 'down';

/** -1 toward the left or up, 1 toward the right or down: the sign of the finger's travel on screen */
export const signOf = (way: Way) => (way === 'left' || way === 'up' ? -1 : 1);

/** Half of `card`'s size across a motion toward `way`; read once, when the motion starts */
export function reachOf(card: HTMLElement, way: Way): number {
  return (level(way) ? card.offsetHeight : card.offsetWidth) / 2;
}

/** How the card turns between its faces: like a coin, or a cross-fade with Reduce Motion */
export type CardMotion = 'coin' | 'fade';

export interface TurnStart {
  way: Way;
  mode: CardMotion;
  /** Half the card's size across the turn: its width sideways, its height up and down */
  reach: number;
}

/** The turn reads Reduce Motion once, as it starts */
export const turnMode = (): CardMotion => (prefersReducedMotion() ? 'fade' : 'coin');

export function opposite(way: Way): Way {
  return way === 'left' ? 'right' : way === 'right' ? 'left' : way === 'up' ? 'down' : 'up';
}

/**
 * The card turned `angle` degrees toward `way` like a coin. A positive angle turns it toward the right or down. As it
 * turns, the card moves back by as much as its near edge comes forward, so that edge never grows past where it was.
 * One `transform`, so the turn runs on the compositor and never touches layout.
 */
export function pose(way: Way, angle: number, reach: number): string {
  const depth = reach * Math.abs(Math.sin((angle * Math.PI) / 180));
  const turn = level(way) ? `rotateX(${-angle}deg)` : `rotateY(${angle}deg)`;
  return `perspective(${CARD_PERSPECTIVE_PX}px) translateZ(${-depth}px) ${turn}`;
}

/** A face turning away from rest: to edge-on, or faded out with Reduce Motion */
function goingAway({ mode, way, reach }: TurnStart): Keyframe[] {
  if (mode === 'fade') return [{ opacity: 1 }, { opacity: 0 }];
  return [{ transform: pose(way, 0, reach) }, { transform: pose(way, signOf(way) * EDGE_DEG, reach) }];
}

/** How long a face takes to turn away: half a coin turn, or a quick fade */
const awayTime = (mode: CardMotion) => (mode === 'coin' ? HALF_MS : DUR_FAST_MS);

/** The other face coming in from the edge opposite `start.way`, after the first has turned to edge-on */
function comingIn(start: TurnStart): [Keyframe[], KeyframeAnimationOptions] {
  const { mode } = start;
  const frames = goingAway({ ...start, way: opposite(start.way) }).reverse();
  return [
    frames,
    {
      duration: awayTime(mode),
      delay: mode === 'coin' ? awayTime(mode) : 0,
      easing: mode === 'coin' ? EASE_LAND : EASE_OUT,
      fill: 'backwards'
    }
  ];
}

/**
 * Turns `card` itself, for a card that has no copy to lay over it (the welcome's card to try, decision 0079): it
 * turns away to edge-on, `change` swaps its face while it cannot be seen, and it turns in from the other edge. Resolves
 * when the card is at rest.
 */
export async function turnInPlace(card: HTMLElement, way: Way, change: () => Promise<void>): Promise<void> {
  const start: TurnStart = { way, mode: turnMode(), reach: reachOf(card, way) };
  const away = card.animate(goingAway(start), { duration: awayTime(start.mode), easing: EASE_IN, fill: 'forwards' });
  await away.finished.catch(() => undefined);
  await change();
  const incoming = card.animate(...comingIn(start));
  away.cancel();
  await incoming.finished.catch(() => undefined);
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
  /** The card lying beneath the live one (decision 0470): the next card comes up from where it lies */
  stack: HTMLElement | null = null;

  /**
   * Where the card beneath lies now, as one transform the live card can start from: smaller and a little lower, or
   * lifted toward the top while a drag is on. Read once per motion, before the face changes.
   */
  stackPose(): string {
    // Until it draws the next frame, Safari answers for a lift that has just ended with a place from early in it (R583)
    const now = performance.now();
    for (const lift of this.stack?.getAnimations() ?? []) {
      const end = Number(lift.startTime) + Number(lift.effect?.getComputedTiming().endTime);
      if (lift.startTime !== null && now >= end) lift.finish();
    }
    const pose = this.stack ? getComputedStyle(this.stack).transform : 'none';
    if (pose === 'none') return `scale(${UNDER_SCALE})`;
    const m = new DOMMatrixReadOnly(pose);
    return `translate3d(0, ${m.f}px, 0) scale(${m.a})`;
  }

  /** How the next turn between the faces moves, read once as it starts */
  mode(): CardMotion {
    return turnMode();
  }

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
   * motion ends or is landed.
   */
  cover(card: HTMLElement, under = false): HTMLElement {
    this.land();
    const copy = document.createElement('div');
    copy.className = card.className;
    copy.classList.add('card-copy');
    copy.setAttribute('aria-hidden', 'true');
    // The face is already fitted: the word fitter has nothing to measure here (0560)
    copy.dataset.still = '';
    copy.inert = true;
    for (const child of card.children) copy.append(child.cloneNode(true));
    for (const el of copy.querySelectorAll('[class]')) el.classList.remove('show');
    if (under) card.before(copy);
    else card.after(copy);
    // A copy starts unscrolled: show the face as the learner left it, even halfway down a long answer.
    if (card.classList.contains('text-scrolls')) {
      copy.scrollTop = card.scrollTop;
      const reading = copy.querySelector('.reading');
      if (reading) reading.scrollTop = card.querySelector('.reading')!.scrollTop;
    }
    return copy;
  }

  /**
   * Keeps the speed and elapsed time of the slide on a copy of the face that leaves, so the live card can take the
   * next face beneath it (0423). The copy looks exactly as the card did when the finger let go: its swipe label and
   * its shadow go with it, so nothing changes on screen at the release (decision 0470).
   */
  depart(card: HTMLElement, flight: Animation, mode: SlideMotion): HTMLElement | null {
    if (mode === 'fade' || flight.playState === 'finished' || !(flight.effect instanceof KeyframeEffect)) return null;
    const leaving = this.cover(card);
    const { swipe, armed } = card.dataset;
    if (swipe) leaving.dataset.swipe = swipe;
    if (armed) leaving.dataset.armed = armed;
    const shown = card.style.getPropertyValue('--swipe');
    if (shown) leaving.style.setProperty('--swipe', shown);
    flight.effect.target = leaving;
    return leaving;
  }

  /**
   * The next card comes up from the card beneath, opaque all the way so nothing shows through it, from `from` (where
   * that card lay, read before the face changed) to rest. With Reduce Motion it fades in where it is.
   */
  async arrive(card: HTMLElement, mode: SlideMotion, from = this.stackPose()): Promise<void> {
    const frames =
      mode === 'fade' ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: from }, { transform: 'scale(1)' }];
    await this.track([
      card.animate(frames, { duration: mode === 'fade' ? DUR_FAST_MS : DUR_MS, easing: EASE_OUT, fill: 'backwards' })
    ]);
  }

  /**
   * Undo: the card slides back in from where it left (`flight.way`) over a still copy of the card it replaces, which
   * sinks back onto the stack, opaque, so the copy is removed where the card beneath already lies
   */
  async comeBack(card: HTMLElement, copy: HTMLElement, flight: Flight): Promise<void> {
    const { way, mode, reach } = flight;
    const fades = mode === 'fade';
    const sinking = copy.animate(
      fades ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'scale(1)' }, { transform: this.stackPose() }],
      { duration: fades ? DUR_FAST_MS : DUR_SLOW_MS, easing: fades ? EASE_IN : EASE_OUT, fill: 'forwards' }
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

  /** Turns from the covering copy to the face beneath it, and removes the copy at the end */
  async play(card: HTMLElement, copy: HTMLElement, start: TurnStart): Promise<void> {
    const away = copy.animate(goingAway(start), {
      duration: awayTime(start.mode),
      easing: EASE_IN,
      fill: 'forwards'
    });
    try {
      await this.track([away, card.animate(...comingIn(start))]);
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
