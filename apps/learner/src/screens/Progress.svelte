<script module lang="ts">
  /** Read local history once for this visit. Calculate day-based figures when the screen opens. */
  import type { Snapshot, UserDb } from '../lib/storage/db.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import type { DismissedSuggestion } from '../lib/progress/profile.ts';
  import { tabRead } from '../lib/tab-read.ts';

  const DISMISSED_KEY = 'suggestionDismissed';

  export const progressRead = tabRead((db: UserDb) =>
    Promise.all([
      db.allReviews(),
      db.all<Snapshot>('snapshots'),
      study.estimate(),
      db.meta<DismissedSuggestion>(DISMISSED_KEY)
    ])
  );
</script>

<script lang="ts">
  /** The learner’s own recall estimate and activity, read from this phone. */
  import { untrack } from 'svelte';
  import { card, catalogCards } from '../lib/study/content.ts';
  import BarChart from '../components/BarChart.svelte';
  import Icon from '../components/Icon.svelte';
  import NewCardsSuggestion from '../components/NewCardsSuggestion.svelte';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { LEVEL_RULES, placing, shownBand, type Band } from '../lib/study/level.ts';
  import { catalogGraded } from '../lib/study/new-card-choice.ts';
  import type { StringKey } from '../lib/i18n/strings.ts';
  import { formatDayRange, formatDuration, t, weekdayShort } from '../lib/i18n/i18n.svelte.ts';
  import { startOfDay } from '../lib/local-day.ts';
  import { offeredSuggestion } from '../lib/progress/profile.ts';
  import { syncStatus } from '../lib/progress/sync-status.svelte.ts';
  import { dueForecast, estimateChange, periodStats, reportHistory, type Period } from '../lib/progress/progress.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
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

  const visit = untrack(() => router.route);
  let failed = $state(false);
  let retries = $state(0);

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
  // Replace the report in full. Individual ratings never need reactive wrappers.
  let report = $state.raw<ReturnType<typeof reportHistory>>();
  let change = $state.raw<ReturnType<typeof estimateChange>>(null);
  let estimate = $state.raw<{ estimate: number; studied: number } | null>(null);
  let dismissed = $state<DismissedSuggestion | null>(null);
  let today = $state(startOfDay(Date.now()));
  let revision = $state(untrack(() => study.revision));

  function resume() {
    if (document.visibilityState === 'visible') today = startOfDay(Date.now());
  }

  // Open from local history immediately. After that, read once for a whole sync, not once per batch.
  $effect(() => {
    if (!syncStatus.running) revision = study.revision;
  });

  $effect(() => {
    const db = app.db;
    if (!db) return;
    void retries;
    failed = false;
    const day = today;
    let current = true;
    void progressRead
      .take(visit, db, revision)
      .then(([r, s, e, d]) => {
        if (!current || app.db !== db) return;
        report = reportHistory(r, day, (id) => !!card(id) && !study.states.get(id)?.hidden);
        change = estimateChange(s, e.estimate, day);
        estimate = e;
        dismissed = d ?? null;
      })
      .catch(() => {
        if (current && app.db === db) failed = true;
      });
    return () => {
      current = false;
    };
  });

  const stats = $derived(periodStats(report?.recent ?? [], period, Date.now(), weekdayShort));
  const activityTitle = $derived(period === 'today' ? t('hourlyReviews') : t('dailyReviews'));
  /** Which days the chart covers, so a dip can be matched to a week away (decision 0191) */
  const range = $derived(
    period === 'today' ? null : formatDayRange(stats.bars[0]!.date, stats.bars[stats.bars.length - 1]!.date)
  );
  // A one-card change and a one-day interval are independent. The first comparison is often both.
  const trend = $derived.by(() => {
    if (!change) return null;
    const { delta, days } = change;
    const amount =
      delta === 0
        ? t('noChange')
        : delta === 1
          ? t('upCard')
          : delta === -1
            ? t('downCard')
            : t(delta > 0 ? 'upCards' : 'downCards', { n: Math.abs(delta) });
    return t(days === 1 ? 'fromYesterday' : 'overDays', { change: amount, days });
  });
  const pct = $derived(stats.recallTotal ? Math.round((stats.recallSuccess / stats.recallTotal) * 100) : null);
  const recallLine = $derived(
    stats.recallTotal
      ? joinMeta([
          t(stats.recallTotal === 1 ? 'scheduledRecall' : 'scheduledRecalls', {
            a: stats.recallSuccess,
            b: stats.recallTotal
          }),
          stats.recallTotal < 20 && t('smallSample')
        ])
      : t('noScheduledRecalls')
  );

  // Decision 0065: what the learner's own history says about their study, all from the phone.
  const suggestion = $derived(
    report ? offeredSuggestion(app.profile?.suggestion, settings.prefs.newPerDay, dismissed, Date.now()) : null
  );
  const coming = $derived(report ? dueForecast(study.states.values(), today, weekdayShort) : []);
  const due = $derived(coming.reduce((n, b) => n + b.value, 0));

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

<svelte:document onvisibilitychange={resume} />

