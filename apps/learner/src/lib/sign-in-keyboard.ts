/** Email and code scroll inside a fixed screen. Keep the whole field above the keyboard and its toolbar (0210). */
export function aboveKeyboard(input: HTMLInputElement) {
  const view = window.visualViewport;
  if (!view) return;
  const form = input.form!;
  const field = input.parentElement!;
  let frame = 0;
  let previous: number | undefined;

  const fit = () => {
    // Leave pinch zoom and ordinary scrolling to the browser.
    if (view.scale !== 1) return;
    if (view.height >= document.documentElement.clientHeight - 1) {
      if (previous !== undefined) {
        form.classList.remove('typing');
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
    const action = form.querySelector('[type=submit]')!.getBoundingClientRect();
    // Include the button and the label if they fit. The input takes priority at large text sizes.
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
  input.addEventListener('focus', update);
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  update();
  return {
    destroy() {
      cancelAnimationFrame(frame);
      input.removeEventListener('focus', update);
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
    }
  };
}
