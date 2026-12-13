<script lang="ts">
  /**
   * Reviews per day as columns on an honest time axis: every day of the period has a place, quiet days included.
   * Pointing at a day, or moving to it with the keyboard, shows its numbers.
   */
  import type { UsageReport } from '@fluent/shared/api';
  import { joinMeta } from '@fluent/shared/typeset';
  import { formatCount, formatDayShort, formatDuration, plural } from '../lib/format.ts';
  import { scaleTop } from '../lib/usage-view.ts';

  type Day = UsageReport['daily'][number];
  let { series }: { series: Day[] } = $props();

  /** The top gridline: the busiest day rounded up to a round number */
  const top = $derived(scaleTop(Math.max(...series.map((d) => d.reviews))));
  const middle = $derived(series[Math.floor((series.length - 1) / 2)]);
  let tip = $state<{ x: number; row: Day } | null>(null);

  function show(e: PointerEvent | FocusEvent, row: Day) {
    const el = e.currentTarget as HTMLElement;
    const plot = el.parentElement!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    tip = { x: box.left - plot.left + box.width / 2, row };
  }
</script>

<div class="chart">
  <div class="scale" aria-hidden="true">
    <span>{formatCount(top)}</span>
    <span>{formatCount(top / 2)}</span>
    <span>0</span>
  </div>
  <div class="plot" role="group" aria-label="Reviews per day" onpointerleave={() => (tip = null)}>
    {#each series as d (d.day)}
      <button
        class="col"
        aria-label="{formatDayShort(d.day)}: {d.reviews} reviews, {d.learners} learners"
        onpointerenter={(e) => show(e, d)}
        onfocus={(e) => show(e, d)}
        onblur={() => (tip = null)}
      >
        <span class="bar" style:height="{(d.reviews / top) * 100}%"></span>
      </button>
    {/each}
    {#if tip}
      <div class="tip" style:left="{tip.x}px" role="status">
        <strong>{formatCount(tip.row.reviews)} reviews</strong>
        <span>{formatDayShort(tip.row.day)}</span>
        <span>
          {joinMeta([
            plural(tip.row.learners, 'learner', 'learners'),
            plural(tip.row.sessions, 'session', 'sessions'),
            formatDuration(tip.row.activeMs)
          ])}
        </span>
      </div>
    {/if}
  </div>
  <div class="axis meta" aria-hidden="true">
    <span>{formatDayShort(series[0]?.day ?? '')}</span>
    {#if middle}<span>{formatDayShort(middle.day)}</span>{/if}
    <span>{formatDayShort(series.at(-1)?.day ?? '')}</span>
  </div>
</div>

<style>
  .chart {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: 200px auto;
    column-gap: 12px;
  }
  .scale {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: flex-end;
    margin: -0.6em 0;
    font-size: var(--fs-caption);
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .plot {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 3px;
    /* Gridlines at the top, the middle and the base */
    background:
      linear-gradient(var(--line), var(--line)) top / 100% 1px no-repeat,
      linear-gradient(var(--line), var(--line)) center / 100% 1px no-repeat;
    border-bottom: 1px solid var(--track);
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
  .col:hover .bar,
  .col:focus-visible .bar {
    background: var(--accent-pressed);
  }
  .tip {
    position: absolute;
    top: 0;
    transform: translate(-50%, calc(-100% - 8px));
    display: grid;
    gap: 2px;
    padding: 10px 14px;
    border-radius: var(--radius-control);
    background: var(--surface);
    box-shadow:
      var(--surface-shadow),
      0 0 0 1px var(--line);
    font-size: var(--fs-caption);
    color: var(--ink-2);
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }
  .tip strong {
    color: var(--ink);
    font-size: var(--fs-footnote);
  }
  .axis {
    grid-column: 2;
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
    font-size: var(--fs-caption);
  }
</style>