<div class="screen">
  <!-- No shortcut to Settings here: it is a tab already, and sliders read as a filter for the numbers (0189) -->
  <TopBar title={t('progress')} />
  <div class="surface">
    {#if !report}
      <!-- No charts, counts or first-day claim until the phone's history answers (0090). -->
      <div class="scroll first-day">
        <span class="state-mark" aria-hidden="true"><Icon name="chart" size={34} stroke={2.2} /></span>
        {#if failed}
          <p class="caption" role="alert">{t('screenFailed')}</p>
        {:else}
          <p class="caption" role="status">{t('loadingScreen')}</p>
        {/if}
      </div>
      {#if failed}
        <div class="foot">
          <button class="btn-primary" onclick={() => retries++}>{t('tryAgain')}</button>
        </div>
      {/if}
    {:else if !report.hasReviews}
      <!-- Decision 0090: before the first rating, one sentence instead of empty charts and dashes -->
      <div class="scroll first-day">
        <span class="state-mark" aria-hidden="true"><Icon name="chart" size={34} stroke={2.2} /></span>
        <h2 class="state-title">{t('progressFirstTitle')}</h2>
        <p class="caption">{t('progressFirstBody')}</p>
      </div>
      <div class="foot">
        <button class="btn-primary" onclick={() => router.toTab('/')}>{t('goToStudy')}</button>
      </div>
    {:else}
      <div class="scroll" use:overflows>
        <!-- Decision 0189: today's estimate, said to be one; the period below changes the activity, never this -->
        <h2 class="group-title kicker">{t('estimatedRecallToday')}</h2>
        {#if estimate && estimate.studied > 0}
          <p class="big">
            <span class="numeral num whole-words">{Math.round(estimate.estimate)}</span>
            <span class="of whole-words">
              {t(estimate.studied === 1 ? 'ofOneCard' : 'ofCards', { n: estimate.studied })}
            </span>
          </p>
          {#if trend}<p class="change">{trend}</p>{/if}
          <p class="caption estimate-note">{t('estimateNote')}</p>
        {:else}
          <p class="caption empty">{t('progressEmpty')}</p>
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

        <div class="chart-head">
          <h3 class="field-label group">{activityTitle}</h3>
          {#if range}<p class="caption range">{range}</p>{/if}
        </div>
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
        <div class="metric">
          <p class="m-title">{t('reviews')}</p>
          <span class="m-value whole-words">{stats.reviews}</span>
        </div>
        <div class="metric">
          <p class="m-title">{t('newCards')}</p>
          <span class="m-value whole-words">{stats.newCards}</span>
        </div>
        <div class="metric">
          <p class="m-title">{t('timeStudied')}</p>
          <span class="m-value whole-words">{formatDuration(stats.studyMs)}</span>
        </div>
        {#if period !== 'today'}
          <div class="metric">
            <p class="m-title">{t('daysStudied')}</p>
            <span class="m-value whole-words">{t('countOf', { n: stats.studyDays, total: stats.days })}</span>
          </div>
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

        {#if suggestion && app.profile}
          <NewCardsSuggestion
            {suggestion}
            profile={app.profile}
            target={settings.prefs.retention}
            onaccept={accept}
            ondismiss={dismiss}
          />
        {/if}

        <h2 class="group-title">{t('comingUp')}</h2>
        <p class="caption m-sub lead">
          {due === 0 ? t('dueNextWeekNone') : due === 1 ? t('dueNextWeekOne') : t('dueNextWeek', { n: due })}
        </p>
        <BarChart bars={coming} caption={t('comingUp')} ahead />

        {#if report.hard.length}
          <!-- Decision 0104: why they are here, said once; each row says what its expression means -->
          <h2 class="group-title">{t('hardestForYou')}</h2>
          <p class="caption m-sub lead">{t('hardestLead')}</p>
          <ul class="rows hardest">
            {#each report.hard as d (d.cardId)}
              {@const c = card(d.cardId)}
              <li>
                <button class="row" use:restoreRow={d.cardId} onclick={(e) => openCard(e.currentTarget, d.cardId)}>
                  <span class="definition">
                    <span class="term" lang="en">{c?.t}</span>
                    {#if c?.m}<span class="meaning" lang="en">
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
  .kicker:first-child {
    margin: 0;
  }
  /* "of 480 cards" stays in one piece: beside the figure while it fits, under it when it does not */
  .big {
    margin: 8px 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    /* Once "of 480 cards" wraps, it clears the figure's letter box, which reaches past its tight line height */
    gap: calc(0.15 * var(--fs-numeral)) 12px;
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
    margin: 0 0 8px;
    font-size: var(--fs-subhead);
    color: var(--accent-text);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .activity {
    border-top: var(--hairline) solid var(--line);
    padding-top: 20px;
    margin-block: 20px 12px;
  }
  .chart-head,
  .metric {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding: 16px 0;
  }
  .first-day p,
  .chart-head :is(.group, .range) {
    margin: 0;
  }
  .metric {
    font-size: var(--fs-subhead);
    border-top: var(--hairline) solid var(--line);
  }
  :global(:root[data-large-text]) .metric {
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    gap: 6px;
  }
  .level {
    border-bottom: 1px solid var(--line);
  }
  .m-title {
    margin: 0;
  }
  .metric .m-sub {
    width: 100%;
    margin: 0;
  }
  .m-value {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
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
</style>
