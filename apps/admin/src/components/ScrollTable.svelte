<script lang="ts">
  /**
   * A table that scrolls sideways when it is wider than its panel. The scrolling region takes keyboard focus, so it
   * can be scrolled without a pointer (WCAG 2.1.1), its first column stays in view where space allows, and the edge that has more
   * columns past it fades. `startAtEnd` opens it on its last columns, for days that run oldest to newest.
   */
  import type { Snippet } from 'svelte';
  import { scrollEdges } from '../lib/scroll-edges.ts';

  let {
    label,
    children,
    class: extra = '',
    startAtEnd = false
  }: { label: string; children: Snippet; class?: string; startAtEnd?: boolean } = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="table-wrap" tabindex="0" role="region" aria-label={label} use:scrollEdges={startAtEnd}>
  <table class="table sticky {extra}">
    {@render children()}
  </table>
</div>
