<script lang="ts">
  /** Explain which phones Fluent supports when the window has the wrong shape (0164). */
  import { onMount } from 'svelte';
  let dialog: HTMLDialogElement;
  onMount(() => dialog.showModal());
  import Brand from './Brand.svelte';
  import { fluentOrigin } from '../lib/address.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';

  let { oncontinue }: { oncontinue: () => void } = $props();
  const url = new URL(fluentOrigin()).host;
</script>

<dialog class="desktop-note" bind:this={dialog} oncancel={oncontinue} aria-labelledby="desktop-note-title">
  <div class="panel">
    <Brand />
    <h1 id="desktop-note-title">{t('desktopTitle')}</h1>
    <p>{t('desktopBody', { url })}</p>
    <button class="btn-plain" onclick={oncontinue}>{t('continueHere')}</button>
  </div>
</dialog>

<style>
  .desktop-note {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    border: none;
    color: var(--ink);
    overflow-y: auto;
    display: grid;
    place-items: safe center;
    grid-template-columns: minmax(0, 1fr);
    padding: 32px;
    background: var(--page);
  }
  .panel {
    display: grid;
    justify-items: center;
    gap: 18px;
    width: min(440px, 100%);
    grid-template-columns: minmax(0, 1fr);
    text-align: center;
  }
  h1 {
    margin: 8px 0 0;
    font-size: var(--fs-title);
    font-weight: 700;
    letter-spacing: var(--track-title);
    line-height: 1.1;
    text-wrap: balance;
  }
  p {
    margin: 0;
    font-size: var(--fs-callout);
    letter-spacing: var(--track-small);
    color: var(--ink-2);
    line-height: 1.45;
  }
</style>
