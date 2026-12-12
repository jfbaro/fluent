<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Segmented from '../components/Segmented.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import type { ReviewRecord, Snapshot } from '../lib/db.ts';
  import { t, weekdayShort } from '../lib/i18n.svelte.ts';
  import { estimateChange, periodStats, type Period } from '../lib/progress.ts';
  import { router } from '../lib/router.svelte.ts';
  import { study } from '../lib/study.svelte.ts';

  let period = $state<Period>('7');
  let reviews = $state<ReviewRecord[]>([]);
  let snapshots = $state<Snapshot[]>([]);
  let estimate = $state<{ estimate: number; studied: number } | null>(null);

  $effect(() => {
    const db = app.db;
    if (!db) return;
    void Promise.all([db.all<ReviewRecord>('reviews'), db.all<Snapshot>('snapshots'), study.estimate()]).then(([r, s, e]) => {
      reviews = r;
      snapshots = s;
      estimate = e;
    });
  });

  const stats = $derived(periodStats(reviews, period, Date.now(), weekdayShort));
  const change = $derived(estimate ? estimateChange(snapshots, estimate.estimate, Date.now(), 30) : null);
  const max = $derived(Math.max(4, ...stats.bars.map((b) => b.value)));
  const pct = $derived(stats.recallTotal ? Math.round((stats.recallSuccess / stats.recallTotal) * 100) : null);
</script>

<div class="screen">
  <TopBar title={t('progress')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}><Icon name="back" size={28} /></button>{/snippet}
    {#snippet right()}<button class="icon-btn" aria-label={t('settings')} onclick={() => router.go('/settings')}><Icon name="sliders" size={26} /></button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <p class="kicker">{t('estimatedRecall')}</p>
      {#if estimate && estimate.studied > 0}
        <p class="big"><span class="num">{Math.round(estimate.estimate)}</span> <span class="of">{t('ofCards', { n: estimate.studied })}</span></p>
        {#if change}
          <p class="change">
            {change.delta > 0 ? t('upCards', { n: change.delta, days: change.days }) : change.delta < 0 ? t('downCards', { n: -change.delta, days: change.days }) : t('noChange', { days: change.days })}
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

      <h2 class="group">{period === 'today' ? t('hourlyReviews') : t('dailyReviews')}</h2>
      <div class="chart" class:dense={stats.bars.length > 7} aria-hidden="true">
        {#each stats.bars as b (b.date)}
          <div class="col">
            <div class="track"><span class="fill" style="transform:scaleY({b.value / max})"></span></div>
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
          <p class="m-sub">
            {#if stats.recallTotal}{t('scheduledRecalls', { a: stats.recallSuccess, b: stats.recallTotal })}{#if stats.recallTotal < 20} · {t('smallSample')}{/if}{:else}{t('noScheduledRecalls')}{/if}
          </p>
        </div>
        <span class="m-value">{pct === null ? '–' : `${pct}%`}</span>
      </div>
      <div class="metric"><p class="m-title">{t('reviews')}</p><span class="m-value">{stats.reviews}</span></div>
      <div class="metric last"><p class="m-title">{t('newCards')}</p><span class="m-value">{stats.newCards}</span></div>
    </div>
  </div>
</div>

<style>
  .kicker {
    margin: 0;
    font-size: 19px;
    color: var(--ink-2);
  }
  .big {
    margin: 4px 0 2px;
    display: flex;
    align-items: baseline;
    gap: 12px;
  }
  .num {
    font-size: 82px;
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .of {
    font-size: 24px;
    color: var(--ink-2);
  }
  .change {
    margin: 4px 0 0;
    font-size: 19px;
    color: var(--ink-2);
  }
  .empty {
    margin: 10px 0 0;
    font-size: 19px;
    line-height: 1.4;
    color: var(--ink-2);
  }
  .seg {
    margin: 28px 0 30px;
  }
  .group {
    margin: 0 0 18px;
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .chart {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 14px;
    height: 170px;
    margin-bottom: 26px;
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
    max-width: 34px;
    height: 100%;
    border-radius: 6px;
    background: var(--accent);
    transform-origin: bottom;
    transition: transform var(--dur-slow) var(--ease-out);
  }
  .dense .fill {
    border-radius: 3px;
  }
  .axis-tick {
    font-size: 15px;
    color: var(--ink-2);
    text-align: center;
    white-space: nowrap;
    height: 18px;
  }
  .metric {
    display: flex;
    align-items: center;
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
    font-size: 22px;
    font-weight: 700;
    letter-spacing: -0.015em;
  }
  .m-sub {
    margin: 4px 0 0;
    font-size: 16px;
    color: var(--ink-2);
  }
  .m-value {
    font-size: 24px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
</style>
