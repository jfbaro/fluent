/**
 * How the study card moves (docs/decisions/0059-card-turns-both-ways.md, which keeps 0021: the card turns over).
 *
 * - Coin: the card turns like a coin around its middle. A tap lays a still copy of the face being left over the card;
 *   the copy turns away to edge-on and the other face, already rendered underneath, turns in. A swipe turns the real
 *   card under the finger; on release it carries on to edge-on while the rating is saved, and the next card turns in
 *   from the opposite edge. Sideways it turns around the upright axis, up around the level one. Undo runs it backwards.
 * - Slide, when the learner turns Coin animations off: the same steps as a short slide and fade.
 * - Fade, with Reduce Motion, and for Hide, which has no side: opacity only.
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
  DUR_TURN_MS,
  EASE_FOLLOW,
  EASE_IN,
  EASE_LAND,
  EASE_OUT,
  EASE_SPRING
} from './motion.ts';
import { prefersReducedMotion } from './platform.ts';

export type CardMotion = 'coin' | 'slide' | 'fade';

/** Where a motion goes: a card leaving, or a face turning away, toward a side, up or down */
export type Way = Exit;

export interface TurnStart {
  way: Way;
  /** How far the finger already took the card: degrees for a coin, pixels for a slide, the share faded for a fade */
  from: number;
  mode: CardMotion;
  /** Half the card's size across the turn: its width sideways, its height up and down */
  reach: number;
}

const EDGE_DEG = 90;
const HALF_MS = DUR_TURN_MS / 2;

/** Up and down turn around the level axis */
const level = (way: Way) => way === 'up' || way === 'down';

/** -1 toward the left or up, 1 toward the right or down: the sign of the finger's travel on screen */
export const signOf = (way: Way) => (way === 'left' || way === 'up' ? -1 : 1);

export function opposite(way: Way): Way {
  return way === 'left' ? 'right' : way === 'right' ? 'left' : way === 'up' ? 'down' : 'up';
}

/** Half of `card`'s size across a turn toward `way`; read once, when the motion starts */
export function reachOf(card: HTMLElement, way: Way): number {
  return (level(way) ? card.offsetHeight : card.offsetWidth) / 2;
}

/**
 * The card at `progress` along `way`'s axis: turned that many degrees for a coin, moved that many pixels for a slide.
 * A positive angle turns the card toward the right or down. As it turns, the card moves back by as much as its near
 * edge comes forward, so that edge never grows past where the card was.
 */
export function pose(mode: CardMotion, way: Way, progress: number, reach: number): string {
  if (mode === 'fade') return 'none';
  if (mode === 'slide') return level(way) ? `translate3d(0, ${progress}px, 0)` : `translate3d(${progress}px, 0, 0)`;
  const depth = reach * Math.abs(Math.sin((progress * Math.PI) / 180));
  const turn = level(way) ? `rotateX(${-progress}deg)` : `rotateY(${progress}deg)`;
  return `perspective(${CARD_PERSPECTIVE_PX}px) translateZ(${-depth}px) ${turn}`;
}

/** At release, only the part of the turn the finger has not done is left */
export function awayTime({ mode, from }: Pick<TurnStart, 'mode' | 'from'>): number {
  return mode === 'coin' ? HALF_MS * (1 - Math.min(1, Math.abs(from) / EDGE_DEG)) : DUR_FAST_MS;
}

/** From where the finger left the card to where it is gone: edge-on, slid away, or faded out */
function goingAway({ mode, way, from, reach }: TurnStart): Keyframe[] {
  const sign = signOf(way);
  if (mode === 'coin')
    return [{ transform: pose(mode, way, from, reach) }, { transform: pose(mode, way, sign * EDGE_DEG, reach) }];
  if (mode === 'slide')
    return [
      { transform: pose(mode, way, from, reach), opacity: 1 },
      { transform: pose(mode, way, from + sign * CARD_SLIDE_PX, reach), opacity: 0 }
    ];
  return [{ opacity: 1 - from }, { opacity: 0 }];
}

/** Sends `node` away from where the finger left it. A rating holds the real card there until its save is done. */
export function depart(node: HTMLElement, start: TurnStart): Animation {
  return node.animate(goingAway(start), {
    duration: awayTime(start),
    easing: start.from ? EASE_FOLLOW : EASE_IN,
    fill: 'forwards'
  });
}

export class CardTurn {
  private running: Animation[] = [];

  /** `coins`: whether the learner keeps Coin animations on (Settings › Study) */
  constructor(private readonly coins: () => boolean) {}

  /** The motion for the next action, read once as it starts. Hide (`fades`) has no side, so it fades. */
  mode(fades = false): CardMotion {
    if (fades || prefersReducedMotion()) return 'fade';
    return this.coins() ? 'coin' : 'slide';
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

  /** Springs a card let go short of acting back to rest, along the motion it followed */
  async settle(node: HTMLElement, mode: CardMotion, way: Way, reach: number): Promise<void> {
    if (mode === 'fade' || !node.style.transform) return;
    const back = node.animate([{ transform: node.style.transform }, { transform: pose(mode, way, 0, reach) }], {
      duration: DUR_MS,
      easing: EASE_SPRING
    });
    this.running = [back];
    await back.finished.catch(() => undefined);
    if (this.running[0] === back) this.running = [];
  }

  /**
   * Lays a still, inert copy of the card's current face over the card. Call it before the face changes; the copy is
   * hidden from assistive technology and removed when the turn ends or is landed.
   */
  cover(card: HTMLElement): HTMLElement {
    this.land();
    const copy = document.createElement('div');
    copy.className = card.className;
    copy.classList.add('card-copy');
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    for (const child of card.children) copy.append(child.cloneNode(true));
    for (const el of copy.querySelectorAll('[class]')) el.classList.remove('show');
    card.after(copy);
    // A copy starts unscrolled: show the face as the learner left it, even halfway down a long answer.
    const copied = copy.querySelectorAll('*');
    card.querySelectorAll('*').forEach((el, i) => {
      if (el.scrollTop > 0 && copied[i]) copied[i].scrollTop = el.scrollTop;
    });
    return copy;
  }

  /** Brings `card` in from the edge opposite `start.way`, after `away` has gone when it is a coin's first half */
  async enter(card: HTMLElement, start: TurnStart, away?: Animation): Promise<void> {
    const { mode } = start;
    const frames = goingAway({ ...start, way: opposite(start.way), from: 0 }).reverse();
    const incoming = card.animate(frames, {
      duration: mode === 'coin' ? HALF_MS : DUR_FAST_MS,
      delay: away && mode === 'coin' ? awayTime(start) : 0,
      easing: mode === 'coin' ? EASE_LAND : EASE_OUT,
      fill: 'backwards'
    });
    this.running = away ? [away, incoming] : [incoming];
    await incoming.finished.catch(() => undefined);
    if (this.running.includes(incoming)) this.running = [];
  }

  /** Turns from the covering copy to the face beneath it (a tap, or Undo), and removes the copy at the end */
  async play(card: HTMLElement, copy: HTMLElement, start: TurnStart): Promise<void> {
    try {
      await this.enter(card, start, depart(copy, start));
    } finally {
      copy.remove();
    }
  }
}
