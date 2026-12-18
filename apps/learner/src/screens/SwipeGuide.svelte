<script lang="ts">
  import { radioGroup } from '@fluent/shared/radio-group';
  /**
   * Settings › Swipe guide (docs/decisions/0059-card-turns-both-ways.md): a tap turns the study card, and a swipe acts
   * on either face. It shows which action each of the four swipes carries and lets the learner assign them (decision
   * 0130), and brings the hints on the card back. Every action always keeps a swipe; picking the action another swipe
   * carries swaps the two.
   */
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { t } from '../lib/i18n.svelte.ts';
  import {
    ACTIONS,
    HIDE_KEY,
    RATING_KEYS,
    ACTION_LABELS,
    DEFAULT_LAYOUT,
    EXITS,
    SWIPE_ICONS,
    SWIPE_LABELS,
    assign,
    exitOf,
    isDefault,
    type Action,
    type Exit
  } from '../lib/gestures.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { demoReplay } from '../lib/gesture-demo-replay.svelte.ts';
  import { usage } from '../lib/usage.ts';

  const layout = $derived(settings.prefs.gestures);
  let picking = $state<Exit | null>(null);

  async function choose(exit: Exit, action: Action) {
    picking = null;
    if (layout[exit] === action) return;
    await settings.set('gestures', assign(layout, exit, action));
    usage.count('gestures.changed');
  }

  async function reset() {
    await settings.set('gestures', { ...DEFAULT_LAYOUT });
    usage.count('gestures.reset');
  }

  /** The gesture demonstration plays again over the study card (decision 0264) */
  function showGestures() {
    usage.count('gestures.demoReplayed');
    demoReplay.asked = true;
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
      <p class="caption intro">{t('tapToTurn')}</p>
      <h2 class="group-title">{t('swipes')}</h2>
      <ul class="rows">
        {#each EXITS as exit (exit)}
          <li>
            <button class="row" onclick={() => (picking = exit)}>
              <span class="arrow"><Icon name={SWIPE_ICONS[exit]} size={26} /></span>
              <!-- With larger text the action moves under the swipe, so no word of either is broken -->
              <span class="pair">
                <span class="grow">{t(SWIPE_LABELS[exit])}</span>
                <span class="value">{t(ACTION_LABELS[layout[exit]])}</span>
              </span>
              <span class="chev"><Icon name="chevron" size={22} stroke={2.1} /></span>
            </button>
          </li>
        {/each}
      </ul>
      <p class="caption note">{t('swipeSwapNote')}</p>
      <p class="caption note">{t('upDownNote')}</p>
      <p class="caption note">{t('recallTip')} {t('recognitionTip')}</p>
      <details>
        <summary>{t('keyboard')}</summary>
        {#each ACTIONS as action}
          <p class="caption">
            <kbd>{action === 'hide' ? HIDE_KEY : RATING_KEYS[action]}</kbd> · {t(ACTION_LABELS[action])}
          </p>
        {/each}
      </details>
      <ul class="rows more">
        <li><button class="row" onclick={showGestures}><span class="grow">{t('showGestures')}</span></button></li>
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
  label={picking ? t(SWIPE_LABELS[picking]) : t('swipeGuide')}
>
  {#if picking}
    {@const exit = picking}
    <h2 class="sheet-title">{t(SWIPE_LABELS[exit])}</h2>
    <ul class="rows" role="radiogroup" use:radioGroup={{ choose: false }} aria-label={t(SWIPE_LABELS[exit])}>
      {#each ACTIONS as action (action)}
        {@const selected = layout[exit] === action}
        {@const holder = exitOf(layout, action)}
        <li role="none">
          <button class="row" role="radio" aria-checked={selected} onclick={() => choose(exit, action)}>
            <span class="grow">
              {t(ACTION_LABELS[action])}
              {#if !selected}<span class="caption sub">
                  {t(SWIPE_LABELS[exit])} → {t(ACTION_LABELS[action])}<br />
                  {t(SWIPE_LABELS[holder])} → {t(ACTION_LABELS[layout[exit]])}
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
  .intro {
    margin: 0 0 22px;
    line-height: 1.4;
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
  .row .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
  summary {
    min-height: var(--tap);
    padding-block: 12px;
    color: var(--accent-text);
  }
  .sub {
    display: block;
    align-items: center;
    gap: 4px;
    margin-top: 4px;
  }
</style>
