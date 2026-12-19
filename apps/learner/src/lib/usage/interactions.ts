/**
 * Tap response for usage statistics (decision 0064). The browser reports each tap, click or key press as a few
 * Event Timing entries (pointerdown, pointerup, click) that share an interaction id, and a press held through a
 * swipe reports its first and last entries far apart. An interaction counts once, at its slowest entry, when the
 * next one begins or when the app is put away.
 */
export class Interactions {
  private id = 0;
  private slowestMs = 0;

  /**
   * Adds one entry. Returns the slowest time of the interaction before it once a new interaction begins, else null.
   * Entries without an interaction id (hover, scroll) are ignored.
   */
  add(interactionId: number, durationMs: number): number | null {
    if (!interactionId) return null;
    if (interactionId === this.id) {
      this.slowestMs = Math.max(this.slowestMs, durationMs);
      return null;
    }
    const finished = this.finish();
    this.id = interactionId;
    this.slowestMs = durationMs;
    return finished;
  }

  /** The slowest time of the interaction still open, once; null when there is none */
  finish(): number | null {
    if (!this.id) return null;
    const ms = this.slowestMs;
    this.id = 0;
    this.slowestMs = 0;
    return ms;
  }
}
