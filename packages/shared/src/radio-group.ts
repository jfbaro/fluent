/**
 * A group of options shown as buttons with `role="radio"` answers the keyboard like native radio buttons (decision
 * 0190): the group is one Tab stop (the chosen option, or the first when none is chosen), the arrow keys move to the
 * next or previous option, wrapping round, and Home and End go to the first and last. Moving chooses the option as
 * it goes, unless `choose` is false: then Space or Enter chooses it, for a group whose choice does more than set a
 * preference (Reminders asks the browser for permission).
 */

export interface RadioGroupOptions {
  /** Choose an option as the arrow keys reach it. True unless the choice starts something, such as a prompt */
  choose?: boolean;
}

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** The option a key moves to from `from`, among `count` options; null for a key that does not move */
export function nextOption(key: string, from: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  const step = STEPS[key];
  return step === undefined ? null : (from + step + count) % count;
}

/** Svelte action: `<div role="radiogroup" use:radioGroup>` around its `role="radio"` buttons */
export function radioGroup(node: HTMLElement, options: RadioGroupOptions = {}) {
  let choose = options.choose ?? true;
  const radios = () =>
    [...node.querySelectorAll<HTMLElement>('[role="radio"]')].filter(
      (radio) => !(radio as HTMLButtonElement).disabled && !radio.closest('[inert]')
    );
  /** Only the chosen option takes Tab; the arrow keys reach the others */
  const sync = () => {
    const all = radios();
    const stop = all.find((radio) => radio.getAttribute('aria-checked') === 'true') ?? all[0];
    for (const radio of all) radio.tabIndex = radio === stop ? 0 : -1;
  };
  const keydown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const all = radios();
    const from = all.indexOf(e.target as HTMLElement);
    if (from < 0) return;
    const to = nextOption(e.key, from, all.length);
    const next = to === null ? undefined : all[to];
    if (!next) return;
    e.preventDefault();
    next.focus();
    if (choose) next.click();
    else for (const radio of all) radio.tabIndex = radio === next ? 0 : -1;
  };
  // The chosen option changes in the page (a tap, a key, a preference loading): Tab follows it
  const watcher = new MutationObserver(sync);
  watcher.observe(node, { subtree: true, childList: true, attributeFilter: ['aria-checked'] });
  node.addEventListener('keydown', keydown);
  sync();
  return {
    update(next: RadioGroupOptions = {}) {
      choose = next.choose ?? true;
    },
    destroy() {
      watcher.disconnect();
      node.removeEventListener('keydown', keydown);
    }
  };
}
