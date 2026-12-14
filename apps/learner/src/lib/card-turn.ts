/**
 * How the study card moves (docs/decisions/0072-swipes-slide-away.md, which amends 0059 and keeps 0021: the card
 * turns over like a coin).
 *
 * - A turn between the faces is the only coin: a tap, Space or Enter, or Missed it on a front not turned yet. A still
 *   copy of the face being left turns away to edge-on and the other face, already rendered underneath, turns in. With
 *   Coin animations off it is a short slide and fade instead.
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
  CARD_PERSPECTIVE_PX,
  CARD_SLIDE_PX,
  DUR_FAST_MS,
  DUR_MS,
  DUR_SLOW_MS,
  DUR_TURN_MS,
  EASE_FOLLOW,
  EASE_IN,
  EASE_LAND,
  EASE_OUT,
  EASE_SPRING
} from './motion.ts';
import { prefersReducedMotion } from './platform.ts';

/** How the card turns between its faces */
export type CardMotion = 'coin' | 'slide' | 'fade';

/** How the card leaves and comes back: it slides, or it fades with Reduce Motion */
export type SlideMotion = 'slide' | 'fade';

/** Where a motion goes: a card leaving, or a face turning away, toward a side, up or down */
export type Way = Exit;

export interface TurnStart {
  way: Way;
  mode: CardMotion;
  /** Half the card's size across the turn: its width sideways, its height up and down */
  reach: number;
  /**
   * Where the finger held the card when a swipe turned it instead of rating it: pixels along the swipe, or the share
   * faded with Reduce Motion
   */
  held?: number;
}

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
/** The scale the next card rises from, as if it was lying under the one that left */
const UNDER_SCALE = 0.95;

/** Up and down move along the level axis */
const level = (way: Way) => way === 'up' || way === 'down';

/** -1 toward the left or up, 1 toward the right or down: the sign of the finger's travel on screen */
export const signOf = (way: Way) => (way === 'left' || way === 'up' ? -1 : 1);

export function opposite(way: Way): Way {
  return way === 'left' ? 'right' : way === 'right' ? 'left' : way === 'up' ? 'down' : 'up';
}

/** Half of `card`'s size across a motion toward `way`; read once, when the motion starts */
export function reachOf(card: HTMLElement, way: Way): number {
  return (level(way) ? card.offsetHeight : card.offsetWidth) / 2;
}

/**
 * The card turned `angle` degrees toward `way` like a coin. A positive angle turns it toward the right or down. As it
 * turns, the card moves back by as much as its near edge comes forward, so that edge never grows past where it was.
 * With Coin animations off, `angle` is pixels of a short slide instead.
 */
export function pose(mode: CardMotion, way: Way, angle: number, reach: number): string {
  if (mode === 'fade') return 'none';
  if (mode === 'slide') return level(way) ? `translate3d(0, ${angle}px, 0)` : `translate3d(${angle}px, 0, 0)`;
  const depth = reach * Math.abs(Math.sin((angle * Math.PI) / 180));
  const turn = level(way) ? `rotateX(${-angle}deg)` : `rotateY(${angle}deg)`;
  return `perspective(${CARD_PERSPECTIVE_PX}px) translateZ(${-depth}px) ${turn}`;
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

/** A face turning away from where the finger held it, or from rest: to edge-on, slid away, or faded out */
function goingAway({ mode, way, reach, held = 0 }: TurnStart): Keyframe[] {
  const sign = signOf(way);
  if (mode === 'fade') return [{ opacity: 1 - held }, { opacity: 0 }];
  if (held && mode === 'coin')
    // One list of functions at both ends, so the card comes back to the middle as it turns
    return [
      { transform: `${slid(way, held, reach)} ${pose(mode, way, 0, reach)}` },
      { transform: `${slid(way, 0, reach)} ${pose(mode, way, sign * EDGE_DEG, reach)}` }
    ];
  if (held)
    return [
      { transform: slid(way, held, reach), opacity: 1 },
      { transform: slid(way, sign * CARD_SLIDE_PX, reach), opacity: 0 }
    ];
  if (mode === 'coin')
    return [{ transform: pose(mode, way, 0, reach) }, { transform: pose(mode, way, sign * EDGE_DEG, reach) }];
  return [
    { transform: pose(mode, way, 0, reach), opacity: 1 },
    { transform: pose(mode, way, sign * CARD_SLIDE_PX, reach), opacity: 0 }
  ];
}

/** How long a face takes to turn away: half a coin turn, or a quick slide or fade */
const awayTime = (mode: CardMotion) => (mode === 'coin' ? HALF_MS : DUR_FAST_MS);

export class CardTurn {
  private running: Animation[] = [];

  /** `coins`: whether the learner keeps Coin animations on (Settings › Study) */
  constructor(private readonly coins: () => boolean) {}

  /** How the next turn between the faces moves, read once as it starts */
  mode(): CardMotion {
    if (prefersReducedMotion()) return 'fade';
    return this.coins() ? 'coin' : 'slide';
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

  /** Brings the other face in from the edge opposite `start.way`, after `away` has turned to edge-on */
  private async enter(card: HTMLElement, start: TurnStart, away: Animation): Promise<void> {
    const { mode } = start;
    const frames = goingAway({ ...start, way: opposite(start.way), held: 0 }).reverse();
    const incoming = card.animate(frames, {
      duration: mode === 'coin' ? HALF_MS : DUR_FAST_MS,
      delay: mode === 'coin' ? awayTime(mode) : 0,
      easing: mode === 'coin' ? EASE_LAND : EASE_OUT,
      fill: 'backwards'
    });
    await this.track([away, incoming]);
  }

  /** Turns from the covering copy to the face beneath it, and removes the copy at the end */
  async play(card: HTMLElement, copy: HTMLElement, start: TurnStart): Promise<void> {
    const away = copy.animate(goingAway(start), {
      duration: awayTime(start.mode),
      easing: start.held ? EASE_FOLLOW : EASE_IN,
      fill: 'forwards'
    });
    try {
      await this.enter(card, start, away);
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
