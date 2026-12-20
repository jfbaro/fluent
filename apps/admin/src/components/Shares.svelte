<script lang="ts">
  /**
   * A group of horizontal bars, each entry's share of the group's total, with the share and the count on the right.
   * Label and number columns have fixed widths, so bars start and end at the same place in every group.
   */
  import type { Share } from '../lib/usage/usage-view.ts';
  import { formatCount } from '../lib/format.ts';

  let { title, rows }: { title: string; rows: Share[] } = $props();
</script>

<div class="group shares-group">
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
  /* The group is its own container, so its columns fit the column it stands in, not the whole panel */
  .shares-group {
    container-type: inline-size;
  }
  .shares {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    row-gap: 10px;
    font-size: var(--fs-footnote);
  }
  /* Columns in fixed proportions, so every row and every group of one width puts its bar and numbers in the same
     place, and a label has room for its words on one line. In a narrow group the label takes its own line. */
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
      grid-template-columns: minmax(8.5rem, 3fr) minmax(2.5rem, 2fr) 2.8rem 3.4rem;
      grid-template-areas: 'label track share count';
    }
  }
  @container (min-width: 40rem) {
    li {
      grid-template-columns: minmax(11rem, 3fr) minmax(4rem, 2fr) 3.2rem 4rem;
      column-gap: 12px;
    }
  }
  .label {
    grid-area: label;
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
