<script lang="ts">
  /**
   * Reserve space inside the actual panel without inventing results or controls. Every section shows these until its
   * answer comes, and nothing once the message at the top says why it did not (R584).
   */
  import { feedback } from '../lib/feedback.svelte.ts';

  const widths = ['min(65%, 30ch)', 'min(80%, 38ch)', 'min(45%, 20ch)'];
</script>

{#if !feedback.error}
  <div role="status">
    <span class="visually-hidden">Loading…</span>
    <div class="stack" aria-hidden="true">
      {#each widths as width (width)}
        <span class="badge" style:width></span>
      {/each}
    </div>
  </div>
{/if}
