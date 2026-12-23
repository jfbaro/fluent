<script lang="ts" module>
  /** Let a sheet close from its handle, a button, Escape or Back (0190). */
  import { DUR_SLOW_MS } from '../lib/motion.ts';

  /** How long a sheet takes to slide away (--dur-slow) */
  export const SHEET_CLOSE_MS = DUR_SLOW_MS;
</script>

<script lang="ts">
  /**
   * Modal bottom sheet on a native <dialog>: focus is trapped, Escape and Back close it,
   * and it slides from the bottom over a dimmed backdrop. Its handle can be dragged down to close it, and a sheet
   * with no button of its own to leave by (`close`) shows a Close button in its corner (decision 0190).
   */
  import type { Snippet } from 'svelte';

  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { prefersReducedMotion } from '../lib/platform/platform.ts';
  let {
    open,
    onclose,
    label,
    close = false,
    textOnly = false,
    children
  }: {
    open: boolean;
    onclose: () => void;
    label: string;
    close?: boolean;
    textOnly?: boolean;
    children: Snippet;
  } = $props();
  let dialog: HTMLDialogElement | undefined = $state();
  let panel: HTMLDivElement | undefined = $state();
  let content: HTMLDivElement | undefined = $state();
  let shown = $state(false);
  /** Whether the text area shows its focus ring: only once a key, not a touch, has put the focus there (R514) */
  let ring = $state(false);
  let closing: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    if (!dialog || !content) return;
    if (open) {
      // Reopened while still closing: keep this dialog open instead of letting the old timer close it
      clearTimeout(closing);
      closing = undefined;
      if (!dialog.open) {
        // A tap, in Safari, leaves nothing focused: the browser then takes the sheet's own focus for a keyboard's and
        // rings the text. The control that opened the sheet tells which it was: only a key's focus rings (R514).
        ring = !!document.activeElement?.matches(':focus-visible');
        dialog.showModal();
        // Start at the title each time. Listen then brings the playing expression into view.
        content.scrollTop = 0;
        // Text alone needs a place for Page Down. Otherwise Tab leads to the first control.
        (textOnly ? content : panel)?.focus({ preventScroll: true });
      }
      requestAnimationFrame(() => (shown = true));
    } else if (dialog.open && closing === undefined) {
      shown = false;
      const d = dialog;
      // The panel slides for --dur-slow; the dialog closes when it has left, not before
      closing = setTimeout(
        () => {
          closing = undefined;
          if (d.open) d.close();
        },
        prefersReducedMotion() ? 0 : SHEET_CLOSE_MS
      );
    }
  });
  $effect(() => () => clearTimeout(closing));

  function cancel(e: Event) {
    e.preventDefault();
    onclose();
  }

  function backdrop(e: MouseEvent) {
    if (e.target === dialog) onclose();
  }

  /**
   * Dragging the handle down: the sheet follows the finger (only its transform, decision 0072's rule), and let go
   * past a quarter of its height, or with a quick flick, it closes; otherwise it settles back. With Reduce Motion it
   * stays still and a clear pull closes it.
   */
  let drag: { id: number; y: number; at: number; dy: number; speed: number } | null = null;
  const FLICK_PX_PER_MS = 0.5;
  function grab(e: PointerEvent) {
    if (!panel || !e.isPrimary || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, y: e.clientY, at: e.timeStamp, dy: 0, speed: 0 };
    panel.style.transition = 'none';
  }
  function pull(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id || !panel) return;
    const dy = Math.max(0, e.clientY - drag.y);
    const ms = e.timeStamp - drag.at;
    if (ms > 0) drag.speed = (dy - drag.dy) / ms;
    drag.dy = dy;
    drag.at = e.timeStamp;
    if (!prefersReducedMotion()) panel.style.transform = `translate3d(0, ${dy}px, 0)`;
  }
  function letGo(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id || !panel) return;
    const { dy, speed } = drag;
    drag = null;
    // From where the finger left it, the sheet slides on: away, or back into place
    panel.style.removeProperty('transition');
    panel.style.removeProperty('transform');
    const far = dy > Math.min(panel.offsetHeight / 4, 160);
    if (e.type === 'pointerup' && (far || (dy > 24 && speed > FLICK_PX_PER_MS))) onclose();
  }
