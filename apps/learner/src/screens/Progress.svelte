<script lang="ts">
  /** The learner’s own recall estimate and activity, read from this phone. */
  import { card, catalogCards } from '../lib/study/content.ts';
  import BarChart from '../components/BarChart.svelte';
  import Icon from '../components/Icon.svelte';
  import NewCardsSuggestion from '../components/NewCardsSuggestion.svelte';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import type { ReviewRecord, Snapshot } from '../lib/storage/db.ts';
  import { hardest, type Difficulty } from '../lib/study/difficulty.ts';
  import { LEVEL_RULES, placing, shownBand, type Band } from '../lib/study/level.ts';
  import { catalogGraded } from '../lib/study/new-card-choice.ts';
  import type { StringKey } from '../lib/i18n/strings.ts';
  import { formatDayRange, formatDuration, t, weekdayShort } from '../lib/i18n/i18n.svelte.ts';
  import { offeredSuggestion, type DismissedSuggestion } from '../lib/progress/profile.ts';
  import { dueForecast, estimateChange, periodStats, type Period } from '../lib/progress/progress.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import { fitText } from '@fluent/shared/fit-text';
  import { joinMeta } from '@fluent/shared/typeset';
  import { overflows } from '../lib/overflow.ts';
  import { usage } from '../lib/usage/usage.ts';

  const LEVEL_NAMES: Record<Band, StringKey> = {
    1: 'levelBasic',
    2: 'levelMedium',
    3: 'levelDifficult',
    4: 'levelVeryDifficult'
  };
  /** The level shows once the catalog grades its cards (decision 0082) */
  const graded = catalogGraded(catalogCards());

  /** Expressions listed under Hardest for you */
  const HARDEST_SHOWN = 5;
  const DISMISSED_KEY = 'suggestionDismissed';

  const returning = history.state?.report;
  let period = $state<Period>(returning?.period ?? '7');
  function openCard(row: HTMLButtonElement, id: string) {
    history.replaceState({ ...history.state, report: { period, id, top: row.closest('.scroll')?.scrollTop } }, '');
    router.go('/library/' + id);
  }
  function restoreRow(row: HTMLButtonElement, id: string) {
    if (id !== returning?.id || row.closest('[inert]')) return;
    const frame = requestAnimationFrame(() => {
      const list = row.closest('.scroll');
      if (!list || row.closest('[inert]')) return;
      list.scrollTop = returning.top;
      row.focus({ preventScroll: true });
    });
    return { destroy: () => cancelAnimationFrame(frame) };
  }
  let reviews = $state<ReviewRecord[]>([]);
  let snapshots = $state<Snapshot[]>([]);
  let estimate = $state<{ estimate: number; studied: number } | null>(null);
  let dismissed = $state<DismissedSuggestion | null>(null);
  let loaded = $state(false);
  /** The page holds more than it shows: its last line fades instead of being cut (decision 0104) */
  let cut = $state(false);

  $effect(() => {
    const db = app.db;
    if (!db) return;
    void Promise.all([
      db.allReviews(),
      db.all<Snapshot>('snapshots'),
      study.estimate(),
      db.meta<DismissedSuggestion>(DISMISSED_KEY)
    ]).then(([r, s, e, d]) => {
      reviews = r;
      snapshots = s;
      estimate = e;
      dismissed = d ?? null;
      loaded = true;
    });
  });

  const stats = $derived(periodStats(reviews, period, Date.now(), weekdayShort));
  const activityTitle = $derived(period === 'today' ? t('hourlyReviews') : t('dailyReviews'));
  /** Which days the chart covers, so a dip can be matched to a week away (decision 0191) */
  const range = $derived(
    period === 'today' ? null : formatDayRange(stats.bars[0]!.date, stats.bars[stats.bars.length - 1]!.date)
  );
  const change = $derived(estimate ? estimateChange(snapshots, estimate.estimate, Date.now(), 30) : null);
  const pct = $derived(stats.recallTotal ? Math.round((stats.recallSuccess / stats.recallTotal) * 100) : null);
  const recallLine = $derived(
    stats.recallTotal
      ? joinMeta([
          t('scheduledRecalls', { a: stats.recallSuccess, b: stats.recallTotal }),
          stats.recallTotal < 20 && t('smallSample')
        ])
      : t('noScheduledRecalls')
  );

  // Decision 0065: what the learner's own history says about their study, all from the phone.
  const suggestion = $derived(
    loaded ? offeredSuggestion(app.profile?.suggestion, settings.prefs.newPerDay, dismissed, Date.now()) : null
  );
  const coming = $derived.by(() => {
    void study.revision;
    return loaded ? dueForecast(study.states.values(), Date.now(), weekdayShort) : [];
  });
  const due = $derived(coming.reduce((n, b) => n + b.value, 0));
  const hard = $derived.by((): Difficulty[] => {
    void study.revision;
    const visible = (id: string) => !!card(id) && !study.states.get(id)?.hidden;
    return hardest(reviews, visible, HARDEST_SHOWN);
  });

  let counted = false;
  $effect(() => {
    if (suggestion && !counted) {
      counted = true;
      usage.count('suggestion.shown');
    }
  });

  async function accept(): Promise<void> {
    if (!suggestion) return;
    usage.count('suggestion.accepted');
    await study.setNewPerDay(suggestion.newPerDay);
  }

  async function dismiss(): Promise<void> {
    if (!suggestion) return;
    usage.count('suggestion.dismissed');
    // A plain record for the database: the state below is a proxy, which IndexedDB cannot store.
    const record: DismissedSuggestion = { newPerDay: suggestion.newPerDay, at: Date.now() };
    dismissed = record;
    await app.db?.setMeta(DISMISSED_KEY, record);
  }
