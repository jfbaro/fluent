<script lang="ts">
  /**
   * A settings row: what it turns on, an optional line under it, and its switch (Settings, Pronunciation, Advanced,
   * Topics). A disabled switch keeps its value.
   */
  import Toggle from './Toggle.svelte';

  let {
    label,
    note,
    checked,
    disabled = false,
    onchange
  }: {
    label: string;
    note?: string;
    checked: boolean;
    disabled?: boolean;
    onchange: (value: boolean) => void;
  } = $props();
</script>

<li class="row">
  <span class="grow">
    {label}{#if note}<span class="caption note">{note}</span>{/if}
  </span>
  <Toggle {checked} {label} {disabled} {onchange} />
</li>

<style>
  /* The line under the label reads as a paragraph, so it is not balanced like the label above it */
  .note {
    display: block;
    margin-top: 4px;
    text-wrap: pretty;
  }
</style>
