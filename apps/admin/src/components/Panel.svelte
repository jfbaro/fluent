<script lang="ts">
  /** A white panel with its title, an optional note under the title and an optional control beside it */
  import type { Snippet } from 'svelte';

  let {
    title,
    note,
    action,
    children,
    class: extra = ''
  }: { title: string; note?: string; action?: Snippet; children: Snippet; class?: string } = $props();
  const id = $props.id();
</script>

<section class="panel {extra}" aria-labelledby={id}>
  <div class="panel-head">
    <div>
      <h2 class="panel-title" {id}>{title}</h2>
      {#if note}<p class="note">{note}</p>{/if}
    </div>
    {#if action}{@render action()}{/if}
  </div>
  {@render children()}
</section>
