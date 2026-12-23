<script lang="ts">
  /**
   * One offer on the All done card after a finished session: Add to Home Screen (decision 0075), the reminder offer
   * (decision 0024), a backup (decision 0089) or the invitation to share Fluent (decision 0044). The study screen
   * shows at most one in a moment. Its button is the quiet kind: the next lesson, not an offer, is the loudest thing on
   * All done (decision 0540).
   */
  import Icon, { type IconName } from './Icon.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';

  let {
    icon,
    title,
    body,
    action,
    busy = false,
    onaction,
    onnotnow
  }: {
    icon: IconName;
    title: string;
    body: string;
    /** Label of the offer's button */
    action: string;
    /** The primary button's work is running */
    busy?: boolean;
    onaction: () => void;
    onnotnow: () => void;
  } = $props();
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
