<script lang="ts">
  /**
   * Bars on Progress: reviews per day or hour, and reviews coming up (decision 0065). Drawn in proportion to the
   * largest bar, with the same numbers in a table for screen readers.
   */
  import type { Bar } from '../lib/progress.ts';

  let {
    bars,
    caption,
    ahead = false
  }: {
    bars: Bar[];
    caption: string;
    /** Days still to come: lighter bars, and today's label stands out */
    ahead?: boolean;
  } = $props();

  const max = $derived(Math.max(4, ...bars.map((b) => b.value)));
</script>

<div class="chart" class:dense={bars.length > 7} class:ahead aria-hidden="true">
  {#each bars as b, i (b.date)}
    <div class="col">
      <div class="track">
        <span class="fill" class:zero={b.value === 0} style="height:{(b.value / max) * 100}%"></span>
      </div>
      <span class="axis-tick" class:now={ahead && i === 0}>{b.label}</span>
    </div>
  {/each}
</div>
<table class="visually-hidden">
  <caption>{caption}</caption>
  <tbody>
    {#each bars as b (b.date)}<tr><th>{new Date(b.date).toLocaleString()}</th><td>{b.value}</td></tr>{/each}
  </tbody>
</table>

<style>
  .chart {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: clamp(6px, 3.4vw, 14px);
    height: 140px;
    margin-bottom: 28px;
  }
  .chart.dense {
    gap: 4px;
  }
  .col {
    display: grid;
    grid-template-rows: 1fr auto;
    gap: 10px;
    min-width: 0;
  }
  .track {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .fill {
    width: 100%;
    max-width: 30px;
    min-height: 6px;
    border-radius: 8px;
    background: var(--chart-bar);
    /* Heights are set once, with no layout per frame; the bars grow in as one transform from the baseline */
    transform-origin: 50% 100%;
    animation: grow var(--dur-slow) var(--ease-out) both;
  }
  /* What is still to come is drawn lighter than what was done */
  .ahead .fill {
    opacity: 0.45;
  }
  @keyframes grow {
    from {
      transform: scaleY(0);
    }
  }
  .fill.zero {
    min-height: 3px;
    opacity: 0.25;
  }
  .dense .fill {
    border-radius: 3px;
  }
  .axis-tick {
    /* Seven day names must fit side by side on a 320pt phone */
    font-size: min(var(--fs-subhead), 4.2vw);
    color: var(--ink-2);
    text-align: center;
    white-space: nowrap;
    height: 18px;
  }
  .axis-tick.now {
    color: var(--ink);
    font-weight: 700;
  }
</style>
