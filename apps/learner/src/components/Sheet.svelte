<script lang="ts" module>
  import { DUR_SLOW_MS } from '../lib/motion.ts';

  /** How long a sheet takes to slide away (--dur-slow) */
  export const SHEET_CLOSE_MS = DUR_SLOW_MS;
</script>

<script lang="ts">
  /**
   * Modal bottom sheet on a native <dialog>: focus is trapped, Escape and Back close it,
   * and it slides from the bottom over a dimmed backdrop.
   */
  import type { Snippet } from 'svelte';
  import { refitWithin } from '@fluent/shared/fit-text';
  import { prefersReducedMotion } from '../lib/platform.ts';
  let { open, onclose, label, children }: { open: boolean; onclose: () => void; label: string; children: Snippet } =
    $props();
  let dialog: HTMLDialogElement | undefined = $state();
  let panel: HTMLDivElement | undefined = $state();
  let shown = $state(false);
  let closing: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    if (!dialog) return;
    if (open) {
      // Reopened while still closing: keep this dialog open instead of letting the old timer close it
      clearTimeout(closing);
      closing = undefined;
      if (!dialog.open) {
        dialog.showModal();
        // Closed, the sheet had no width: text that fits itself (decision 0048) measures now that it has one
        refitWithin(dialog);
        // Start focus on the sheet itself, so no control shows a focus ring until the keyboard moves to it
        panel?.focus({ preventScroll: true });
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
>
  <div class="panel" bind:this={panel} tabindex="-1">
    <div class="handle" aria-hidden="true"></div>
    {@render children()}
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
    outline: none;
    background: var(--surface);
    border-radius: 28px 28px 0 0;
    padding: 10px var(--pad) calc(22px + env(safe-area-inset-bottom));
    transform: translate3d(0, 100%, 0);
    transition: transform var(--dur-slow) var(--ease-out);
    box-shadow: var(--sheet-shadow);
    max-height: 88vh;
    overflow-y: auto;
  }
  dialog.shown .panel {
    transform: translate3d(0, 0, 0);
  }
  .handle {
    width: 44px;
    height: 5px;
    border-radius: 3px;
    background: var(--track);
    margin: 0 auto 22px;
  }
</style>
