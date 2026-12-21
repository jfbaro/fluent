<script lang="ts">
  /**
   * Bars on Progress: reviews per day or hour, and reviews coming up (decisions 0065 and 0104). Drawn in proportion
   * to the largest bar, with the same numbers in a table for screen readers. Only the peak has a number
   * on a dense chart. When labels need more space, give each bar and count its own row (0311).
   */
  import { dateFormatter } from '../lib/i18n/i18n.svelte.ts';
  import { chartPeak, type Bar } from '../lib/progress/progress.ts';

  let {
    bars,
    caption,
    ahead = false,
    hourly = false,
    today
  }: {
    bars: Bar[];
    caption: string;
    /** Days still to come: lighter bars, still 3:1 against the card (decision 0191) */
    ahead?: boolean;
    /** Bars of today's hours: the table names hours, other charts name days */
    hourly?: boolean;
    /** Index of today's bar, whose label stands out */
    today?: number;
  } = $props();
  /** Share one formatter across the rows. The phone may have changed time zone since the last report. */
  const dates = $derived.by(() => {
    void bars;
    return dateFormatter(hourly);
  });

  const peak = $derived(chartPeak(bars.map((b) => b.value)));
  const dense = $derived(bars.length > 7);
</script>

<div class="chart" class:dense class:ahead class:wide={peak.scale >= 1000} aria-hidden="true">
  {#each bars as b, i (b.date)}
    {@const numbered = b.value > 0 && (!dense || i === peak.index)}
    <div class="col">
      <span class="axis-tick" class:now={i === today} class:extra={!b.label}>
        {b.label || (hourly ? i : new Date(b.date).getDate())}
      </span>
      <div class="track" style="--share:{b.value / peak.scale}">
        <span class="fill" class:zero={b.value === 0}></span>
        <span class="amount" class:value={numbered} class:extra={!numbered}>{b.value}</span>
      </div>
    </div>
  {/each}
</div>
<table class="visually-hidden">
  <caption>{caption}</caption>
  <tbody>
    {#each bars as b (b.date)}<tr><th>{dates.format(b.date)}</th><td>{b.value}</td></tr>{/each}
  </tbody>
</table>

<style>
  .chart {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: clamp(6px, 3.4vw, 14px);
    height: 140px;
    font-variant-numeric: tabular-nums;
    margin-bottom: 28px;
  }
  .chart.dense {
    padding-inline: var(--inset);
    gap: 4px;
  }
  .col {
    display: grid;
    grid-template-rows: 1fr auto;
    gap: 10px;
    min-width: 0;
  }
  /* The tallest bar leaves room above it for its number, so nothing reaches the top of the chart */
  .track {
    --number-room: 24px;
    display: flex;
    flex-direction: column-reverse;
    align-items: center;
  }
  .amount {
    margin-bottom: 6px;
    font-size: var(--fs-caption);
    font-weight: 600;
    line-height: 1;
    letter-spacing: var(--track-small);
    color: var(--ink-2);
    animation: fade-in var(--dur-slow) var(--ease-out) both;
  }
  .fill {
    flex: none;
    width: 100%;
    max-width: 30px;
    height: calc((100% - var(--number-room)) * var(--share));
    min-height: 6px;
    border-radius: 6px 6px 2px 2px;
    background: var(--chart-bar);
    /* Heights are set once, with no layout per frame; the bars grow in as one transform from the baseline */
    transform-origin: 50% 100%;
    animation: grow var(--dur-slow) var(--ease-out) both;
  }
  /* What is still to come is drawn lighter than what was done, its own colour still 3:1 against the card */
  .ahead .fill {
    background: var(--chart-ahead);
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
    grid-row: 2;
    justify-self: center;
  }
  .axis-tick.now {
    color: var(--accent-text);
    font-weight: 700;
  }
  .extra {
    visibility: hidden;
  }
  /* One label, proportional bar and count per row. Use the same dates, order and accessible table. */
  .chart.wide,
  :global([data-large-text]) .chart {
    height: auto;
    padding: 0;
    grid-auto-flow: row;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--inset);
  }
  :is(.wide, :global([data-large-text]) .chart) :is(.col, .track) {
    display: contents;
  }
  :is(.wide, :global([data-large-text]) .chart) .fill {
    width: calc(100% * var(--share));
    max-width: none;
    height: var(--inset);
    border-radius: 2px 6px 6px 2px;
    animation: none;
  }
  :is(.wide, :global([data-large-text]) .chart) :is(.amount, .axis-tick) {
    grid-row: auto;
    visibility: visible;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    margin: 0;
    justify-self: start;
  }
  :is(.wide, :global([data-large-text]) .chart) .amount {
    justify-self: end;
    color: var(--ink);
  }
</style>
