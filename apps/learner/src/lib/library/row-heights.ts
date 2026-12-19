/**
 * Where each row of a long list sits when its rows are as tall as their text (Library, decision 0103). Only the rows
 * near the screen are on the page; each is measured once it is drawn, and its height is kept for the width it was
 * measured at, so coming back to the list puts every row where it was. A row never drawn yet counts as `estimate`,
 * a fixed figure: an average that moved as rows were measured would move every row below the ones not measured.
 * Pure, so it is tested without a browser.
 */
export class RowHeights {
  private sizes = new Map<string, number>();
  private width = 0;

  constructor(readonly estimate: number) {}

  /** The rows' width now. A new width forgets every height, since text wraps anew; says whether it changed. */
  setWidth(width: number): boolean {
    if (width === this.width) return false;
    this.width = width;
    this.sizes.clear();
    return true;
  }

  /** A row's height as drawn; says by how much the height used for it changes */
  set(id: string, height: number): number {
    const before = this.height(id);
    this.sizes.set(id, height);
    return height - before;
  }

  /** The height used for a row: as measured, or the estimate */
  height(id: string): number {
    return this.sizes.get(id) ?? this.estimate;
  }

  /** The top of each row, then the height of the whole list */
  offsets(ids: readonly string[]): Float64Array {
    const tops = new Float64Array(ids.length + 1);
    for (let i = 0; i < ids.length; i++) tops[i + 1] = tops[i]! + this.height(ids[i]!);
    return tops;
  }
}

/** The row at `y` from the top of the list: the last row that starts at or above it */
export function rowAt(offsets: Float64Array, y: number): number {
  const rows = offsets.length - 1;
  if (rows <= 0) return 0;
  let lo = 0;
  let hi = rows - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (offsets[mid]! <= y) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
