<script lang="ts">
  /**
   * First study plan (0079, 0332): two choices after the first sign-in on this phone, before the first card. Both can be
   * skipped, and both stay in Settings. Meanings in English or in the learner's own language, and new cards per day.
   * On a phone with no own language (none of Portuguese, Spanish or French), only new cards per day (decision 0093).
   * In an English interface, the note under English meanings points to Translation assistance (decision 0118).
   */
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import { languageNameIn } from '@fluent/shared/languages';
  import TopBar from '../components/TopBar.svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import { t, uiLanguage } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { ownLanguage, settings, type ContentLanguage } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import { usage } from '../lib/usage/usage.ts';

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
    <div class="scroll screen-intro your-way">
      <h1 class="screen-title">{t('yourWayTitle')}</h1>
      <p class="screen-lead">{t('yourWayLead')}</p>
      {#if own}
        <h2 class="group-title choice-title">{t('meaningLanguage')}</h2>
        <Segmented
          label={t('meaningLanguage')}
          options={[
            { value: 'en', label: label('en') },
            { value: own, label: label(own) }
          ]}
          value={meanings}
          onchange={(v) => (meanings = v)}
        />
        <!-- Share one space so the next choice stays put in either language (R357). -->
        <p class="caption choice-note" aria-live="polite">
          <span aria-hidden={meanings !== 'en'}>{englishNote}</span>
          <span aria-hidden={meanings === 'en'}>{t('meaningsOwnNote')}</span>
        </p>
      {/if}
      <h2 class="group-title choice-title">{t('newCardsPerDay')}</h2>
      <Segmented
        label={t('newCardsPerDay')}
        options={PER_DAY.map((n) => ({ value: n, label: String(n) }))}
        value={perDay}
        onchange={(v) => (perDay = v)}
      />
      <p class="caption choice-note" aria-live="polite">
        <span aria-hidden={perDay === 20}>{t('newPerDayNote', { n: perDay })}</span>
        <span aria-hidden={perDay !== 20}>{t('newPerDayManyNote')}</span>
      </p>
      <button class="btn-primary" type="button" disabled={busy} onclick={start}>
        <ButtonLabel text={t('startStudying')} />
      </button>
    </div>
  </div>
</div>

<style>
  .choice-title {
    margin-top: 0;
  }
  .choice-note {
    display: grid;
    margin-bottom: var(--section-gap);
  }
  .choice-note span {
    grid-area: 1 / 1;
  }
  .choice-note [aria-hidden='true'] {
    visibility: hidden;
  }
</style>
