<script lang="ts">
  /**
   * One offer at the end of a round, of those `RoundEnd` chooses from. Its button is the quiet kind: the next lesson, not
   * an offer, is the loudest thing there (decision 0540).
   */
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import type { RoundOffer } from '../lib/study/round-end.svelte.ts';

  let { icon, title, body, action, busy = false, onaction, onnotnow }: RoundOffer = $props();
</script>

<div class="offer">
  <span class="offer-mark" aria-hidden="true"><Icon name={icon} size={24} /></span>
  <h3 class="offer-title">{title}</h3>
  <p class="offer-body">{body}</p>
  <button class="btn-secondary" disabled={busy} onclick={onaction}>{action}</button>
  <button class="btn-plain" onclick={onnotnow}>{t('notNow')}</button>
</div>

<style>
  .offer {
    display: grid;
    justify-items: start;
    gap: 6px;
    margin-top: 18px;
    width: 100%;
  }
  .offer-mark {
    display: grid;
    color: var(--accent-text);
  }
  .offer-title {
    margin: 4px 0 0;
    font-size: var(--fs-row);
    font-weight: 600;
  }
  .offer-body {
    margin: 0 0 10px;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    color: var(--ink-2);
  }
</style>
