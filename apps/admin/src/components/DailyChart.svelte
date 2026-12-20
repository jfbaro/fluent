<script lang="ts">
  import { wording } from '../lib/wording.ts';

  /**
   * Reviews per day as columns on an honest time axis: every day of the period has a place, quiet days included.
   * The plot is one control (one keyboard stop, not one per day): pointing or tapping anywhere picks the nearest day,
   * and the arrow keys, Home and End move between days. A column is only a few pixels wide on a phone, so a day is
   * never a target of its own (design audit D03). The table beside it stays the way to read every number.
   */
  import type { UsageReport } from '@fluent/shared/api';
  import { joinMeta } from '@fluent/shared/typeset';
  import { formatCount, formatDayShort, formatDuration, plural } from '../lib/format.ts';
  import { scaleTop } from '../lib/usage/usage-view.ts';
  import { dayAt, stepDay } from '../lib/usage/chart-days.ts';

  type Day = UsageReport['daily'][number];
  let { series }: { series: Day[] } = $props();

  /** The top gridline: the busiest day rounded up to a round number */
  const top = $derived(scaleTop(Math.max(...series.map((d) => d.reviews))));
  const middle = $derived(series[Math.floor((series.length - 1) / 2)]);
  /** The day being read, kept while the plot has focus so the keys start from it */
  let picked = $state(-1);
  /** Whether the day's numbers show */
  let shown = $state(false);
  let plot = $state<HTMLElement>();
  const row = $derived(series[picked]);

  function describe(d: Day) {
    return `${formatDayShort(d.day)}: ${plural(d.reviews, 'review', 'reviews')}, ${plural(d.learners, 'learner', 'learners')}`;
  }

  function pick(e: PointerEvent) {
    if (!plot || !series.length) return;
    const box = plot.getBoundingClientRect();
    picked = dayAt(e.clientX - box.left, box.width, series.length);
    shown = true;
  }

  /** A mouse moving away hides the numbers; a lifted finger keeps them, and so does a plot reached by keyboard */
  function leave(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (e.pointerType === 'mouse' && !e.currentTarget.matches(':focus-visible')) shown = false;
  }

  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      shown = false;
      return;
    }
    const next = stepDay(e.key, picked, series.length);
    if (next === null) return;
    e.preventDefault();
    picked = next;
    shown = true;
  }

  function focus() {
    if (!row) picked = series.length - 1;
    shown = true;
  }
</script>

<div
  class="chart"
  role="slider"
  tabindex="0"
  aria-label={wording.daily}
  aria-valuemin={0}
  aria-valuemax={Math.max(series.length - 1, 0)}
  aria-valuenow={Math.max(picked, 0)}
  aria-valuetext={row ? describe(row) : wording.arrows}
  onpointerdown={pick}
  onpointermove={pick}
  onpointerleave={leave}
  onkeydown={key}
  onfocus={focus}
  onblur={() => (shown = false)}
>
  <div class="scale" aria-hidden="true">
    <span>{formatCount(top)}</span>
    <span>{formatCount(top / 2)}</span>
    <span>0</span>
  </div>
  <div class="plot" bind:this={plot}>
    {#each series as d, i (d.day)}
      <span class="col" class:picked={shown && i === picked}>
        <span class="bar" style:height="{(d.reviews / top) * 100}%"></span>
      </span>
    {/each}
  </div>
  <div class="axis meta" aria-hidden="true">
    <span>{formatDayShort(series[0]?.day ?? '')}</span>
    {#if middle}<span>{formatDayShort(middle.day)}</span>{/if}
    <span>{formatDayShort(series.at(-1)?.day ?? '')}</span>
  </div>
  {#if shown && row}
    <div class="tip" aria-hidden="true">
      <strong>{formatCount(row.reviews)} reviews</strong>
      <span>{formatDayShort(row.day)}</span>
      <span>
        {joinMeta([
          plural(row.learners, 'learner', 'learners'),
          plural(row.sessions, 'session', 'sessions'),
          formatDuration(row.activeMs)
        ])}
      </span>
    </div>
  {/if}
</div>

<style>
  .chart {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: 200px auto;
    column-gap: 12px;
    padding-block: 0.65em;
  }
  .scale {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: flex-end;
    margin: -0.6em 0;
    font-size: var(--fs-caption);
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .plot {
    display: flex;
    align-items: flex-end;
    gap: min(3px, 0.34%);
    /* Gridlines at the top, the middle and the base */
    background:
      linear-gradient(var(--line), var(--line)) top / 100% 1px no-repeat,
      linear-gradient(var(--line), var(--line)) center / 100% 1px no-repeat;
    border-bottom: 1px solid var(--track);
    /* A finger moving across the plot reads days instead of scrolling the page sideways */
    touch-action: pan-y;
    cursor: crosshair;
  }
  .col {
    flex: 1;
    height: 100%;
    min-width: 0;
    display: flex;
    align-items: flex-end;
    border-radius: 4px 4px 0 0;
  }
  .bar {
    display: block;
    width: 100%;
    max-width: 28px;
    min-height: 2px;
    margin: 0 auto;
    border-radius: 4px 4px 0 0;
    background: var(--chart-bar);
  }
  .col.picked .bar {
    background: var(--accent-pressed);
  }
  .tip {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
    margin-top: 12px;
    font-size: var(--fs-caption);
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .tip strong {
    color: var(--ink);
    font-size: var(--fs-footnote);
  }
  @container (width < 20rem) {
    .axis span:nth-child(2) {
      display: none;
    }
    .chart .axis {
      grid-column: 1 / -1;
    }
  }
  .axis {
    grid-column: 2;
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
    font-size: var(--fs-caption);
  }
</style>
