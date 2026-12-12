<script lang="ts">
  /**
   * Modal bottom sheet on a native <dialog>: focus is trapped, Escape and Back close it,
   * and it slides from the bottom over a dimmed backdrop.
   */
  import type { Snippet } from 'svelte';
  let { open, onclose, label, children }: { open: boolean; onclose: () => void; label: string; children: Snippet } =
    $props();
  let dialog: HTMLDialogElement | undefined = $state();
  let panel: HTMLDivElement | undefined = $state();
  let shown = $state(false);

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start focus on the sheet itself, so no control shows a focus ring until the keyboard moves to it
      panel?.focus({ preventScroll: true });
      requestAnimationFrame(() => (shown = true));
    } else if (!open && dialog.open) {
      shown = false;
      const d = dialog;
      setTimeout(() => d.open && d.close(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240);
    }
  });

  function cancel(e: Event) {
    e.preventDefault();
    onclose();
  }

  function backdrop(e: MouseEvent) {
    if (e.target === dialog) onclose();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<dialog bind:this={dialog} class:shown aria-label={label} oncancel={cancel} onclick={backdrop}>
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
