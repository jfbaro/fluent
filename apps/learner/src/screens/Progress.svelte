<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import type { ReviewRecord, Snapshot } from '../lib/db.ts';
  import { t, weekdayShort } from '../lib/i18n.svelte.ts';
  import { estimateChange, periodStats, type Period } from '../lib/progress.ts';
  import { router } from '../lib/router.svelte.ts';
  import { study } from '../lib/study.svelte.ts';
  import { joinMeta } from '@fluent/shared/typeset';

  let period = $state<Period>('7');
  let reviews = $state<ReviewRecord[]>([]);
  let snapshots = $state<Snapshot[]>([]);
  let estimate = $state<{ estimate: number; studied: number } | null>(null);

  $effect(() => {
    const db = app.db;
    if (!db) return;
    void Promise.all([db.all<ReviewRecord>('reviews'), db.all<Snapshot>('snapshots'), study.estimate()]).then(
      ([r, s, e]) => {
        reviews = r;
        snapshots = s;
        estimate = e;
      }
    );
  });

  const stats = $derived(periodStats(reviews, period, Date.now(), weekdayShort));
  const change = $derived(estimate ? estimateChange(snapshots, estimate.estimate, Date.now(), 30) : null);
  const max = $derived(Math.max(4, ...stats.bars.map((b) => b.value)));
  const pct = $derived(stats.recallTotal ? Math.round((stats.recallSuccess / stats.recallTotal) * 100) : null);
  const recallLine = $derived(
    stats.recallTotal
      ? joinMeta([
          t('scheduledRecalls', { a: stats.recallSuccess, b: stats.recallTotal }),
          stats.recallTotal < 20 && t('smallSample')
        ])
      : t('noScheduledRecalls')
  );
</script>

<div class="screen">
  <TopBar title={t('progress')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
    {#snippet right()}<button class="icon-btn" aria-label={t('settings')} onclick={() => router.go('/settings')}>
        <Icon name="sliders" size={26} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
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
      <div class="chart" class:dense={stats.bars.length > 7} aria-hidden="true">
        {#each stats.bars as b (b.date)}
          <div class="col">
            <div class="track">
              <span class="fill" class:zero={b.value === 0} style="height:{(b.value / max) * 100}%"></span>
            </div>
            <span class="axis-tick">{b.label}</span>
          </div>
        {/each}
      </div>
      <table class="visually-hidden">
        <caption>{period === 'today' ? t('hourlyReviews') : t('dailyReviews')}</caption>
        <tbody>
          {#each stats.bars as b (b.date)}<tr><th>{new Date(b.date).toLocaleString()}</th><td>{b.value}</td></tr>{/each}
        </tbody>
      </table>

      <div class="metric">
        <div>
          <p class="m-title">{t('recallRetention')}</p>
          <p class="m-sub">{recallLine}</p>
        </div>
        <span class="m-value">{pct === null ? '–' : `${pct}%`}</span>
      </div>
      <div class="metric plain">
        <p class="m-title">{t('reviews')}</p>
        <span class="m-value">{stats.reviews}</span>
      </div>
      <div class="metric plain last">
        <p class="m-title">{t('newCards')}</p>
        <span class="m-value">{stats.newCards}</span>
      </div>
    </div>
  </div>
</div>

<style>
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
  .group {
    margin: 0 0 18px;
  }
  .chart {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: clamp(6px, 3.4vw, 14px);
    height: 140px;
    margin-bottom: 28px;
  }
  .chart.dense {
    gap: 4px;
  }
  .col {
    display: grid;
    grid-template-rows: 1fr auto;
    gap: 10px;
    min-width: 0;
  }
  .track {
    position: relative;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .fill {
    width: 100%;
    max-width: 30px;
    min-height: 6px;
    border-radius: 8px;
    background: var(--chart-bar);
    /* Heights are set once, with no layout per frame; the bars grow in as one transform from the baseline */
    transform-origin: 50% 100%;
    animation: grow var(--dur-slow) var(--ease-out) both;
  }
  @keyframes grow {
    from {
      transform: scaleY(0);
    }
  }
  .fill.zero {
    min-height: 3px;
    opacity: 0.25;
  }
  .dense .fill {
    border-radius: 3px;
  }
  .axis-tick {
    /* Seven day names must fit side by side on a 320pt phone */
    font-size: min(var(--fs-subhead), 4.2vw);
    color: var(--ink-2);
    text-align: center;
    white-space: nowrap;
    height: 18px;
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
    letter-spacing: var(--track-list);
  }
  .m-sub {
    margin: 4px 0 0;
    font-size: var(--fs-subhead);
    color: var(--ink-2);
  }
  .m-value {
    font-size: var(--fs-list-title);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .plain {
    padding: 16px 0;
  }
  .plain .m-title,
  .plain .m-value {
    font-size: var(--fs-row);
    font-weight: 500;
    letter-spacing: var(--track-text);
  }
</style>
