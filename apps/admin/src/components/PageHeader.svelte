<script lang="ts">
  /** A section's title, one line on what it is for, and the controls that act on the whole page */
  import type { Snippet } from 'svelte';

  let { title, lead, actions }: { title: string; lead?: string; actions?: Snippet } = $props();
</script>

<header class="page-head">
  <div>
    <h1 class="page-title">{title}</h1>
    {#if lead}<p class="page-lead">{lead}</p>{/if}
  </div>
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
  .page-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 16px 24px;
    margin-bottom: 24px;
    padding: 8px 12px 0;
  }
  /* On a computer the title sits on the panels' edge; on a phone, on the brand's */
  @media (min-width: 1024px) {
    .page-head {
      padding: 0;
    }
  }
  .page-head > div:first-child {
    flex: 1 1 20rem;
    min-width: 0;
  }
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
  }
</style>
