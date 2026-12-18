<script lang="ts">
  /**
   * A row of counts at the top of a page: side by side between hairlines on a wide screen, one row each on a phone,
   * label on the left and count on the right as on Progress.
   */
  let { items, label }: { items: { label: string; value: string | number }[]; label: string } = $props();
</script>

<dl class="figures panel" aria-label={label} style:--n={items.length}>
  {#each items as item (item.label)}
    <div class="figure">
      <dt>{item.label}</dt>
      <dd class="numeral">{item.value}</dd>
    </div>
  {/each}
</dl>

<style>
  .figures {
    margin: 0;
    display: grid;
    padding-block: 8px;
  }
  .figure {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 0;
    border-bottom: 1px solid var(--line);
  }
  .figure:last-child {
    border-bottom: 0;
  }
  dt {
    color: var(--ink-2);
    font-weight: 500;
  }
  dd {
    margin: 0;
    font-size: var(--fs-list-title);
    font-weight: 680;
  }
  @media (min-width: 768px) {
    .figures {
      grid-template-columns: repeat(var(--n), minmax(0, 1fr));
      padding-block: var(--pad);
    }
    .figure {
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      padding: 0 20px;
      border-bottom: 0;
      border-left: 1px solid var(--line);
    }
    .figure:first-child {
      padding-left: 0;
      border-left: 0;
    }
    dt {
      font-size: var(--fs-footnote);
    }
    dd {
      font-size: var(--fs-title);
    }
  }
</style>
