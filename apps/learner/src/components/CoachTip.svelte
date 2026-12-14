<script lang="ts">
  /**
   * A short step of the guided first card (decision 0079): a bubble on the card that points at what it talks about,
   * "1 of 3", and Skip tips. The words in braces of its text ({knew}) are set in bold: the names of the buttons.
   */
  import { t } from '../lib/i18n.svelte.ts';

  let {
    text,
    bold = {},
    step,
    total,
    point,
    onskip,
    ondone
  }: {
    text: string;
    bold?: Record<string, string>;
    step: number;
    total: number;
    /** Where the bubble's tip points: up at the card, or down at the buttons */
    point: 'up' | 'down';
    onskip: () => void;
    /** The last step ends with Got it instead of Skip tips */
    ondone?: () => void;
  } = $props();

  const parts = $derived(
    text.split(/(\{\w+\})/).map((part) => {
      const key = /^\{(\w+)\}$/.exec(part)?.[1];
      return key && key in bold ? { text: bold[key]!, strong: true } : { text: part, strong: false };
    })
  );
</script>

<div class="coach {point}" role="note">
  <p class="text">
    {#each parts as part, i (i)}{#if part.strong}<strong>{part.text}</strong>{:else}{part.text}{/if}{/each}
  </p>
  <div class="coach-foot">
    <span class="coach-count">{t('tipCount', { n: step, total })}</span>
    {#if ondone}
      <button class="action" type="button" onclick={ondone}>{t('gotIt')}</button>
    {:else}
      <button class="action" type="button" onclick={onskip}>{t('skipTips')}</button>
    {/if}
  </div>
</div>

<style>
  .coach {
    position: relative;
    margin: 0 12px 14px;
    padding: 14px 16px 6px;
    border-radius: var(--radius-control);
    background: var(--accent);
    color: var(--accent-ink);
    box-shadow: var(--surface-shadow);
    animation: fade-in var(--dur-slow) var(--ease-out) both;
  }
  /* The bubble's tip: a small square turned on its corner, on the side it points to */
  .coach::after {
    content: '';
    position: absolute;
    left: calc(50% - 8px);
    width: 16px;
    height: 16px;
    background: inherit;
    transform: rotate(45deg);
  }
  .up::after {
    top: -7px;
  }
  .down::after {
    bottom: -7px;
  }
  .text {
    margin: 0;
    font-size: var(--fs-subhead);
    line-height: 1.4;
  }
  .text strong {
    font-weight: 700;
  }
  .coach-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .coach-count {
    font-size: var(--fs-caption);
    opacity: 0.85;
  }
  .action {
    min-height: var(--tap);
    padding: 0 2px;
    color: inherit;
    font-size: var(--fs-footnote);
    font-weight: 700;
  }
  @media (prefers-reduced-motion: reduce) {
    .coach {
      animation: none;
    }
  }
</style>
