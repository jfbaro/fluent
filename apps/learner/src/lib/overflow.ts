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

/**
 * Svelte action: `<div class="scroll" class:fade-end={cut} use:overflows={(more) => (cut = more)}>`. Reports at once
 * and again whenever the area, or anything in it, changes size or comes and goes.
 */
export function overflows(node: HTMLElement, report: (more: boolean) => void) {
  let last: boolean | undefined;
  const measure = () => {
    const more = contentEnd(node) > node.clientHeight + SLACK_PX;
    if (more !== last) report((last = more));
  };
  const sizes = new ResizeObserver(measure);
  const watchChildren = () => {
    sizes.disconnect();
    sizes.observe(node);
    for (const child of node.children) sizes.observe(child);
    measure();
  };
  const changes = new MutationObserver(watchChildren);
  changes.observe(node, { childList: true });
  watchChildren();
  return {
    update(next: (more: boolean) => void) {
      report = next;
    },
    destroy() {
      changes.disconnect();
      sizes.disconnect();
    }
  };
}
