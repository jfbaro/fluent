<script lang="ts">
  /**
   * Settings › Swipe guide (docs/decisions/0059-card-turns-both-ways.md): a tap turns the study card, and a swipe
   * rates on either face. It shows which rating each side carries, that up is Know it by heart and down hides the
   * card (decision 0070), how to choose a rating, and brings the hints on the card back. Both side ratings always keep
   * a side; picking the rating the other side carries swaps the two. Up and down never move.
   */
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { t } from '../lib/i18n.svelte.ts';
  import {
    DEFAULT_LAYOUT,
    HIDE_WAY,
    RATING_LABELS,
    SIDE_RATINGS,
    SIDES,
    SWIPE_ICONS,
    SWIPE_LABELS,
    UP_RATING,
    assign,
    isDefault,
    sideOf,
    type Side,
    type SideRating
  } from '../lib/gestures.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings, TIPS_SHOWN } from '../lib/settings.svelte.ts';
  import { usage } from '../lib/usage.ts';

  const layout = $derived(settings.prefs.gestures);
  let picking = $state<Side | null>(null);

  async function choose(side: Side, outcome: SideRating) {
    picking = null;
    if (layout[side] === outcome) return;
    await settings.set('gestures', assign(layout, side, outcome));
    usage.count('gestures.changed');
  }

  async function reset() {
    await settings.set('gestures', { ...DEFAULT_LAYOUT });
    usage.count('gestures.reset');
  }

  function showTips() {
    usage.count('tips.replayed');
    void settings.set('tipsLeft', TIPS_SHOWN);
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
        {#each SIDES as side (side)}
          <li>
            <button class="row" onclick={() => (picking = side)}>
              <span class="arrow"><Icon name={SWIPE_ICONS[side]} size={26} /></span>
              <!-- With larger text the rating moves under the side, so no word of either is broken -->
              <span class="pair">
                <span class="grow">{t(SWIPE_LABELS[side])}</span>
                <span class="value">{t(RATING_LABELS[layout[side]])}</span>
              </span>
              <span class="chev"><Icon name="chevron" size={22} stroke={2.1} /></span>
            </button>
          </li>
        {/each}
        <!-- Up always gives Know it by heart, so its row is not a choice -->
        <li class="row">
          <span class="arrow"><Icon name={SWIPE_ICONS.up} size={26} /></span>
          <span class="pair">
            <span class="grow">{t(SWIPE_LABELS.up)}</span>
            <span class="value">{t(RATING_LABELS[UP_RATING])}</span>
          </span>
        </li>
        <!-- Down always hides the card -->
        <li class="row">
          <span class="arrow"><Icon name={SWIPE_ICONS[HIDE_WAY]} size={26} /></span>
          <span class="pair">
            <span class="grow">{t(SWIPE_LABELS[HIDE_WAY])}</span>
            <span class="value">{t('hideCard')}</span>
          </span>
        </li>
      </ul>
      <p class="caption note">{t('swipeSwapNote')}</p>
      <p class="caption note">{t('upNote')}</p>
      <p class="caption note">{t('downNote')}</p>
      <p class="caption note">{t('recallTip')} {t('recognitionTip')}</p>
      <ul class="rows more">
        <li><button class="row" onclick={showTips}><span class="grow">{t('showTips')}</span></button></li>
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
    {@const side = picking}
    <h2 class="sheet-title">{t(SWIPE_LABELS[side])}</h2>
    <ul class="rows" role="radiogroup" aria-label={t(SWIPE_LABELS[side])}>
      {#each SIDE_RATINGS as outcome (outcome)}
        {@const selected = layout[side] === outcome}
        {@const holder = sideOf(layout, outcome)}
        <li role="none">
          <button class="row" role="radio" aria-checked={selected} onclick={() => choose(side, outcome)}>
            <span class="grow">
              {t(RATING_LABELS[outcome])}
              {#if !selected}<span class="caption sub">
                  <Icon name={SWIPE_ICONS[holder]} size={16} />
                  {t(SWIPE_LABELS[holder])}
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
  .sub {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 4px;
  }
</style>
