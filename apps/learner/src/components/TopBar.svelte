<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fitText } from '@fluent/shared/fit-text';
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
    {#if center}{@render center()}{:else}<h1 class="title" use:fitText={{ min: 0.8, wrapMin: 0.65, text: title }}>
        {title}
      </h1>{/if}
  </div>
  <div class="side right">{@render right?.()}</div>
</header>

<style>
  .bar {
    flex: none;
    height: var(--topbar);
    display: grid;
    /* Side actions keep their full width (translated labels such as Cancelar or Enregistrer); the title gives way.
       Equal side tracks keep the title centred while there is room. */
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
  /* A long title (Nouvelles cartes par jour on a small phone) is set up to a fifth smaller so it stays whole
     (decision 0048). Longer still, it takes two balanced lines, a little smaller again if its longest word needs it;
     the ellipsis is only a last resort. */
  .title {
    margin: 0;
    font-size: calc(var(--fs-bar) * var(--fit, 1));
    font-weight: 780;
    letter-spacing: var(--track-heading);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .title:global([data-overfull]) {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
    text-wrap: balance;
    text-align: center;
    line-height: 1.1;
    overflow-wrap: break-word;
  }
</style>
