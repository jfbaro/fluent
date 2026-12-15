/**
 * Text that fits instead of being cut off (decision 0048).
 *
 * A top bar title, the labels of a segmented control, the words of a wide button and an expression on its own page
 * keep their normal size while they fit. When a translation or a long word would not, the text is set smaller, down
 * to a floor, so every letter stays in view. Below the floor the element is marked `data-overfull`, and its own CSS
 * lets it wrap onto a second line (a title), break a word (an expression) or show a shorter form (Listen's option
 * buttons show only their values); with `wrapMin` the wrapped text may get smaller again, down to that second floor.
 * With `stack`, text that still does not fit is marked `data-stacked` and its CSS gives it a whole line of its own
 * (a top bar's title moves under the bar, a segmented control becomes a list), where it is measured again.
 * The element's CSS multiplies its font size by `--fit`.
 *
 * A word split across two lines never counts as fitting (decision 0060): while measuring, words may not break.
 *
 * Measuring happens when the element appears, when its text changes, when the window or text size changes and when
 * a font finishes loading. Never during a drag.
 */

export interface FitTextOptions {
  /** Smallest size allowed, as a share of the normal size: 0.8 keeps at least 80% */
  min: number;
  /** Once wrapped, the smallest size allowed for the longest word to fit. No further shrinking when left out */
  wrapMin?: number;
  /** Selector for the parts that must fit, all at one size. The element itself when left out */
  parts?: string;
  /** The text shown. Passing it measures again whenever it changes */
  text?: string;
  /** When even the wrapped text does not fit, mark the element `data-stacked` so its CSS gives the text more room */
  stack?: boolean;
}

/**
 * The largest scale, in hundredths from `low` to `high`, at which `fits` holds, or null when even `low` does not
 * fit. Smaller text never fits worse, so a binary search finds it in a handful of tries.
 */
export function largestFit(low: number, high: number, fits: (scale: number) => boolean): number | null {
  let lo = Math.round(low * 100);
  let hi = Math.round(high * 100);
  if (lo > hi || !fits(lo / 100)) return null;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid / 100)) lo = mid;
    else hi = mid - 1;
  }
  return lo / 100;
}

/**
 * Nothing spills out of the part sideways, and once wrapped, no line is cut off below by a line clamp. Tall letters
 * that reach a few pixels past a tight line height do not count. A hidden part counts as fitting.
 */
function fitsInside(part: HTMLElement, wrapped: boolean): boolean {
  if (part.scrollWidth > part.clientWidth) return false;
  if (!wrapped) return true;
  return part.scrollHeight - part.clientHeight <= parseFloat(getComputedStyle(part).fontSize) / 2;
}

/** The size and form that fit, tried in order: smaller on one line, then wrapped, then stacked (with `stack`) */
function settle(node: HTMLElement, parts: HTMLElement[], options: FitTextOptions): void {
  const set = (scale: number, wrapped: boolean) => {
    if (scale === 1) node.style.removeProperty('--fit');
    else node.style.setProperty('--fit', String(scale));
    node.toggleAttribute('data-overfull', wrapped);
  };
  const fitsAt = (wrapped: boolean) => (scale: number) => {
    set(scale, wrapped);
    return parts.every((part) => fitsInside(part, wrapped));
  };
  const floor = options.wrapMin ?? options.min;
  const tryForm = (top: number): boolean => {
    const single = largestFit(options.min, top, fitsAt(false));
    if (single !== null) return (set(single, false), true);
    const wrapped = largestFit(floor, options.min, fitsAt(true));
    return wrapped !== null && (set(wrapped, true), true);
  };
  node.removeAttribute('data-stacked');
  if (fitsAt(false)(1) || tryForm(0.99)) return;
  if (options.stack) {
    node.setAttribute('data-stacked', '');
    if (tryForm(1)) return;
  }
  set(floor, true);
}

function measure(node: HTMLElement, options: FitTextOptions): void {
  const parts = options.parts ? [...node.querySelectorAll<HTMLElement>(options.parts)] : [node];
  // While measuring, a word too long for its line spills out instead of breaking, so it shows as not fitting. Text
  // left too long at the last floor may still break inside a word (line-breaks.css), rather than leave the screen.
  for (const part of parts) part.style.overflowWrap = 'normal';
  try {
    settle(node, parts, options);
  } finally {
    for (const part of parts) part.style.removeProperty('overflow-wrap');
  }
}

/** Every fitted element on screen, measured again together when the window, text size or fonts change */
const fitted = new Map<HTMLElement, FitTextOptions>();
let observer: ResizeObserver | null = null;

function measureAll(): void {
  for (const [node, options] of fitted) measure(node, options);
}

function watch(): void {
  if (observer) return;
  // The page's width changes with rotation and with zoom (Safari's text size control); nothing inside it is watched,
  // so setting a size here never starts another round.
  observer = new ResizeObserver(measureAll);
  observer.observe(document.documentElement);
  document.fonts?.addEventListener('loadingdone', measureAll);
}

function unwatch(): void {
  if (fitted.size || !observer) return;
  observer.disconnect();
  observer = null;
  document.fonts?.removeEventListener('loadingdone', measureAll);
}

/**
 * Measures a fitted element again now. For a caller that changes what the element's size depends on, such as the
 * room around it, and needs its size right before measuring anything else.
 */
export function refit(node: HTMLElement): void {
  const options = fitted.get(node);
  if (options) measure(node, options);
}

/**
 * Measures again every fitted element inside `root`. For a container that was hidden and is now shown, such as a sheet
 * whose dialog just opened: hidden, its text had no width to fit, so it kept its normal size (R147).
 */
export function refitWithin(root: Element): void {
  for (const [node, options] of fitted) if (root.contains(node)) measure(node, options);
}

/** Svelte action: `<h1 use:fitText={{ min: 0.8, text: title }}>` with `font-size: calc(var(--fs-bar) * var(--fit, 1))` */
export function fitText(node: HTMLElement, options: FitTextOptions) {
  fitted.set(node, options);
  watch();
  measure(node, options);
  return {
    update(next: FitTextOptions) {
      fitted.set(node, next);
      // The new text is written to the page in the same update; measure once it is there, before the frame is drawn
      queueMicrotask(() => fitted.has(node) && measure(node, next));
    },
    destroy() {
      fitted.delete(node);
      unwatch();
    }
  };
}
