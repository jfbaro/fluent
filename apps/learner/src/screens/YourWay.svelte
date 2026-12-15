<script lang="ts">
  /**
   * Your way (decision 0079): two choices after the first sign-in on this phone, before the first card. Both can be
   * skipped, and both stay in Settings. Meanings in English or in the learner's own language, and new cards per day.
   * On a phone with no own language (none of Portuguese, Spanish or French), only new cards per day (decision 0093).
   * In an English interface, the note under English meanings points to Translation assistance (decision 0118).
   */
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import { languageNameIn } from '@fluent/shared/languages';
  import TopBar from '../components/TopBar.svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import { t, uiLanguage } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { ownLanguage, settings, type ContentLanguage } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study.svelte.ts';
  import { usage } from '../lib/usage.ts';

  const PER_DAY = [5, 10, 20] as const;
  type PerDay = (typeof PER_DAY)[number];

  /** The learner's own language, the one the copy calls "your language"; null on a phone with none (decision 0093) */
  const own = ownLanguage();
  /** A language's name as the interface writes it on a button ("Inglês", "English"), without its region */
  const label = (code: string) => {
    const name = languageNameIn(code.split('-')[0]!, uiLanguage()) ?? code;
    return name.charAt(0).toLocaleUpperCase(uiLanguage()) + name.slice(1);
  };

  /** In English, Translate waits for Translation assistance (decision 0118), so the note says where to find it */
  const englishNote = $derived(uiLanguage() === 'en' ? t('meaningsEnglishAssistNote') : t('meaningsEnglishNote'));

  let meanings = $state<ContentLanguage>(settings.prefs.explanations === 'en' || !own ? 'en' : own);
  let perDay = $state<PerDay>(
    PER_DAY.includes(settings.prefs.newPerDay as PerDay) ? (settings.prefs.newPerDay as PerDay) : 10
  );
  let busy = $state(false);

  async function start() {
    busy = true;
    if (own) await settings.set('explanations', meanings);
    if (perDay !== settings.prefs.newPerDay) await study.setNewPerDay(perDay);
    await settings.set('choicesMade', true);
    usage.count('yourWay.chosen');
    router.go('/', { replace: true });
  }

  async function skip() {
    await settings.set('choicesMade', true);
    usage.count('yourWay.skipped');
    router.go('/', { replace: true });
  }
</script>

<div class="screen">
  <TopBar>
    {#snippet right()}<button class="btn-text nav" type="button" onclick={skip}>{t('skip')}</button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll your-way">
      <h1 class="screen-title">{t('yourWayTitle')}</h1>
      <p class="screen-lead">{own ? t('yourWayLead') : t('yourWayLeadOne')}</p>
      {#if own}
        <h2 class="choice-title">{t('meaningLanguage')}</h2>
        <Segmented
          label={t('meaningLanguage')}
          options={[
            { value: 'en', label: label('en') },
            { value: own, label: label(own) }
          ]}
          value={meanings}
          onchange={(v) => (meanings = v)}
        />
        <p class="choice-note">{meanings === 'en' ? englishNote : t('meaningsOwnNote')}</p>
      {/if}
      <h2 class="choice-title">{t('newCardsPerDay')}</h2>
      <Segmented
        label={t('newCardsPerDay')}
        options={PER_DAY.map((n) => ({ value: n, label: String(n) }))}
        value={perDay}
        onchange={(v) => (perDay = v)}
      />
      <p class="choice-note">
        {perDay === 5 ? t('newPerDayFewNote') : perDay === 10 ? t('newPerDayGoodNote') : t('newPerDayManyNote')}
      </p>
      <div class="actions">
        <button class="btn-primary" type="button" disabled={busy} onclick={start}>
          <ButtonLabel text={t('startStudying')} />
        </button>
      </div>
    </div>
  </div>
</div>

<style>
  .your-way {
    display: flex;
    flex-direction: column;
  }
  .choice-title {
    margin: 0 0 12px;
    font-size: var(--fs-list-title);
    font-weight: 700;
    letter-spacing: var(--track-list);
  }
  .choice-note {
    margin: 12px 0 32px;
    font-size: var(--fs-footnote);
    line-height: 1.4;
    color: var(--ink-2);
  }
  .actions {
    margin-top: auto;
    padding-top: 8px;
  }
</style>
