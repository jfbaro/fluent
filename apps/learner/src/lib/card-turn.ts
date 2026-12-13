/**
 * The study card turns over like a paper card (docs/decisions/0021-card-turns-over.md). A still copy of the face
 * being left is laid over the card and folds away to edge-on, then the face underneath, already rendered, unfolds.
 * Only `transform` moves, so the study state never waits for the motion. With Reduce Motion the copy fades instead.
 */
import { prefersReducedMotion } from './platform.ts';

/** A full turn: half to fold the old face away, half to unfold the new one */
export const TURN_MS = 380;
/** The fade that replaces the turn with Reduce Motion */
const FADE_MS = 160;
const PERSPECTIVE = 'perspective(1400px)';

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
  async play(card: HTMLElement, cover: HTMLElement): Promise<void> {
    try {
      if (prefersReducedMotion()) {
        const fade = cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, fill: 'forwards' });
        this.running = [fade];
        await fade.finished;
        return;
      }
      const half = TURN_MS / 2;
      const away = cover.animate(
        [{ transform: `${PERSPECTIVE} rotateY(0deg)` }, { transform: `${PERSPECTIVE} rotateY(90deg)` }],
        { duration: half, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
      );
      const back = card.animate(
        [{ transform: `${PERSPECTIVE} rotateY(-90deg)` }, { transform: `${PERSPECTIVE} rotateY(0deg)` }],
        { duration: half, delay: half, easing: 'cubic-bezier(0, 0, 0.2, 1)', fill: 'backwards' }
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
