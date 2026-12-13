/**
 * The study card turns over like a coin (docs/decisions/0021-card-turns-over.md, 0030-two-grade-study-card.md). A
 * still copy of the face being left is laid over the card and turns away to edge-on, then the face underneath,
 * already rendered, turns in. A swipe on the front turns the card under the finger first, and the turn carries on
 * from that angle. Only `transform` moves, so the study state never waits for the motion. With Reduce Motion the
 * copy fades instead.
 */
import type { Side } from './gestures.ts';
import { prefersReducedMotion } from './platform.ts';

/** A full turn: half to turn the old face away, half to turn the new one in */
export const TURN_MS = 380;
/** The fade that replaces the turn with Reduce Motion */
const FADE_MS = 160;
/** The card turns around its middle, like a coin */
export const TURN_ORIGIN = '50% 50%';

/** The card turned `deg` degrees around its upright axis; a positive angle turns it toward the right */
export function turnPose(deg: number): string {
  return `perspective(1400px) rotateY(${deg}deg)`;
}

/** Where a turn starts: the way it goes, and how far a swipe already turned the card, in degrees */
export interface TurnStart {
  side: Side;
  fromDeg: number;
}

const FROM_REST: TurnStart = { side: 'right', fromDeg: 0 };

export class CardTurn {
  private running: Animation[] = [];

  /** Whether a turn is still moving */
  get busy(): boolean {
    return this.running.length > 0;
  }

  /**
   * Lays a still, inert copy of the card's current face over the card. Call it before the face changes; the copy is
   * hidden from assistive technology and removed when the turn ends or is landed.
   */
  cover(card: HTMLElement): HTMLElement {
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

  /** Turns from the covering copy to the card beneath it, and removes the copy at the end */
  async play(card: HTMLElement, cover: HTMLElement, start: TurnStart = FROM_REST): Promise<void> {
    try {
      if (prefersReducedMotion()) {
        const fade = cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, fill: 'forwards' });
        this.running = [fade];
        await fade.finished;
        return;
      }
      const way = start.side === 'right' ? 1 : -1;
      const from = Math.min(89, Math.abs(start.fromDeg));
      const half = TURN_MS / 2;
      // The copy turns the rest of the way to edge-on. From rest it speeds up; under a finger it is already moving.
      const awayMs = half * (1 - from / 90);
      const away = cover.animate(
        [
          { transform: turnPose(way * from), transformOrigin: TURN_ORIGIN },
          { transform: turnPose(way * 90), transformOrigin: TURN_ORIGIN }
        ],
        {
          duration: awayMs,
          easing: from ? 'cubic-bezier(0.33, 0.33, 0.9, 0.7)' : 'cubic-bezier(0.4, 0, 1, 1)',
          fill: 'forwards'
        }
      );
      const back = card.animate(
        [
          { transform: turnPose(-way * 90), transformOrigin: TURN_ORIGIN },
          { transform: turnPose(0), transformOrigin: TURN_ORIGIN }
        ],
        { duration: half, delay: awayMs, easing: 'cubic-bezier(0, 0, 0.2, 1)', fill: 'backwards' }
      );
      this.running = [away, back];
      await Promise.all([away.finished, back.finished]);
    } catch {
      // Landed by an action that came first; the card is already showing its new face.
    } finally {
      cover.remove();
      this.running = [];
    }
  }

  /** Ends a turn in progress at once, so an action that arrives mid-turn never acts on a card seen edge-on */
  land(): void {
    for (const a of this.running) a.finish();
  }
}
