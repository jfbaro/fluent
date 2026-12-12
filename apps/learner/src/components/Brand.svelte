<script lang="ts">
  import Icon from '../components/Icon.svelte';
</script>

<span class="brand"><span class="mark"><Icon name="cards" size={30} stroke={2} /></span>Fluent</span>

<style>
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .mark {
    color: var(--accent);
    display: inline-grid;
  }
</style>
