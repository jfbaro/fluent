<script lang="ts">
  /**
   * An email address that, when it is too long for the line, breaks after its @ and keeps each side whole (R31, R76):
   * a side that does not fit moves whole to the next line, even when it has hyphens of its own
   * (universidade-federal.edu.br). Only a side longer than the whole line breaks inside, as a last resort
   * (line-breaks.css).
   */
  let { address }: { address: string } = $props();
  const at = $derived(address.lastIndexOf('@'));
</script>

<span class="part">{address.slice(0, at + 1)}</span><wbr /><span class="part">{address.slice(at + 1)}</span>

<style>
  /* A part is one piece on the line, so the line breaks around it, not at its hyphens */
  .part {
    display: inline-block;
    max-width: 100%;
  }
  /* Measure both sides including literal hyphens without rewriting the address. */
  :global([data-measure-words]) .part {
    white-space: nowrap;
  }
</style>
