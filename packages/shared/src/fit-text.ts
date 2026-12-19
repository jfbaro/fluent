/**
 * Text that fits instead of being cut off (decision 0048).
 *
 * A top bar title, the labels of a segmented control, the words of a wide button and an expression on its own page
 * keep their normal size while they fit. When a translation or a long word would not, the text is set smaller, down
 * to a floor, so every letter stays in view. Below the floor the element is marked `data-overfull`, and its own CSS
 * lets it wrap onto a second line (a title), break a word (an expression) or show a shorter form (Listen's option
 * buttons show only their values); with `wrapMin` the wrapped text may get smaller again, down to that second floor.
 * The element's CSS multiplies its font size by `--fit`.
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

/**
 * Browsers may wrap at an explicit hyphen even with hyphens:none. Use the nonbreaking glyph only
 * in displayed words, before fitting. Keep the same text nodes and leave stored text, attributes,
 * form fields, addresses and machine-readable values alone (0159).
 */
export function wholeWords(text: string): string {
  return text.replace(/\S+/gu, (token) =>
    /@|:\/\//.test(token) || !/\p{L}/u.test(token) || /\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i.test(token)
      ? token
      : token.replace(/([\p{L}\p{M}\p{N}])[-‐](?=[\p{L}\p{M}\p{N}])/gu, '$1‑')
  );
}

// Only reading text and headings need the extra measurement. A long word can exceed
// even the usual minimum at large system sizes (0224). Never resize an input or code.
// Measure paragraphs, never the whole card when a button changes its label (0300).
const PROSE = 'p,h1,h2,h3,h4,.caption,.whole-words';

function fitWords(nodes: Iterable<HTMLElement>): void {
  const blocks = [...nodes].filter((el) => el.isConnected && !el.classList.contains('visually-hidden'));
  // Trial sizes can briefly shorten the scroll area and move a reader away from the end (0227).
  // Read the previous heights together before changing any styles. Release them after the final fit.
  const held = blocks
    // A paragraph can lose a line even at full size when a dialog is open (0257).
    .filter((el) => el.matches('[data-tight],dialog[open] *'))
    .map((el) => [el, el.offsetHeight, el.style.blockSize] as const);
  for (const [el, height] of held) el.style.blockSize = height + 'px';
  for (const el of blocks) {
    el.removeAttribute('data-tight');
    el.style.removeProperty('--word-size');
    el.setAttribute('data-measure-words', '');
  }
  // Measure in batches. Try the display tracking before changing the type size.
  const overflow = blocks.filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth);
  for (const el of overflow) el.setAttribute('data-tight', '');
  for (const el of overflow) {
    if (el.scrollWidth <= el.clientWidth) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    el.setAttribute('data-tight', 'fit');
    const scale = largestFit(Math.min(1, 12 / size), 1, (n) => {
      el.style.setProperty('--word-size', size * n + 'px');
      return el.scrollWidth <= el.clientWidth;
    });
    if (scale === null) {
      el.removeAttribute('data-tight');
      el.style.removeProperty('--word-size');
    } else el.style.setProperty('--word-size', size * scale + 'px');
  }
  for (const el of blocks) el.removeAttribute('data-measure-words');
  for (const [el, , prior] of held) el.style.blockSize = prior;
}

function keepWords(node: Node, prose?: Set<HTMLElement>): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node as Text;
    const parent = text.parentElement;
    if (!text.data.trim() && !parent?.hasAttribute('data-tight')) return;
    if (!parent || parent.closest('code,pre,textarea,[contenteditable],.part')) return;
    if (prose) {
      const block = parent.closest<HTMLElement>(PROSE);
      if (block) prose.add(block);
    }
    if (!/[-‐]/.test(text.data)) return;
    const shown = wholeWords(text.data);
    if (shown !== text.data) text.data = shown;
  } else if (node.nodeType === Node.ELEMENT_NODE) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let child = walker.nextNode(); child; child = walker.nextNode()) keepWords(child, prose);
  }
}

/** Cover ordinary prose as well as fitted headings, including text replaced after navigation.
 * Observe only added or changed text, never layout, attributes or motion. */
export function watchWords(root: HTMLElement): void {
  new MutationObserver((changes) => {
    const prose = new Set<HTMLElement>();
    for (const change of changes) {
      if (change.type === 'characterData') keepWords(change.target, prose);
      else for (const added of change.addedNodes) keepWords(added, prose);
    }
    if (prose.size) fitWords(prose);
  }).observe(root, { subtree: true, childList: true, characterData: true });
}

function measure(node: HTMLElement, options: FitTextOptions): void {
  if (node.hasAttribute('data-tight')) {
    node.removeAttribute('data-tight');
    node.style.removeProperty('--word-size');
  }
  keepWords(node);
  const parts = options.parts ? [...node.querySelectorAll<HTMLElement>(options.parts)] : [node];
  const set = (scale: number, wrapped: boolean) => {
    if (scale === 1) node.style.removeProperty('--fit');
    else node.style.setProperty('--fit', String(scale));
    node.toggleAttribute('data-overfull', wrapped);
  };
  const fitsAt = (wrapped: boolean) => (scale: number) => {
    set(scale, wrapped);
    return parts.every((part) => fitsInside(part, wrapped));
  };
  if (fitsAt(false)(1)) return;
  const single = largestFit(options.min, 0.99, fitsAt(false));
  if (single !== null) return set(single, false);
  const wrapped = largestFit(options.wrapMin ?? options.min, options.min, fitsAt(true));
  set(wrapped ?? options.wrapMin ?? options.min, true);
  if (node.classList.contains('whole-words')) fitWords([node]);
}

/** Every fitted element on screen, measured again together when the window, text size or fonts change */
const fitted = new Map<HTMLElement, FitTextOptions>();
let observer: ResizeObserver | null = null;
let textSize: MutationObserver | null = null;
let sample: HTMLElement | null = null;
let frame = 0;
function measurePage(): void {
  frame = 0;
  if (!sample) return;
  const root = document.documentElement;
  root.toggleAttribute('data-large-text', sample.offsetWidth > 24 || root.offsetWidth < 260);
  measureAll();
}

function measureAll(): void {
  for (const [node, options] of fitted) measure(node, options);
  fitWords(document.querySelectorAll<HTMLElement>(PROSE));
}

function watch(): void {
  if (observer) return;
  // Only the root and the independent sample are observed. Fitting a label cannot trigger another round.
  observer = new ResizeObserver(() => {
    if (!frame) frame = requestAnimationFrame(measurePage);
  });
  // An independent em changes with system type even when the window does not.
  sample = document.createElement('span');
  sample.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;width:1em;height:1em';
  document.body.append(sample);
  observer.observe(sample);
  observer.observe(document.documentElement);
  // Root style changes arrive together before paint. Fit now, even if the viewport stayed the same.
  textSize = new MutationObserver(() => {
    cancelAnimationFrame(frame);
    measurePage();
  });
  textSize.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  document.fonts?.addEventListener('loadingdone', measureAll);
}

function unwatch(): void {
  if (fitted.size || !observer) return;
  cancelAnimationFrame(frame);
  frame = 0;
  textSize?.disconnect();
  observer.disconnect();
  sample?.remove();
  sample = null;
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
