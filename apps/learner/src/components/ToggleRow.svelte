<script lang="ts">
  /**
   * A settings row: what it turns on, an optional line under it, and its switch (Settings, Pronunciation, Study,
   * Topics). A disabled switch keeps its value.
   */
  import Toggle from './Toggle.svelte';
  const description = $props.id();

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
  <span class="grow">{label}</span>
  <Toggle {checked} {label} description={note ? description : undefined} {disabled} {onchange} />
  {#if note}<span id={description} class="caption note">{note}</span>{/if}
</li>

<style>
  .note {
    flex: 0 0 100%;
  }
  /*
   * The switch never squeezes its label to a column narrower than the label's longest word (a word is not broken
   * inside, decision 0060): when the row has no room for both, as with larger text and a long word, the switch goes
   * under the label, at the right. Where they fit, nothing changes.
   */
  .row {
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .row .grow {
    flex: 1 1 0;
    min-width: min-content;
  }
  .row:has(.note) .grow {
    font-weight: 550;
  }
  .row > :global(.toggle) {
    margin-left: auto;
  }
</style>
