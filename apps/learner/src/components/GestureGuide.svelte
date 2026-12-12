<script lang="ts">
  /**
   * Gesture guide (docs/decisions/0012-gestures.md). Faint arrows float over the study card and drift
   * toward their swipe direction, each naming the action the learner's layout gives it. Opens over the
   * first card a learner sees and again from the study menu; Settings › Swipe guide changes the layout.
   * A modal <dialog> keeps focus inside and closes on Escape or Back.
   */
  import Icon from './Icon.svelte';
  import { t } from '../lib/i18n.svelte.ts';
  import { ACTION_LABELS, DIRECTION_ICONS, DIRECTION_LABELS, DIRECTIONS, type GestureLayout } from '../lib/gestures.ts';

  let { layout, card, onclose }: { layout: GestureLayout; card: HTMLElement | undefined; onclose: () => void } =
    $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let panelHeight = $state(260);
  let shown = $state(false);
  let rect = $state({ left: 0, top: 0, width: innerWidth, height: innerHeight });

  // The ghosts sit over the visible part of the card, above the panel.
  const area = $derived.by(() => {
    const top = rect.top + 18;
    const bottom = Math.min(rect.top + rect.height, innerHeight - panelHeight) - 18;
    return {
      left: rect.left + 14,
      right: rect.left + rect.width - 14,
      top,
      bottom: Math.max(top + 160, bottom),
      cx: rect.left + rect.width / 2
    };
  });

  function measure() {
    const r = card?.getBoundingClientRect();
    rect = r
      ? { left: r.left, top: r.top, width: r.width, height: r.height }
      : { left: 0, top: 0, width: innerWidth, height: innerHeight };
  }

  $effect(() => {
    if (!dialog) return;
    measure();
    dialog.showModal();
    const frame = requestAnimationFrame(() => (shown = true));
    addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', measure);
      if (dialog?.open) dialog.close();
    };
  });

  function cancel(e: Event) {
    e.preventDefault();
    onclose();
  }
</script>

<dialog bind:this={dialog} class="guide" class:shown aria-labelledby="gesture-guide-title" oncancel={cancel}>
  <div
    class="ghosts"
    aria-hidden="true"
    style:--left="{area.left}px"
    style:--right="{innerWidth - area.right}px"
    style:--top="{area.top}px"
    style:--bottom="{innerHeight - area.bottom}px"
    style:--cx="{area.cx}px"
    style:--cy="{(area.top + area.bottom) / 2}px"
  >
    <span class="touch"></span>
    {#each DIRECTIONS as dir, i (dir)}
      <span class="ghost ghost-{dir}" style:--delay="{i * 140}ms">
        <span class="disc"><Icon name={DIRECTION_ICONS[dir]} size={30} stroke={2.2} /></span>
        <span class="name">{t(ACTION_LABELS[layout[dir]])}</span>
      </span>
    {/each}
  </div>

  <div class="panel" bind:clientHeight={panelHeight}>
    <h2 id="gesture-guide-title" class="title">{t('swipeToReview')}</h2>
    <p class="body">{t('guideBody')}</p>
    <ul class="visually-hidden">
      {#each DIRECTIONS as dir (dir)}
        <li>{t(DIRECTION_LABELS[dir])}: {t(ACTION_LABELS[layout[dir]])}</li>
      {/each}
    </ul>
    <button class="btn-primary" onclick={onclose}>{t('gotIt')}</button>
  </div>
</dialog>

<style>
  .guide {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: 100%;
    max-height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    overflow: hidden;
  }
  .guide::backdrop {
    background: var(--scrim);
    opacity: 0;
    transition: opacity 260ms ease;
  }
  .guide.shown::backdrop {
    opacity: 1;
  }

  .ghosts {
    position: absolute;
    inset: 0;
    opacity: 0;
    transition: opacity 320ms ease 80ms;
  }
  .shown .ghosts {
    opacity: 1;
  }
  .ghost {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 8px;
    animation: drift 1500ms cubic-bezier(0.45, 0, 0.55, 1) var(--delay) infinite alternate;
  }
  .ghost-left {
    left: var(--left);
    top: var(--cy);
    translate: 0 -29px;
    flex-direction: column;
    align-items: flex-start;
    --dx: -12px;
    --dy: 0px;
  }
  .ghost-right {
    right: var(--right);
    top: var(--cy);
    translate: 0 -29px;
    flex-direction: column;
    align-items: flex-end;
    --dx: 12px;
    --dy: 0px;
  }
  .ghost-up {
    top: var(--top);
    left: var(--cx);
    translate: -50% 0;
    flex-direction: column;
    --dx: 0px;
    --dy: -12px;
  }
  .ghost-down {
    bottom: var(--bottom);
    left: var(--cx);
    translate: -50% 0;
    flex-direction: column-reverse;
    --dx: 0px;
    --dy: 12px;
  }
  .disc {
    display: grid;
    place-items: center;
    width: 58px;
    height: 58px;
    border-radius: 50%;
    color: var(--accent);
    /* Solid fallbacks first for browsers without color-mix (before iOS 16.2) */
    background: var(--surface);
    background: color-mix(in srgb, var(--surface) 78%, transparent);
    border: 1.5px solid var(--accent);
    border: 1.5px solid color-mix(in srgb, var(--accent) 45%, transparent);
    box-shadow: 0 6px 22px rgba(0, 0, 0, 0.14);
  }
  .name {
    padding: 6px 12px;
    border-radius: 999px;
    background: var(--surface);
    background: color-mix(in srgb, var(--surface) 90%, transparent);
    font-size: var(--fs-subhead);
    font-weight: 600;
    white-space: nowrap;
  }
  .touch {
    position: absolute;
    left: var(--cx);
    top: var(--cy);
    width: 22px;
    height: 22px;
    margin: -11px 0 0 -11px;
    border-radius: 50%;
    background: var(--surface);
    background: color-mix(in srgb, var(--surface) 85%, transparent);
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--surface) 60%, transparent);
    animation: ripple 1500ms ease-out infinite;
  }
  @keyframes drift {
    from {
      transform: translate3d(0, 0, 0);
      opacity: 0.6;
    }
    to {
      transform: translate3d(var(--dx), var(--dy), 0);
      opacity: 1;
    }
  }
  @keyframes ripple {
    to {
      box-shadow: 0 0 0 26px transparent;
    }
  }

  .panel {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    padding: 26px var(--pad) calc(22px + env(safe-area-inset-bottom));
    border-radius: 28px 28px 0 0;
    background: var(--surface);
    transform: translate3d(0, 100%, 0);
    transition: transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .shown .panel {
    transform: none;
  }
  .title {
    margin: 0 0 10px;
    font-size: var(--fs-title);
    font-weight: 800;
    letter-spacing: -0.03em;
  }
  .body {
    margin: 0 0 22px;
    font-size: var(--fs-row);
    line-height: 1.42;
    color: var(--ink-2);
  }

  @media (prefers-reduced-motion: reduce) {
    .ghost,
    .touch {
      animation: none;
    }
    .panel,
    .ghosts,
    .guide::backdrop {
      transition: none;
    }
  }
</style>