</script>

<!-- A sheet that is sliding away takes no more input: a quick second tap would land on whichever row passes under
     the finger, and a focused row would still answer the keyboard. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<dialog
  bind:this={dialog}
  class:shown
  data-closing={!open || undefined}
  inert={!open}
  aria-label={label}
  oncancel={cancel}
  onclick={backdrop}
  onkeydown={() => (ring = true)}
  onpointerdown={() => (ring = false)}
>
  <div class="panel" bind:this={panel} tabindex="-1">
    <div
      class="grab"
      aria-hidden="true"
      onpointerdown={grab}
      onpointermove={pull}
      onpointerup={letGo}
      onpointercancel={letGo}
    >
      <div class="handle"></div>
    </div>
    {#if close}<button class="close" type="button" data-usage="sheet-close" aria-label={t('close')} onclick={onclose}>
        <Icon name="close" size={18} stroke={2.4} />
      </button>{/if}
    <!-- With only text inside, the scroll area itself takes the keyboard (0256, R447). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      bind:this={content}
      class="content"
      class:closable={close}
      class:ring
      role={textOnly ? 'region' : undefined}
      aria-label={textOnly ? label : undefined}
      tabindex={textOnly ? 0 : undefined}
    >
      {@render children()}
    </div>
  </div>
</dialog>

<style>
  dialog {
    position: fixed;
    inset: auto 0 0 0;
    width: 100%;
    max-width: 100%;
    max-height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    overflow: visible;
  }
  dialog::backdrop {
    background: var(--scrim);
    opacity: 0;
    transition: opacity var(--dur) var(--ease-out);
  }
  dialog.shown::backdrop {
    opacity: 1;
  }
  .panel {
    position: relative;
    display: flex;
    flex-direction: column;
    outline: none;
    background: var(--surface);
    border-radius: 28px 28px 0 0;
    transform: translate3d(0, 100%, 0);
    transition: transform var(--dur-slow) var(--ease-out);
    box-shadow: var(--sheet-shadow);
    max-height: 88vh;
  }
  dialog.shown .panel {
    transform: translate3d(0, 0, 0);
  }
  /* The handle's row, the whole width of the sheet, is where a drag starts; it stays put while the content scrolls */
  .grab {
    flex: none;
    display: flex;
    justify-content: center;
    padding: 10px 0 17px;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    cursor: grab;
  }
  .handle {
    width: 44px;
    height: 5px;
    border-radius: 3px;
    background: var(--track);
  }
  .content {
    min-height: 0;
    outline: none;
    outline-offset: -4px;
    overflow-y: auto;
    overscroll-behavior: contain;
    /* The last button clears the tab bar's band by a full touch target, as a tool that does not know a sheet lies over
       the bar needs (target size), even without a home indicator */
    padding: 5px var(--pad) max(30px, calc(22px + env(safe-area-inset-bottom)));
  }
  /* The ring of every focused control, drawn when a key has the focus here and never after a touch (R514) */
  .content.ring:focus {
    outline: 2.5px solid var(--accent);
    border-radius: 8px;
  }
  /* The Close button: 44 pt to touch, a quiet round mark to see, in the corner across from the reading start */
  .close {
    position: absolute;
    z-index: 1;
    top: 6px;
    right: 6px;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    padding: 0;
    color: var(--ink-2);
  }
  .close::before {
    content: '';
    position: absolute;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--field);
  }
  .close :global(svg) {
    position: relative;
  }
  .close:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -4px;
    border-radius: 50%;
  }
  /* Reserve space outside the measured column so even the longest word clears Close (0315). */
  .closable > :global(.sheet-title:first-child) {
    margin-inline-end: calc(var(--tap) + 8px - var(--pad));
  }
</style>
