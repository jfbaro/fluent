<script lang="ts">
  import Icon from '../components/Icon.svelte';
</script>

<span class="brand"><span class="mark"><Icon name="cards" size={36} stroke={1.9} /></span>Fluent</span>

<style>
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: var(--fs-heading);
    font-weight: 780;
    letter-spacing: -0.026em;
  }
  .mark {
    color: var(--accent);
    display: inline-grid;
  }
</style>
