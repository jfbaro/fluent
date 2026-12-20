<script lang="ts">
  /**
   * Settings › Swipe guide (docs/decisions/0059-card-turns-both-ways.md): a tap turns the study card, and a swipe acts
   * on either face. It shows which action each of the four swipes carries and lets the learner assign them (decision
   * 0130), and replays the demonstration on the current card (0338). Every action always keeps a swipe; picking the action another swipe
   * carries swaps the two.
   */
  import { radioGroup } from '@fluent/shared/radio-group';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import { overflows } from '../lib/overflow.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { t } from '../lib/i18n/i18n.svelte.ts';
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
  } from '../lib/study/gestures.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { replayGestures } from '../lib/study/gesture-demo-replay.svelte.ts';
  import { usage } from '../lib/usage/usage.ts';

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

  /** The gesture demonstration plays again over the study card (decision 0290) */
  function showGestures() {
    replayGestures();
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
    <div class="scroll preferences" use:overflows>
      <p class="caption">{t('tapToTurn')}</p>
      {#if study.status === 'card'}
        <button class="btn-secondary" onclick={showGestures}>
          <Icon name="play" size={20} /><ButtonLabel text={t('showGestures')} />
        </button>
      {/if}
      <h2 class="group-title">{t('swipes')}</h2>
      <ul class="rows">
        {#each EXITS as exit (exit)}
          <li>
            <button class="row" onclick={() => (picking = exit)}>
              <span class="arrow"><Icon name={SWIPE_ICONS[exit]} size={26} /></span>
              <!-- With larger text the action moves under the swipe, so no word of either is broken -->
              <span class="pair">
                <span class="grow">{t(SWIPE_LABELS[exit])}</span>
                <span class="value caption">{t(ACTION_LABELS[layout[exit]])}</span>
              </span>
              <span class="chev"><Icon name="chevron" size={22} stroke={2.1} /></span>
            </button>
          </li>
        {/each}
      </ul>
      {#if !isDefault(layout)}
        <button class="btn-text" onclick={reset}>{t('resetLayout')}</button>
      {/if}
      <p class="caption">{t('upDownNote')}</p>
      <p class="caption">{t('recallTip')} {t('recognitionTip')}</p>
      <details>
        <summary>{t('keyboard')}</summary>
        {#each ACTIONS as action}
          <p class="caption">
            <kbd>{action === 'hide' ? HIDE_KEY : RATING_KEYS[action]}</kbd> · {t(ACTION_LABELS[action])}
          </p>
        {/each}
      </details>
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
                  {t('swipeSwapPreview', { swipe: t(SWIPE_LABELS[holder]), action: t(ACTION_LABELS[layout[exit]]) })}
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
    min-height: 56px;
    gap: 12px;
    font-size: var(--fs-row);
  }
  .arrow {
    display: grid;
    place-items: center;
    flex: none;
    color: var(--accent);
  }
  .btn-secondary {
    margin-top: 16px;
  }
  .row .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  summary {
    min-height: var(--tap);
    padding-block: 12px;
    color: var(--accent-text);
  }
  .sub {
    display: block;
    margin-top: 4px;
  }
</style>
