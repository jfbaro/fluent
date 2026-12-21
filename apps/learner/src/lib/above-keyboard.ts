/** Keep the field in a scrolling form clear of the keyboard and its toolbar (0210, 0462). */
export function aboveKeyboard(input: HTMLInputElement | HTMLTextAreaElement) {
  const view = window.visualViewport;
  if (!view) return;
  const form = input.form!;
  const field = input.parentElement!;
  // The email keyboard may close during the push. Keep the incoming code at its starting size (0304).
  const full = () => view.height >= document.documentElement.clientHeight - 1;
  const compact = input.inputMode === 'numeric' && !full() && view.scale === 1;
  let frame = 0;
  let previous: number | undefined;

  const fit = () => {
    // Leave pinch zoom and ordinary scrolling to the browser.
    if (view.scale !== 1 || input.closest('[inert]')) return;
    if (full()) {
      if (previous !== undefined) {
        if (!compact) form.classList.remove('typing');
        form.style.marginBottom = '';
        form.scrollTop = previous;
        previous = undefined;
      }
      return;
    }
    if (document.activeElement !== input) return;
    previous ??= form.scrollTop;
    const covered = form.parentElement!.getBoundingClientRect().bottom - view.offsetTop - view.height;
    form.classList.add('typing');
    form.style.marginBottom = `max(0px, ${covered}px + var(--tap) + var(--pad))`;

    const area = form.getBoundingClientRect();
    const top = Math.max(area.top, view.offsetTop);
    const room = area.bottom - top;
    const box = field.getBoundingClientRect();
    // The code submits itself. Scrolling to its disabled button would push a visible field away (0307).
    const action = form.querySelector('[type=submit]:enabled')?.getBoundingClientRect() ?? box;
    // Include a usable button and the label if they fit. The input takes priority at large text sizes.
    const end = action.bottom - box.top <= room ? action.bottom : box.bottom;
    if (end > area.bottom || box.top < top) {
      const label = input.labels![0]!.getBoundingClientRect().top;
      const start = end - label <= room ? label : box.top;
      form.scrollTop += (start + end - top - area.bottom) / 2;
    }
  };
  const update = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  };
  // With Reduce Motion the first frame is already visible. Fit on mount and focus, then batch viewport changes.
  input.addEventListener('focus', fit);
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  fit();
  return {
    destroy() {
      cancelAnimationFrame(frame);
      input.removeEventListener('focus', fit);
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
    }
  };
}
