<script lang="ts" generics="Row">
  /** The button for the next page of a `PagedList`, while there is one */
  import type { PagedList } from '../lib/paged-list.svelte.ts';

  let { list, label }: { list: PagedList<Row>; label: string } = $props();
</script>

{#if list.next}
  <div>
    <button class="button" disabled={list.paging} aria-busy={list.paging} onclick={() => list.more()}>{label}</button>
  </div>
{/if}

<style>
  div {
    margin-top: 12px;
  }
</style>
