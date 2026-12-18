<script lang="ts">
  /** A section's title, one line on what it is for, and the controls that act on the whole page */
  import { fitText } from '@fluent/shared/fit-text';
  import type { Snippet } from 'svelte';

  let { title, lead, actions }: { title: string; lead?: string; actions?: Snippet } = $props();
</script>

<header class="page-head">
  <div>
    <h1 class="page-title" use:fitText={{ min: 0.8, text: title }} tabindex="-1">{title}</h1>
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
    padding-top: 20px;
  }
  /* The title starts on the panels' edge, as the brand and the first tab do on a phone */
  @media (min-width: 1024px) {
    .page-head {
      align-items: center;
      padding-top: 0;
    }
  }
  .page-head > div:first-child {
    flex: 1 1 20rem;
    min-width: 0;
  }
  .actions {
    min-width: 0;
    max-width: 100%;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
  }
  @media (max-width: 767.98px) {
    .actions,
    .actions :global(.button) {
      width: 100%;
    }
  }
</style>
