<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { formatBytes, t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { sw } from '../lib/sw-client.svelte.ts';

  const s = $derived(sw.status);
  const pct = $derived(s.totalBytes ? Math.min(100, Math.floor((s.verifiedBytes / s.totalBytes) * 100)) : 0);
  const complete = $derived(s.totalBytes > 0 && s.verifiedBytes >= s.totalBytes);
  const running = $derived(s.bulk === 'running');

  $effect(() => {
    void sw.request({ type: 'status' });
    const id = setInterval(() => void sw.request({ type: 'status' }), 1500);
    return () => clearInterval(id);
  });

  async function toggle() {
    if (running || s.bulk === 'waiting-wifi' || s.bulk === 'offline') {
      await settings.set('downloadAll', false);
      await sw.request({ type: 'bulk', action: 'pause', allowCellular: settings.prefs.bulkOnMobileData });
    } else {
      await settings.set('downloadAll', true);
      await sw.request({ type: 'bulk', action: 'start', allowCellular: settings.prefs.bulkOnMobileData });
    }
  }
</script>

<div class="screen">
  <TopBar title={t('offlineDownloads')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <div class="smart">
        <span class="dl"><Icon name="download" size={30} /></span>
        <h2 class="smart-title">{t('smartDownload')}</h2>
        <span class="on">{t('on')}</span>
      </div>
      <p class="body">{t('smartBody')}</p>
      <hr class="divider sep" />
      <h2 class="title">{t('fullLibrary')}</h2>
      <p class="body">{t('fullBody')}</p>
      <p class="pct" aria-live="polite">{pct}%</p>
      <div
        class="bar"
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={pct}
        aria-label={t('fullLibrary')}
      >
        <span style="transform:scaleX({pct / 100})"></span>
      </div>
      <div class="sizes">
        <span>{t('sizeOf', { a: formatBytes(s.verifiedBytes), b: formatBytes(s.totalBytes) })}</span>
        <span>{t('sizeLeft', { n: formatBytes(Math.max(0, s.totalBytes - s.verifiedBytes)) })}</span>
      </div>
      {#if complete}
        <p class="state"><Icon name="check" size={22} stroke={2.4} />{t('libraryDownloaded')}</p>
      {:else}
        <button class="btn-primary" onclick={toggle}>
          <Icon name={running ? 'pause' : 'download'} size={24} />
          {running || s.bulk === 'waiting-wifi' || s.bulk === 'offline'
            ? t('pauseDownload')
            : s.verifiedBytes > 0 && settings.prefs.downloadAll === false && s.bulk === 'paused'
              ? t('resumeDownload')
              : t('downloadLibrary')}
        </button>
        {#if s.bulk === 'waiting-wifi'}<p class="caption hint">{t('waitingWifi')}</p>
        {:else if s.bulk === 'offline'}<p class="caption hint">{t('offlinePaused')}</p>
        {:else}<p class="caption hint">{t('keepOpen')}</p>{/if}
      {/if}
    </div>
  </div>
</div>

<style>
  .smart {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .dl {
    color: var(--accent);
  }
  .smart-title {
    flex: 1;
    margin: 0;
    font-size: var(--fs-list-title);
    font-weight: 700;
    letter-spacing: -0.015em;
  }
  .on {
    font-size: var(--fs-row);
    color: var(--ink-2);
  }
  .body {
    margin: 12px 0 0;
    font-size: var(--fs-row);
    line-height: 1.42;
    color: var(--ink-2);
  }
  .sep {
    margin: 30px 0 34px;
  }
  .title {
    margin: 0;
    font-size: var(--fs-heading);
    font-weight: 800;
    letter-spacing: -0.025em;
  }
  .pct {
    margin: 30px 0 14px;
    font-size: var(--fs-numeral-sm);
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .bar {
    height: 20px;
    border-radius: 10px;
    background: var(--field);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    border-radius: 10px;
    background: var(--accent);
    transform-origin: left;
    transition: transform var(--dur-slow) var(--ease-out);
  }
  .sizes {
    display: flex;
    justify-content: space-between;
    margin: 14px 0 34px;
    font-size: var(--fs-callout);
    color: var(--ink-2);
  }
  .hint {
    text-align: center;
    margin: 18px 0 0;
    font-size: var(--fs-subhead);
  }
  .state {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: var(--fs-row);
    color: var(--accent-text);
    font-weight: 600;
  }
</style>
