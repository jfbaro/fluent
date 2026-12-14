<!--
  What a rating or Hide did, rising from the side the card went to and fading, like the coins of a phone game
  (docs/decisions/0020-swipe-result.md). The rating comes from the learner's swipe layout, never from the side
  (0030). Decorative: the Undo toast already announces the result, so this layer is hidden from assistive
  technology. Only transform and opacity animate, on the compositor.
-->
<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n.svelte.ts';
  import type { Outcome } from '@fluent/shared/fsrs-settings';
  import { RATING_LABELS, SWIPE_ICONS, type Exit } from '../lib/gestures.ts';

  type Result = { id: number; exit: Exit; action: Outcome | 'hide' };

  let results = $state<Result[]>([]);
  let next = 0;

  /** Shows what a rating or Hide did; quick ones each get their own label, four at most on screen */
  export function show(exit: Exit, action: Outcome | 'hide'): void {
    results = [...results.slice(-3), { id: next++, exit, action }];
  }

  function finished(id: number): void {
    results = results.filter((r) => r.id !== id);
  }
</script>

<div class="results" aria-hidden="true">
  {#each results as r (r.id)}
    <div class="slot slot-{r.exit}">
      <span class="result" data-exit={r.exit} data-action={r.action} onanimationend={() => finished(r.id)}>
        <!-- The arrow of the swipe, Hide card's down arrow too, as the card's buttons and labels show it (R99) -->
        <Icon name={SWIPE_ICONS[r.exit]} size={20} stroke={2.5} />
        {r.action === 'hide' ? t('cardHidden') : t(RATING_LABELS[r.action])}
      </span>
    </div>
  {/each}
</div>

<style>
  .results {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }

  /*
   * Each label starts on the side its card went to (in the middle for up), inside the empty band of the next card's
   * front (below the expression and its player, above the ratings), so it never covers a control or the expression.
   */
  .slot {
    position: absolute;
    display: flex;
  }
  .slot-left {
    left: 14px;
    top: 60%;
  }
  .slot-right {
    right: 14px;
    top: 60%;
  }
  .slot-up {
    left: 0;
    right: 0;
    top: 60%;
    justify-content: center;
  }
  .slot-down {
    left: 0;
    right: 0;
    bottom: 19%;
    justify-content: center;
  }

  .result {
    --tone: var(--act-knew);
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 8px 15px 8px 12px;
    border-radius: 999px;
    font-size: var(--fs-row);
    font-weight: 700;
    letter-spacing: var(--track-small);
    line-height: 1.1;
    white-space: nowrap;
    color: var(--tone);
    /* See-through, but the text keeps its contrast: the surface shows through a light wash of the action's tone */
    background: color-mix(in srgb, var(--tone) 9%, color-mix(in srgb, var(--surface) 86%, transparent));
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--tone) 22%, transparent),
      0 6px 18px -8px color-mix(in srgb, var(--tone) 45%, transparent);
    opacity: 0;
    will-change: transform, opacity;
    animation: result-rise var(--dur-result) var(--ease-out) forwards;
  }
  .result[data-action='missed'] {
    --tone: var(--act-missed);
  }
  .result[data-action='hide'] {
    --tone: var(--act-hide);
  }

  /* Pops in, drifts side to side as it rises, and fades: about one second */
  @keyframes result-rise {
    0% {
      opacity: 0;
      transform: translate3d(0, 12px, 0) scale(0.88);
    }
    16% {
      opacity: 0.96;
      transform: translate3d(0, 0, 0) scale(1.04);
    }
    34% {
      transform: translate3d(5px, -20px, 0) scale(1);
    }
    60% {
      opacity: 0.86;
      transform: translate3d(-4px, -44px, 0) scale(1);
    }
    100% {
      opacity: 0;
      transform: translate3d(1px, -76px, 0) scale(0.98);
    }
  }

  /* With reduced motion the label appears where it is and fades, without moving */
  @media (prefers-reduced-motion: reduce) {
    .result {
      animation: result-fade var(--dur-result-still) linear forwards;
    }
  }
  @keyframes result-fade {
    0% {
      opacity: 0;
    }
    15%,
    65% {
      opacity: 0.96;
    }
    100% {
      opacity: 0;
    }
  }
</style>
