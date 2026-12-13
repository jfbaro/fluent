<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    title = '',
    left,
    right,
    center
  }: { title?: string; left?: Snippet; right?: Snippet; center?: Snippet } = $props();
</script>

<header class="bar">
  <div class="side left">{@render left?.()}</div>
  <div class="center">
    {#if center}{@render center()}{:else}<h1 class="title">{title}</h1>{/if}
  </div>
  <div class="side right">{@render right?.()}</div>
</header>

<style>
  .bar {
    flex: none;
    height: var(--topbar);
    display: grid;
    /* Side actions keep their full width (translated labels such as Cancelar or Enregistrer); the title gives way and
       truncates instead. Equal side tracks keep the title centred while there is room. */
    grid-template-columns: minmax(max-content, 1fr) minmax(0, max-content) minmax(max-content, 1fr);
    column-gap: 8px;
    align-items: center;
    padding: 0 14px;
  }
  .side {
    display: flex;
    align-items: center;
    min-width: 0;
  }
  .right {
    justify-content: flex-end;
  }
  .center {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
  }
  .title {
    margin: 0;
    font-size: var(--fs-bar);
    font-weight: 780;
    letter-spacing: -0.024em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
