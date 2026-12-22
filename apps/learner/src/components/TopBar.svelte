<script lang="ts">
  /** Keep a screen’s name between the way back and the actions for this screen. */
  import type { Snippet } from 'svelte';
  import { fitText } from '@fluent/shared/fit-text';
  /** `wide`: the centre takes all the room the actions leave (Study's plan, Listen's time) */
  let {
    title = '',
    wide = false,
    left,
    right,
    center
  }: { title?: string; wide?: boolean; left?: Snippet; right?: Snippet; center?: Snippet } = $props();
  // Run after the list and its rows exist, including lazy screens. The preview behind an edge swipe is inert.
  function heading(node: HTMLElement, text: string) {
    const layer = node.closest('.layer');
    if (!location.pathname.startsWith('/settings') || !layer || layer.classList.contains('under')) return;
    let frame = 0;
    function enter() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!node.isConnected || node.closest('[inert]')) return;
        document.title = text + ' · Fluent';
        // A keyboard user can reach a row before this frame. Keep the focus they chose (0228).
        if (layer?.contains(document.activeElement) && document.activeElement !== node) return;
        const { returnRow, top } = history.state ?? {};
        const list = layer?.querySelector('.scroll');
        const row = returnRow && list?.querySelector<HTMLElement>('[data-destination="' + CSS.escape(returnRow) + '"]');
        if (list && row) list.scrollTop = top;
        (row || node).focus({ preventScroll: true });
      });
    }
    // A quick Back can reuse the layer before its exit transition finishes.
    layer.addEventListener('introstart', enter);
    enter();
    return {
      update(next: string) {
        text = next;
        if (!node.closest('[inert]')) document.title = text + ' · Fluent';
      },
      destroy() {
        cancelAnimationFrame(frame);
        layer?.removeEventListener('introstart', enter);
      }
    };
  }
</script>

<header class="bar" class:wide>
  <div class="side left">{@render left?.()}</div>
  <div class="center">
    {#if center}{@render center()}{:else if title}<h1
        tabindex="-1"
        use:heading={title}
        class="title"
        use:fitText={{ min: 0.8, wrapMin: 0.65, text: title }}
      >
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
  .bar.wide {
    grid-template-columns: auto minmax(0, 1fr) auto;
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
  /* Screen headings receive reading focus, but have no keyboard action. */
  .title:focus {
    outline: none;
  }
  .title {
    margin: 0;
    font-size: calc(var(--fs-bar) * var(--fit, 1));
    font-weight: 700;
    letter-spacing: var(--track-list);
    line-height: 1.2;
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
  }
</style>
