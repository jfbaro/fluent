/**
 * Picking a day on a daily chart: from a point on the plot, or from a key. The plot is one control (design audit
 * D03), so a day is found by position, never by hitting a column a few pixels wide.
 */

/** The day under a point `x` pixels from the left of a plot `width` pixels wide that holds `count` equal columns */
export function dayAt(x: number, width: number, count: number): number {
  if (count <= 0 || width <= 0) return -1;
  return Math.min(count - 1, Math.max(0, Math.floor((x / width) * count)));
}

/** The day a key moves to from `current`, or null when the key does not move between days */
export function stepDay(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  const from = current < 0 ? count - 1 : current;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return Math.max(0, from - 1);
    case 'ArrowRight':
    case 'ArrowUp':
      return Math.min(count - 1, from + 1);
    case 'PageDown':
      return Math.max(0, from - 7);
    case 'PageUp':
      return Math.min(count - 1, from + 7);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
