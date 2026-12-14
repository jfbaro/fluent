/**
 * Marks which ends of a row that scrolls sideways have more past them (`more-before`, `more-after`), so only those
 * ends fade and a reader can tell the row goes on. Used by the section tabs on a phone and by wide tables.
 * With `startAtEnd` the row opens scrolled to its last column: the newest day of a table that runs oldest to newest.
 */
export function scrollEdges(row: HTMLElement, startAtEnd = false) {
  const mark = () => {
    const more = row.scrollWidth - row.clientWidth;
    row.classList.toggle('more-before', more > 1 && row.scrollLeft > 1);
    row.classList.toggle('more-after', more > 1 && row.scrollLeft < more - 1);
  };
  if (startAtEnd) row.scrollLeft = row.scrollWidth;
  const resize = new ResizeObserver(mark);
  resize.observe(row);
  row.addEventListener('scroll', mark, { passive: true });
  mark();
  return {
    destroy() {
      resize.disconnect();
      row.removeEventListener('scroll', mark);
    }
  };
}
