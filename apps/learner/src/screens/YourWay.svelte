<script lang="ts">
  /**
   * First study plan (0079, 0332): one choice after the first sign-in on this phone, before the first card, new cards per
   * day. It can be skipped and stays in Settings. Meanings stay in English with Translate one tap away (decision 0370), so
   * a phone with its own language (Portuguese, Spanish or French, decision 0093) gets one line that says so; in an English
   * interface that line points to Translation assistance (decision 0118).
   */
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import TopBar from '../components/TopBar.svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import { t, uiLanguage } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { ownLanguage, settings } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import { usage } from '../lib/usage/usage.ts';

  const PER_DAY = [5, 10, 20] as const;
  type PerDay = (typeof PER_DAY)[number];

  /** The learner's own language, the one the copy calls "your language"; null on a phone with none (decision 0093) */
  const own = ownLanguage();
  /** In English, Translate waits for Translation assistance (decision 0118), so the note says where to find it */
  const englishNote = $derived(uiLanguage() === 'en' ? t('meaningsEnglishAssistNote') : t('meaningsEnglishNote'));

  let perDay = $state<PerDay>(
    PER_DAY.includes(settings.prefs.newPerDay as PerDay) ? (settings.prefs.newPerDay as PerDay) : 10
  );
  let busy = $state(false);

  async function start() {
    busy = true;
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
      {#if own}<p class="caption meanings-note">{englishNote}</p>{/if}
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
  .meanings-note {
    margin: 0 0 var(--section-gap);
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
