<script lang="ts">
  import { card, catalogCards } from '../lib/content.ts';
  import BarChart from '../components/BarChart.svelte';
  import Icon from '../components/Icon.svelte';
  import NewCardsSuggestion from '../components/NewCardsSuggestion.svelte';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import type { ReviewRecord, Snapshot } from '../lib/db.ts';
  import { hardest, type Difficulty } from '../lib/difficulty.ts';
  import { LEVEL_RULES, placing, shownBand, type Band } from '../lib/level.ts';
  import { catalogGraded } from '../lib/new-card-choice.ts';
  import type { StringKey } from '../lib/strings.ts';
  import { formatDuration, t, weekdayShort } from '../lib/i18n.svelte.ts';
  import { offeredSuggestion, type DismissedSuggestion } from '../lib/profile.ts';
  import { dueForecast, estimateChange, periodStats, type Period } from '../lib/progress.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study.svelte.ts';
  import { joinMeta } from '@fluent/shared/typeset';
  import { usage } from '../lib/usage.ts';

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

  let period = $state<Period>('7');
  let reviews = $state<ReviewRecord[]>([]);
  let snapshots = $state<Snapshot[]>([]);
  let estimate = $state<{ estimate: number; studied: number } | null>(null);
  let dismissed = $state<DismissedSuggestion | null>(null);
  let loaded = $state(false);

  $effect(() => {
    const db = app.db;
    if (!db) return;
    void Promise.all([
      db.all<ReviewRecord>('reviews'),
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

  const missedLine = (d: Difficulty) =>
    d.days === 1 ? t('missedOnlyDay') : t('missedDays', { n: d.misses, days: d.days });
</script>

<div class="screen">
  <TopBar title={t('progress')}>
    {#snippet right()}<button class="icon-btn" aria-label={t('settings')} onclick={() => router.go('/settings')}>
        <Icon name="sliders" size={26} />
      </button>{/snippet}
  </TopBar>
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
      <div class="scroll">
        <p class="kicker">{t('estimatedRecall')}</p>
        {#if estimate && estimate.studied > 0}
          <p class="big">
            <span class="numeral num">{Math.round(estimate.estimate)}</span>
            <span class="of">{t('ofCards', { n: estimate.studied })}</span>
          </p>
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
          <p class="empty">{t('progressEmpty')}</p>
        {/if}

        {#if graded}
          <!-- Decision 0082: the learner's level, which the first answer to each new card moves -->
          <div class="metric level">
            <div>
              <p class="m-title">{t('yourLevel')}</p>
              <p class="m-sub">
                {placing(study.level)
                  ? t('levelFinding', { n: study.level.cardsRated, total: LEVEL_RULES.placementCards })
                  : t('levelFollowed')}
              </p>
            </div>
            <span class="m-value">{study.level.cardsRated ? t(LEVEL_NAMES[shownBand(study.level.rating)]) : '–'}</span>
          </div>
        {/if}

        <div class="seg">
          <Segmented
            label={t('progress')}
            value={period}
            onchange={(v) => (period = v)}
            options={[
              { value: 'today', label: t('today') },
              { value: '7', label: t('days7') },
              { value: '30', label: t('days30') }
            ]}
          />
        </div>

        <h2 class="group-title group">{period === 'today' ? t('hourlyReviews') : t('dailyReviews')}</h2>
        <BarChart bars={stats.bars} caption={period === 'today' ? t('hourlyReviews') : t('dailyReviews')} />

        <div class="metric">
          <div>
            <p class="m-title">{t('recallRetention')}</p>
            <p class="m-sub">{recallLine}</p>
            <p class="m-sub">{t('yourTarget', { n: Math.round(settings.prefs.retention * 100) })}</p>
          </div>
          <span class="m-value">{pct === null ? '–' : `${pct}%`}</span>
        </div>
        <div class="metric plain">
          <p class="m-title">{t('reviews')}</p>
          <span class="m-value">{stats.reviews}</span>
        </div>
        <div class="metric plain">
          <p class="m-title">{t('newCards')}</p>
          <span class="m-value">{stats.newCards}</span>
        </div>
        <div class="metric plain" class:last={period === 'today'}>
          <p class="m-title">{t('timeStudied')}</p>
          <span class="m-value">{formatDuration(stats.studyMs)}</span>
        </div>
        {#if period !== 'today'}
          <div class="metric plain last">
            <p class="m-title">{t('daysStudied')}</p>
            <span class="m-value">{t('countOf', { n: stats.studyDays, total: stats.days })}</span>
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
          <h2 class="group-title section">{t('comingUp')}</h2>
          <p class="m-sub lead">
            {due === 0 ? t('dueNextWeekNone') : due === 1 ? t('dueNextWeekOne') : t('dueNextWeek', { n: due })}
          </p>
          <BarChart bars={coming} caption={t('comingUp')} ahead />
        {/if}

        {#if hard.length}
          <h2 class="group-title section">{t('hardestForYou')}</h2>
          <ul class="rows hardest">
            {#each hard as d (d.cardId)}
              <li>
                <button class="row" onclick={() => router.go(`/library/${d.cardId}`)}>
                  <span class="grow two-lines">
                    <span class="term" lang="en">{card(d.cardId)?.t}</span>
                    <span class="missed">{missedLine(d)}</span>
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
    line-height: 1.45;
  }
  .kicker {
    margin: 0;
    font-size: var(--fs-row);
    color: var(--ink-2);
  }
  /* "of 480 cards" stays in one piece: beside the figure while it fits, under it when it does not */
  .big {
    margin: 4px 0 2px;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 12px;
  }
  .num {
    font-size: var(--fs-numeral);
  }
  .of {
    font-size: var(--fs-list-title);
    color: var(--ink-2);
    white-space: nowrap;
  }
  .change {
    margin: 4px 0 0;
    font-size: var(--fs-row);
    color: var(--ink-2);
  }
  .empty {
    margin: 10px 0 0;
    font-size: var(--fs-row);
    line-height: 1.4;
    color: var(--ink-2);
  }
  .seg {
    margin: 28px 0 30px;
  }
  .level {
    margin-top: 24px;
    border-bottom: 1px solid var(--line);
  }
  .level .m-value {
    text-align: right;
  }
  .group {
    margin: 0 0 18px;
  }
  .metric {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 18px 0;
    border-top: 1px solid var(--line);
  }
  .metric.last {
    border-bottom: 1px solid var(--line);
  }
  .m-title {
    margin: 0;
    font-size: var(--fs-list-title);
    font-weight: 700;
    --tracking: var(--track-list);
  }
  .m-sub {
    margin: 4px 0 0;
    font-size: var(--fs-subhead);
    color: var(--ink-2);
  }
  .m-value {
    font-size: var(--fs-list-title);
    font-weight: 700;
    --tracking: var(--track-list);
    font-variant-numeric: tabular-nums;
  }
  .plain {
    padding: 16px 0;
  }
  .plain .m-title,
  .plain .m-value {
    font-size: var(--fs-row);
    font-weight: 500;
    --tracking: var(--track-text);
  }
  .section {
    margin: 40px 0 18px;
  }
  .lead {
    margin: -10px 0 20px;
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
  .term {
    font-weight: 650;
  }
  .missed {
    font-size: var(--fs-subhead);
    color: var(--ink-2);
  }
</style>
