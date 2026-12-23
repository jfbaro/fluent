<script lang="ts">
  /**
   * The end of a round, on the study card: today's answers, what comes next, and the missed cards, which come back only
   * when asked (0370). Under them, the notes and the one offer of `RoundEnd`.
   */
  import AnswerRows from './AnswerRows.svelte';
  import ButtonLabel from './ButtonLabel.svelte';
  import Icon from './Icon.svelte';
  import Offer from './Offer.svelte';
  import { t, when } from '../lib/i18n/i18n.svelte.ts';
  import { openLibraryAt } from '../lib/library/library-memo.ts';
  import { router } from '../lib/router.svelte.ts';
  import type { RoundEnd } from '../lib/study/round-end.svelte.ts';
  import { study } from '../lib/study/study.svelte.ts';

  let { end }: { end: RoundEnd } = $props();

  const done = $derived(study.progress.done);
  const total = $derived(study.progress.total);
  const finished = $derived(total > 0 && done === total);

  /** Library at its Hidden filter, from a study day with nothing to study */
  function showHidden(): void {
    openLibraryAt('hidden');
    router.toTab('/library');
  }
</script>

<div class="state">
  {#if finished}
    <div class="completion">
      <span class="state-mark" aria-hidden="true"><Icon name="check" size={22} stroke={2.6} /></span>
      <span>{done} {t(total === 1 ? 'ofOneCard' : 'ofCards', { n: total })}</span>
    </div>
  {/if}
  <h2 class="state-title">
    {study.missed
      ? t('roundDoneTitle')
      : t(finished ? 'allDoneTitle' : study.canKeepGoing ? 'todaysPlan' : 'nothingTitle')}
  </h2>
  <p class="state-body">
    {study.missed
      ? t('roundDoneBody')
      : study.nextDueAt
        ? t('allDoneNext', { when: when(study.nextDueAt) })
        : t(study.canKeepGoing ? 'nextRound' : 'nothingBody')}
  </p>
  {#if done > 0}
    <AnswerRows answered />
  {/if}
  {#if study.missed}
    <button class="btn-primary" data-usage="review-missed" onclick={() => study.reviewMissed()}>
      <ButtonLabel text={study.missed === 1 ? t('reviewMissedOne') : t('reviewMissed', { n: study.missed })} />
    </button>
  {/if}
  {#if study.canKeepGoing}
    <!-- The daily limit is a goal (0057). Another round stays available while new cards remain (0148). It is the
         screen's one filled button unless missed cards wait, whose review takes that place (0540). -->
    <button
      class={study.missed ? 'btn-secondary' : 'btn-primary'}
      data-usage="keep-going"
      onclick={() => void study.keepGoing()}
    >
      <Icon name="plus" size={20} /><ButtonLabel text={t('keepGoing')} />
    </button>
  {:else}
    {#if finished && !study.missed}<p class="state-body">{t('nothingTitle')}</p>{/if}
    {#if study.hiddenCount > 0}
      <button class="btn-secondary" data-usage="see-hidden" onclick={showHidden}>
        <ButtonLabel text={t('seeHiddenCards')} />
      </button>
    {/if}
  {/if}
  {#if done > 0}
    <button class="btn-text state-link" data-usage="see-progress" onclick={() => router.toTab('/progress')}>
      <ButtonLabel text={t('seeProgress')} />
    </button>
  {/if}
  {#if end.assistance}
    <p class="state-body">{t('translationHint')}</p>
    <button
      class="btn-text state-link start"
      data-usage="open-assistance"
      onclick={() => router.go('/settings/explanations')}
    >
      <ButtonLabel text={t('translationAssistance')} />
    </button>
  {/if}
  {#if end.earned}<p class="state-body">{t('inviteEarned')}</p>{/if}
  {#if end.offer}<Offer {...end.offer} />{/if}
</div>

<style>
  .state {
    flex: none;
    margin-block: auto;
    padding: var(--topbar) var(--pad) var(--section-gap);
    max-height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    touch-action: pan-y;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    justify-items: start;
  }
  .completion {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--accent-text);
    font-size: var(--fs-row);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .completion .state-mark {
    width: 36px;
    height: 36px;
    flex: none;
  }
  .state-body {
    margin: 0;
    font-size: var(--fs-row);
    line-height: 1.45;
    color: var(--ink-2);
  }
  /* The summary at the end of a round spans the state's width, as the buttons under it do */
  .state :global(.answers) {
    justify-self: stretch;
    margin: 0;
  }
  /* A flex box gives the label a width, so a long translation at large text gets smaller, then wraps (ButtonLabel) */
  .state-link {
    justify-self: center;
    display: flex;
    justify-content: center;
    max-width: 100%;
  }
  /* A link that belongs to the line above it stands at the same edge */
  .state-link.start {
    justify-self: start;
    justify-content: start;
  }

  /* Leave room for the next action on short screens. */
  @media (max-height: 700px) {
    .state {
      gap: var(--grid);
    }
    /* The answer counts are static. Keep full touch targets when the title and date both wrap. */
    .state :global(.answers .row) {
      min-height: 0;
      padding-block: var(--grid);
    }
  }
</style>
