<script lang="ts" generics="Row">
  /** What is on screen for a `PagedList`: the wait for its first page, that it is empty, or its rows and Show more */
  import type { Snippet } from 'svelte';
  import { invitations } from '../lib/invitation-copy.ts';
  import type { PagedList } from '../lib/paged-list.svelte.ts';
  import LoadingRows from './LoadingRows.svelte';
  import ShowMore from './ShowMore.svelte';

  let { list, empty, children }: { list: PagedList<Row>; empty: string; children: Snippet } = $props();
</script>

{#if list.results === 'pending'}
  <LoadingRows />
{:else if list.results === 'ready' && !list.rows.length}
  <p class="empty" role="status">{empty}</p>
{:else if list.results === 'ready'}
  {@render children()}
  <ShowMore {list} label={invitations.more} />
{/if}
