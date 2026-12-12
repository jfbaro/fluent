<script lang="ts">
  /**
   * Settings › Swipe guide (docs/decisions/0012-gestures.md): choose the action of each swipe and
   * replay the gesture guide. Every action always keeps exactly one swipe; picking an action that
   * another direction holds swaps the two.
   */
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { t } from '../lib/i18n.svelte.ts';
  import {
    ACTION_LABELS,
    ACTIONS,
    DEFAULT_LAYOUT,
    DIRECTION_ICONS,
    DIRECTION_LABELS,
    DIRECTIONS,
    assign,
    directionOf,
    guideReplay,
    isDefault,
    type GestureAction
  } from '../lib/gestures.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import type { SwipeDirection } from '../lib/swipe.ts';
  import { usage } from '../lib/usage.ts';

  const layout = $derived(settings.prefs.gestures);
  let picking = $state<SwipeDirection | null>(null);

  async function choose(direction: SwipeDirection, action: GestureAction) {
    picking = null;
    if (layout[direction] === action) return;
    await settings.set('gestures', assign(layout, direction, action));
    usage.count('gestures.changed');
  }

  async function reset() {
    await settings.set('gestures', { ...DEFAULT_LAYOUT });
    usage.count('gestures.reset');
  }

  function showGuide() {
    guideReplay.pending = true;
    router.go('/', { direction: 'back' });
  }
</script>

<div class="screen">
  <TopBar title={t('swipeGuide')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <h2 class="group-title">{t('swipeDirections')}</h2>
      <ul class="rows">
        {#each DIRECTIONS as dir (dir)}
          <li>
            <button class="row" onclick={() => (picking = dir)}>
              <span class="arrow"><Icon name={DIRECTION_ICONS[dir]} size={26} /></span>
              <span class="grow">{t(DIRECTION_LABELS[dir])}</span>
              <span class="value">{t(ACTION_LABELS[layout[dir]])}</span>
              <span class="chev"><Icon name="chevron" size={22} stroke={2.1} /></span>
            </button>
          </li>
        {/each}
      </ul>
      <p class="caption note">{t('swipeSwapNote')}</p>
      <ul class="rows more">
        <li><button class="row" onclick={showGuide}><span class="grow">{t('showGuide')}</span></button></li>
        {#if !isDefault(layout)}
          <li><button class="row" onclick={reset}><span class="grow">{t('resetLayout')}</span></button></li>
        {/if}
      </ul>
    </div>
  </div>
</div>

<Sheet
  open={picking !== null}
  onclose={() => (picking = null)}
  label={picking ? t(DIRECTION_LABELS[picking]) : t('swipeGuide')}
>
  {#if picking}
    {@const dir = picking}
    <h2 class="sheet-title">{t(DIRECTION_LABELS[dir])}</h2>
    <ul class="rows" role="radiogroup" aria-label={t(DIRECTION_LABELS[dir])}>
      {#each ACTIONS as action (action)}
        {@const selected = layout[dir] === action}
        {@const holder = directionOf(layout, action)}
        <li role="none">
          <button class="row" role="radio" aria-checked={selected} onclick={() => choose(dir, action)}>
            <span class="grow">
              {t(ACTION_LABELS[action])}
              {#if !selected}<span class="caption sub">
                  <Icon name={DIRECTION_ICONS[holder]} size={16} />
                  {t(DIRECTION_LABELS[holder])}
                </span>{/if}
            </span>
            {#if selected}<span class="tick"><Icon name="check" size={24} stroke={2.4} /></span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</Sheet>

<style>
  .row {
    min-height: 60px;
    gap: 16px;
    font-size: var(--fs-row);
  }
  .arrow {
    display: grid;
    place-items: center;
    width: 32px;
    color: var(--accent);
  }
  .note {
    margin: 14px 0 0;
    line-height: 1.4;
  }
  .more {
    margin-top: 22px;
  }
  .more .row {
    color: var(--accent-text);
    font-weight: 600;
  }
  .sub {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 4px;
  }
</style>
