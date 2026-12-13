/** One turn for revealing, rating and undoing a rating (decision 0056). */
import type { Side } from './gestures.ts';
import {
  CARD_DEPTH_PX,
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

export type Exit = Side | 'down';
export type CardMotion = 'coin' | 'slide' | 'fade';

/** Progress is the signed angle in degrees, the signed travel in pixels or the fraction faded. */
export interface TurnStart {
  side: Exit;
  from: number;
  mode: CardMotion;
}

const EDGE = 90;
const HALF_MS = DUR_TURN_MS / 2;

function direction(side: Exit): number {
  return side === 'left' ? -1 : 1;
}

export function pose(mode: CardMotion, progress: number): string {
  if (mode !== 'coin') return `translate3d(${progress}px, 0, 0)`;
  // The near edge comes toward the reader by half the width times sin(angle). Give it that much
  // room so the corners stay clear of the top bar and home indicator, even on a 430 pt phone.
  const depth = CARD_DEPTH_PX * Math.abs(Math.sin((progress * Math.PI) / 180));
  return `perspective(${CARD_PERSPECTIVE_PX}px) translateZ(${-depth}px) rotateY(${progress}deg)`;
}

/** At release, only the part of the turn the finger has left to do remains. */
export function awayTime({ mode, from }: TurnStart): number {
  return mode === 'coin' ? HALF_MS * (1 - Math.min(1, Math.abs(from) / EDGE)) : DUR_FAST_MS;
}

function halfTurn(mode: CardMotion, way: number, from = 0): Keyframe[] {
  if (mode === 'coin') return [{ transform: pose(mode, from) }, { transform: pose(mode, way * EDGE) }];
  if (mode === 'slide')
    return [
      { transform: pose(mode, from), opacity: 1 },
      { transform: pose(mode, from + way * CARD_SLIDE_PX), opacity: 0 }
    ];
  return [{ opacity: 1 - from }, { opacity: 0 }];
}

/** A rating leaves the real card on its edge until the write succeeds. A reveal turns an inert copy away. */
export function depart(node: HTMLElement, start: TurnStart): Animation {
  const { mode, side, from } = start;
  return node.animate(halfTurn(mode, direction(side), from), {
    duration: awayTime(start),
    easing: from ? EASE_FOLLOW : EASE_IN,
    fill: 'forwards'
  });
}

export class CardTurn {
  private running: Animation[] = [];

  constructor(private readonly coins: () => boolean) {}

  /** Read the OS preference once per gesture, outside the frame loop. Hide has no left or right side. */
  mode(side?: Exit): CardMotion {
    if (side === 'down' || prefersReducedMotion()) return 'fade';
    return this.coins() ? 'coin' : 'slide';
  }

  /** Finish an arrival or return before another action takes the card. */
  land(): void {
    for (const a of this.running) a.finish();
    this.running = [];
  }

  async settle(node: HTMLElement, mode: CardMotion): Promise<void> {
    if (mode === 'fade' || !node.style.transform) return;
    const back = node.animate([{ transform: node.style.transform }, { transform: pose(mode, 0) }], {
      duration: DUR_MS,
      easing: EASE_SPRING
    });
    this.running = [back];
    await back.finished.catch(() => undefined);
    if (this.running[0] === back) this.running = [];
  }

  /** A still copy hides the content change. No duplicate controls reach the learner or a screen reader. */
  cover(card: HTMLElement): HTMLElement {
    this.land();
    const copy = document.createElement('div');
    copy.className = card.className;
    copy.classList.add('front-copy');
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    for (const child of card.children) copy.append(child.cloneNode(true));
    for (const el of copy.querySelectorAll('[class]')) el.classList.remove('show');
    card.after(copy);
    return copy;
  }

  /** Turn in from the opposite edge. Both faces always face the reader. */
  async enter(card: HTMLElement, start: TurnStart, away?: Animation): Promise<void> {
    const { mode, side } = start;
    const frames = halfTurn(mode, -direction(side)).reverse();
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

  /** Reveal or Undo. The real face changes immediately underneath the copy. */
  async play(card: HTMLElement, copy: HTMLElement, start: TurnStart): Promise<void> {
    try {
      await this.enter(card, start, depart(copy, start));
    } finally {
      copy.remove();
    }
  }
}
