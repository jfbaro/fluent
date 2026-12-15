<script lang="ts">
  /**
   * On a computer, the learner app says it is made for phones (decision 0024). Only the learner app:
   * /admin is a separate app and never shows this. The learner can still continue in the browser.
   */
  import Brand from './Brand.svelte';
  import { fluentOrigin } from '../lib/address.ts';
  import { t } from '../lib/i18n.svelte.ts';

  let { oncontinue }: { oncontinue: () => void } = $props();
  const url = new URL(fluentOrigin()).host;

  /**
   * A real modal dialog (decision 0138): the page behind it is inert, so Tab and a screen reader reach only the note
   * and its one button, which has the focus. Escape continues, as the button does, and closing gives the focus back
   * to the page.
   */
  function show(dialog: HTMLDialogElement) {
    dialog.showModal();
    dialog.querySelector('button')?.focus();
  }
</script>

<dialog class="desktop-note" aria-labelledby="desktop-note-title" use:show onclose={oncontinue}>
  <div class="panel">
    <Brand />
    <h1 id="desktop-note-title">{t('desktopTitle')}</h1>
    <p>{t('desktopBody', { url })}</p>
    <button class="btn-plain" onclick={(e) => e.currentTarget.closest('dialog')?.close()}>{t('continueHere')}</button>
  </div>
</dialog>

<style>
  .desktop-note {
    position: fixed;
    inset: 0;
    width: 100%;
    max-width: 100%;
    height: 100%;
    max-height: 100%;
    margin: 0;
    border: 0;
    display: grid;
    place-items: center;
    padding: 32px;
    color: var(--ink);
    background: var(--page);
  }
  .desktop-note::backdrop {
    background: var(--page);
  }
  .panel {
    display: grid;
    justify-items: center;
    gap: 18px;
    max-width: 440px;
    text-align: center;
  }
  h1 {
    margin: 8px 0 0;
    font-size: var(--fs-title);
    font-weight: 800;
    letter-spacing: var(--track-title);
    line-height: 1.1;
    text-wrap: balance;
  }
  p {
    margin: 0;
    font-size: var(--fs-callout);
    color: var(--ink-2);
    line-height: 1.45;
  }
</style>
