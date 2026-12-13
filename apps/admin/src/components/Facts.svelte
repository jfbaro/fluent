<script lang="ts">
  /** Facts as rows: what was counted on the left, with a note under it, and the value on the right in tabular figures */
  let { items }: { items: { label: string; value: string | number; note?: string }[] } = $props();
</script>

<dl class="facts">
  {#each items as item (item.label)}
    <div>
      <dt>
        {item.label}
        {#if item.note}<span class="meta">{item.note}</span>{/if}
      </dt>
      <dd>{item.value}</dd>
    </div>
  {/each}
</dl>
