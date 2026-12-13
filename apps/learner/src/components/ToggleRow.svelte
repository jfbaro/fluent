<script lang="ts">
  /** A settings row: what it turns on, an optional line under it, and its switch (Settings, Pronunciation, Advanced) */
  import Toggle from './Toggle.svelte';

  let {
    label,
    note,
    checked,
    onchange
  }: { label: string; note?: string; checked: boolean; onchange: (value: boolean) => void } = $props();
</script>

<li class="row">
  <span class="grow">
    {label}{#if note}<span class="caption note">{note}</span>{/if}
  </span>
  <Toggle {checked} {label} {onchange} />
</li>

<style>
  .note {
    display: block;
    margin-top: 4px;
  }
</style>
