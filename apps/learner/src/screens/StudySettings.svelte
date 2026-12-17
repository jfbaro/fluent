<script lang="ts">
  /**
   * Settings › Study (decision 0145): everything that shapes how the learner studies, in three parts: each day (new
   * cards and their topics), swiping (confirming a hide, what each swipe shows, the swipe guide) and the review
   * schedule (how sure to be of remembering, and the longest wait between reviews).
   */
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import { TOPICS } from '@fluent/shared/catalog';
  import Icon from '../components/Icon.svelte';
  import NavRow from '../components/NavRow.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { catalogCards } from '../lib/content.ts';
  import { formatNumber, t } from '../lib/i18n.svelte.ts';
  import { catalogTopics } from '../lib/new-card-choice.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study.svelte.ts';
  import { usage } from '../lib/usage.ts';

  const p = $derived(settings.prefs);
  /** Topics show once the catalog has cards in more than one (decision 0082) */
  const topicsOffered = catalogTopics(catalogCards()).size > 1;

  async function setRetention(v: number) {
    await settings.set('retention', v);
    await study.replan();
  }
</script>

<div class="screen">
  <TopBar title={t('study')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <h2 class="group-title">{t('eachDay')}</h2>
      <ul class="rows">
        <NavRow
          label={t('newCardsPerDay')}
          value={p.newPerDay ? String(p.newPerDay) : t('reviewsOnly')}
          path="/settings/new-cards"
        />
        {#if topicsOffered}
          <NavRow
            label={t('topics')}
            value={p.topics.length === TOPICS.length
              ? t('topicsAll')
              : t('countOf', { n: p.topics.length, total: TOPICS.length })}
            path="/settings/topics"
          />
        {/if}
      </ul>
      <h2 class="group-title">{t('swiping')}</h2>
      <ul class="rows">
        <ToggleRow
          label={t('confirmBeforeHiding')}
          checked={p.confirmHide}
          onchange={(v) => settings.set('confirmHide', v)}
        />
        <ToggleRow
          label={t('confirmBeforeSharing')}
          checked={p.confirmShare}
          onchange={(v) => settings.set('confirmShare', v)}
        />
        <ToggleRow
          label={t('swipeFeedback')}
          checked={p.swipeFeedback}
          onchange={(v) => {
            usage.count(v ? 'feedback.turnedOn' : 'feedback.turnedOff');
            void settings.set('swipeFeedback', v);
          }}
        />
        <NavRow label={t('swipeGuide')} path="/settings/swipe-guide" />
      </ul>
      <h2 class="group-title">{t('reviewSchedule')}</h2>
      <h3 class="sub">{t('desiredRetention')}</h3>
      <Segmented
        label={t('desiredRetention')}
        value={p.retention}
        onchange={setRetention}
        options={[
          { value: 0.85, label: '85%' },
          { value: 0.9, label: '90%' },
          { value: 0.95, label: '95%' }
        ]}
      />
      <p class="caption">{t('retentionHint')}</p>
      <h3 class="sub">{t('maximumInterval')}</h3>
      <Segmented
        label={t('maximumInterval')}
        value={p.maxInterval}
        onchange={(v) => settings.set('maxInterval', v)}
        options={[
          { value: 180, label: t('nDays', { n: formatNumber(180) }) },
          { value: 365, label: t('nDays', { n: formatNumber(365) }) },
          { value: 36500, label: t('century'), accessibleLabel: t('centuryDays', { n: formatNumber(36500) }) }
        ]}
      />
    </div>
  </div>
</div>

<style>
  /* Every row of a list here, the switch rows of ToggleRow included */
  .rows :global(.row) {
    min-height: 54px;
    padding: 8px 0;
    font-size: var(--fs-row);
  }
  .group-title {
    margin-top: 26px;
  }
  .group-title:first-child {
    margin-top: 4px;
  }
  /* A control under the group's title: its own name above it, in the secondary ink */
  .sub {
    margin: 14px 0 8px;
    font-size: var(--fs-callout);
    font-weight: 600;
    color: var(--ink-2);
  }
</style>
