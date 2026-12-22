/**
 * The time Listen's bar shows (decision 0521). A pass can hold the whole catalog and run for a day, so a total for it
 * would mean nothing and its bar would never move. The bar covers the stretch of listening the learner is in: the
 * pass cut into hours, the last one up to ten minutes longer rather than a stub. A pass shorter than an hour is one
 * stretch, so its total is the pass's own. The times are those since the start of the pass: the left end is where the
 * learner is, the right end where the stretch ends. Pure: the player gives the seconds at which each expression
 * begins, from the recordings' sizes, and the screen reads the answer.
 */

/** One stretch of listening: about an hour */
export const STRETCH_SECONDS = 3600;
/** A last stretch shorter than this joins the one before it */
const STUB_SECONDS = 600;

export interface Stretch {
  /** Seconds from the start of the pass to where this stretch begins and ends */
  from: number;
  to: number;
  /** Seconds from the start of the pass to where the expression playing begins */
  now: number;
}

/**
 * The stretch that holds an expression. `starts[i]` is when expression i begins, in seconds from the first expression
 * of the pass, and `total` is the length of the pass; `track` is -1 during the introduction. The numbers stay in time
 * since the start of the pass: in the second hour the screen reads "1 h 12 min" up to "2 h", so the bar starting over
 * at the hour never looks like progress lost.
 */
export function stretchOf(starts: ArrayLike<number>, total: number, track: number): Stretch {
  const now = track >= 0 && track < starts.length ? starts[track]! : 0;
  // How many stretches the pass has: the last takes up to ten minutes beyond its hour instead of standing alone
  const hours = Math.floor(total / STRETCH_SECONDS);
  const rest = total - hours * STRETCH_SECONDS;
  const whole = Math.max(1, rest < STUB_SECONDS ? hours : hours + 1);
  const index = Math.min(Math.floor(now / STRETCH_SECONDS), whole - 1);
  const from = index * STRETCH_SECONDS;
  const to = index === whole - 1 ? Math.max(total, from) : from + STRETCH_SECONDS;
  return { from, to, now: Math.max(from, Math.min(now, to)) };
}
