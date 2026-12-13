<script lang="ts">
  /**
   * A table that scrolls sideways when it is wider than its panel. The scrolling region takes keyboard focus, so it
   * can be scrolled without a pointer (WCAG 2.1.1), and its first column stays in view.
   */
  import type { Snippet } from 'svelte';

  let { label, children, class: extra = '' }: { label: string; children: Snippet; class?: string } = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="table-wrap" tabindex="0" role="region" aria-label={label}>
  <table class="table sticky {extra}">
    {@render children()}
  </table>
</div>
