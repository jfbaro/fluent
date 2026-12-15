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
</script>

<div class="desktop-note" role="dialog" aria-modal="true" aria-labelledby="desktop-note-title">
  <div class="panel">
    <Brand />
    <h1 id="desktop-note-title">{t('desktopTitle')}</h1>
    <p>{t('desktopBody', { url })}</p>
    <button class="btn-plain" onclick={oncontinue}>{t('continueHere')}</button>
  </div>
</div>

<style>
  .desktop-note {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 32px;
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
