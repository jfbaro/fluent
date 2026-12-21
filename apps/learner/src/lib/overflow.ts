/**
 * Whether a scrolling area holds more than it shows. A screen that knows gives the area the `fade-end` role, so its
 * last visible line fades out instead of being cut through and the cut never looks like the end (decision 0048), and
 * a foot below it shows its top edge, which still shows when the cut falls between two blocks (decision 0058).
 * The area keeps the fade while it is scrolled; its bottom padding lets the last line clear it.
 */

/**
 * A few pixels past the edge are the empty bottom of a line or of a button's tap area, not something to scroll to.
 */
const SLACK_PX = 4;

/**
 * Where the area's content ends, from the top of its padding box, whatever its scroll position. Its own bottom padding
 * does not count: when only that is cut, nothing is hidden. A block whose words run past its own box counts to the
 * end of its words. Layout offsets ignore transforms, so a card turning over while its content changes is measured as
 * it will rest.
 */
function contentEnd(node: HTMLElement): number {
  let end = 0;
  for (const child of node.children) {
    if (!(child instanceof HTMLElement) || !child.offsetParent) continue;
    const top = child.offsetParent === node ? child.offsetTop : child.offsetTop - node.offsetTop - node.clientTop;
    end = Math.max(end, top + Math.max(child.offsetHeight, child.scrollHeight));
  }
  return end;
}

/** Fade the edge when text continues under it. An expression only needs this above Restore (0058, 0329). */
export function overflows(node: HTMLElement, enabled = true) {
  let more = false;
  const show = () => node.classList.toggle('fade-end', enabled && more);
  const measure = () => {
    const next = contentEnd(node) > node.clientHeight + SLACK_PX;
    if (next === more) return;
    more = next;
    show();
  };
  const sizes = new ResizeObserver(measure);
  let frame = 0;
  const watchChildren = () => {
    frame = 0;
    sizes.disconnect();
    sizes.observe(node);
    for (const child of node.children) sizes.observe(child);
    measure();
  };
  // A translation can arrive during resize delivery. Reattaching the same
  // observers in that turn loses a notification in WebKit (R473).
  const changes = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(watchChildren);
  });
  changes.observe(node, { childList: true });
  watchChildren();
  return {
    update(next = true) {
      enabled = next;
      show();
    },
    destroy() {
      cancelAnimationFrame(frame);
      changes.disconnect();
      sizes.disconnect();
    }
  };
}
