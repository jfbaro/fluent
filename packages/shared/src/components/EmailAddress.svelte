<script lang="ts">
  /**
   * An email address that, when it is too long for the line, breaks after its @ and keeps the domain whole (R31).
   * Only a part longer than the whole line breaks inside, as a last resort.
   */
  let { address }: { address: string } = $props();
  const at = $derived(address.lastIndexOf('@'));
</script>

<span class="address">
  {address.slice(0, at + 1)}<wbr />{address.slice(at + 1)}
</span>

<style>
  .address {
    overflow-wrap: break-word;
  }
</style>
