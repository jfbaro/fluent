<script lang="ts">
  /**
   * A group of horizontal bars, each entry's share of the group's total, with the share and the count on the right.
   * Label and number columns have fixed widths, so bars start and end at the same place in every group.
   */
  import type { Share } from '../lib/usage-view.ts';
  import { formatCount } from '../lib/format.ts';

  let { title, rows }: { title: string; rows: Share[] } = $props();
</script>

<div class="group">
  <h3 class="group-title">{title}</h3>
  {#if rows.every((r) => r.value === 0)}
    <p class="note">No data yet.</p>
  {:else}
    <ul class="shares">
      {#each rows as r (r.label)}
        <li>
          <span class="label">{r.label}</span>
          <span class="track" aria-hidden="true">
            <span class="bar" style:width="{Math.max(r.share * 100, r.value ? 1.5 : 0)}%"></span>
          </span>
          <span class="share">{Math.round(r.share * 100)}%</span>
          <span class="count">{formatCount(r.value)}</span>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .shares {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    row-gap: 10px;
    font-size: var(--fs-footnote);
  }
  /* Fixed columns, so every row and every group puts its bar and numbers in the same place. In a narrow panel the
     label takes its own line over the bar. */
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 2.8rem 3.4rem;
    grid-template-areas:
      'label label label'
      'track share count';
    column-gap: 10px;
    row-gap: 4px;
    align-items: center;
  }
  @container (min-width: 26rem) {
    li {
      grid-template-columns: 8.5rem minmax(2.5rem, 1fr) 2.8rem 3.4rem;
      grid-template-areas: 'label track share count';
    }
  }
  @container (min-width: 40rem) {
    li {
      grid-template-columns: 11rem minmax(4rem, 1fr) 3.2rem 4rem;
      column-gap: 12px;
    }
  }
  .label {
    grid-area: label;
    overflow-wrap: break-word;
    line-height: 1.3;
  }
  .track {
    grid-area: track;
    height: 8px;
    border-radius: 4px;
    background: var(--field);
    overflow: hidden;
  }
  .bar {
    display: block;
    height: 100%;
    border-radius: 4px;
    background: var(--chart-bar);
  }
  .share,
  .count {
    font-variant-numeric: tabular-nums;
  }
  .share {
    grid-area: share;
    text-align: right;
    font-weight: 650;
  }
  .count {
    grid-area: count;
    text-align: right;
    color: var(--ink-2);
  }
</style>