</script>

<div class="screen">
  <!-- No shortcut to Settings here: it is a tab already, and sliders read as a filter for the numbers (0189) -->
  <TopBar title={t('progress')} />
  <div class="surface">
    {#if !loaded}
      <!-- Nothing until the phone's history is read, so a first day never flashes empty charts -->
    {:else if !reviews.length}
      <!-- Decision 0090: before the first rating, one sentence instead of empty charts and dashes -->
      <div class="scroll first-day">
        <span class="state-mark" aria-hidden="true"><Icon name="chart" size={34} stroke={2.2} /></span>
        <h2 class="state-title">{t('progressFirstTitle')}</h2>
        <p class="first-body">{t('progressFirstBody')}</p>
      </div>
      <div class="foot">
        <button class="btn-secondary" onclick={() => router.toTab('/')}>{t('goToStudy')}</button>
      </div>
    {:else}
      <div class="scroll" class:fade-end={cut} use:overflows={(more) => (cut = more)}>
        <!-- Decision 0189: today's estimate, said to be one; the period below changes the activity, never this -->
        <p class="kicker">{t('estimatedRecallToday')}</p>
        {#if estimate && estimate.studied > 0}
          <p class="big">
            <span class="numeral num whole-words">{Math.round(estimate.estimate)}</span>
            <span class="of whole-words">
              {t(estimate.studied === 1 ? 'ofOneCard' : 'ofCards', { n: estimate.studied })}
            </span>
          </p>
          <p class="caption estimate-note">{t('estimateNote')}</p>
          {#if change}
            <p class="change">
              {change.delta > 0
                ? t('upCards', { n: change.delta, days: change.days })
                : change.delta < 0
                  ? t('downCards', { n: -change.delta, days: change.days })
                  : t('noChange', { days: change.days })}
            </p>
          {/if}
        {:else}
          <p class="caption empty">{t('progressEmpty')}</p>
        {/if}

        {#if graded}
          <!-- Decision 0082: how difficult new cards are, set by the first answer to each new card (named so in 0189) -->
          <div class="metric level">
            <p class="m-title">{t('newCardDifficulty')}</p>
            <span class="m-value whole-words">
              {study.level.cardsRated ? t(LEVEL_NAMES[shownBand(study.level.rating)]) : '–'}
            </span>
            <p class="caption m-sub">
              {placing(study.level)
                ? t('levelFinding', { n: study.level.cardsRated, total: LEVEL_RULES.placementCards })
                : t('levelAdjusted')}
            </p>
          </div>
        {/if}

        <h2 class="group-title activity">{t('activityInPeriod')}</h2>
        <div class="seg">
          <Segmented
            label={t('activityInPeriod')}
            value={period}
            onchange={(v) => (period = v)}
            options={[
              { value: 'today', label: t('today') },
              { value: '7', label: t('days7') },
              { value: '30', label: t('days30') }
            ]}
          />
        </div>

        <h3 class="group-title group">{activityTitle}</h3>
        {#if range}<p class="caption m-sub lead range">{range}</p>{/if}
        <BarChart
          bars={stats.bars}
          caption={joinMeta([activityTitle, range])}
          hourly={period === 'today'}
          today={period === 'today' ? undefined : stats.bars.length - 1}
        />

        <div class="metric">
          <p class="m-title">{t('recallRetention')}</p>
          <span class="m-value whole-words">{pct === null ? '–' : `${pct}%`}</span>
          <p class="caption m-sub">{recallLine}</p>
          <p class="caption m-sub">{t('yourTarget', { n: Math.round(settings.prefs.retention * 100) })}</p>
        </div>
        <div class="metric plain">
          <p class="m-title">{t('reviews')}</p>
          <span class="m-value whole-words">{stats.reviews}</span>
        </div>
        <div class="metric plain">
          <p class="m-title">{t('newCards')}</p>
          <span class="m-value whole-words">{stats.newCards}</span>
        </div>
        <div class="metric plain" class:last={period === 'today'}>
          <p class="m-title">{t('timeStudied')}</p>
          <span class="m-value whole-words">{formatDuration(stats.studyMs)}</span>
        </div>
        {#if period !== 'today'}
          <div class="metric plain last">
            <p class="m-title">{t('daysStudied')}</p>
            <span class="m-value whole-words">{t('countOf', { n: stats.studyDays, total: stats.days })}</span>
          </div>
        {/if}

        {#if suggestion && app.profile}
          <NewCardsSuggestion
            {suggestion}
            profile={app.profile}
            target={settings.prefs.retention}
            onaccept={accept}
            ondismiss={dismiss}
          />
        {/if}

        {#if loaded}
          <h2 class="group-title">{t('comingUp')}</h2>
          <p class="caption m-sub lead">
            {due === 0 ? t('dueNextWeekNone') : due === 1 ? t('dueNextWeekOne') : t('dueNextWeek', { n: due })}
          </p>
          <BarChart bars={coming} caption={t('comingUp')} ahead />
        {/if}

        {#if hard.length}
          <!-- Decision 0104: why they are here, said once; each row says what its expression means -->
          <h2 class="group-title">{t('hardestForYou')}</h2>
          <p class="caption m-sub lead">{t('hardestLead')}</p>
          <ul class="rows hardest">
            {#each hard as d (d.cardId)}
              {@const c = card(d.cardId)}
              <li>
                <button class="row" use:restoreRow={d.cardId} onclick={(e) => openCard(e.currentTarget, d.cardId)}>
                  <span class="grow two-lines">
                    <span class="term whole-words" lang="en" use:fitText={{ min: 0.75, text: c?.t }}>{c?.t}</span>
                    {#if c?.m}<span class="meaning whole-words" lang="en" use:fitText={{ min: 0.75, text: c.m }}>
                        {c.m}
                      </span>{/if}
                  </span>
                  <span class="chev"><Icon name="chevron" size={22} stroke={2.1} /></span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .first-day {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .first-body {
    margin: 0;
    font-size: var(--fs-callout);
    letter-spacing: var(--track-small);
    line-height: 1.45;
  }
  .kicker {
    margin: 0;
    font-size: var(--fs-row);
    color: var(--ink-2);
  }
  /* "of 480 cards" stays in one piece: beside the figure while it fits, under it when it does not */
  .big {
    margin: 4px 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25em 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .num,
  .of {
    min-width: 0;
  }
  .num {
    font-size: var(--fs-numeral);
  }
  .of {
    font-size: var(--fs-list-title);
    color: var(--ink-2);
  }
  .change {
    margin: 6px 0 0;
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    font-weight: 600;
  }
  .activity {
    margin-block: var(--section-gap) 14px;
  }
  .seg {
    margin: 0 0 30px;
  }
  .level {
    margin-top: 24px;
    border-bottom: 1px solid var(--line);
  }
  .group {
    margin: 0 0 var(--text-gap);
  }
  .metric {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding: 18px 0;
    border-top: 1px solid var(--line);
  }
  :global(:root[data-large-text]) .metric {
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    gap: 6px;
  }
  .metric.last {
    border-bottom: 1px solid var(--line);
  }
  .m-title {
    margin: 0;
    font-weight: 600;
  }
  .metric .m-sub {
    width: 100%;
    margin: 0;
  }
  .m-value {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .plain {
    padding: 16px 0;
  }
  .plain .m-title,
  .plain .m-value {
    font-weight: 400;
  }
  .lead {
    margin-bottom: 20px;
  }
  .hardest {
    margin-bottom: 24px;
  }
  .hardest .row {
    padding: 12px 0;
  }
  .two-lines {
    display: grid;
    gap: 3px;
  }
  /* Whole words, never cut: a word too wide for the line makes its line smaller first (decision 0104) */
  .term {
    font-size: calc(var(--fs-row) * var(--fit, 1));
    font-weight: 600;
  }
  .meaning {
    font-size: calc(var(--fs-subhead) * var(--fit, 1));
    line-height: 1.35;
    color: var(--ink-2);
  }
</style>
