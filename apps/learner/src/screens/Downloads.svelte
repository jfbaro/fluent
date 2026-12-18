<script lang="ts">
  import { fitText } from '@fluent/shared/fit-text';
  import { listenPublished } from '../lib/listen-entry.ts';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Icon from '../components/Icon.svelte';
  import ProgressBar from '../components/ProgressBar.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { formatBytes, formatMoment, t } from '../lib/i18n.svelte.ts';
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
    if (running || s.bulkRetryAt || s.bulk === 'waiting-wifi' || s.bulk === 'offline') {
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
    <!-- The completed screen has no controls inside the scroll area (0256). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="scroll" role="region" aria-label={t('offlineDownloads')} tabindex={complete ? 0 : undefined}>
      <div class="smart">
        <span class="dl"><Icon name="download" size={30} /></span>
        <div class="smart-head">
          <h2 class="smart-title">{t('smartDownload')}</h2>
          <span class="on">{t('on')}</span>
        </div>
      </div>
      <p class="body">{t('smartBody')}</p>
      <hr class="divider sep" />
      <h2 class="group-title section">{t('fullLibrary')}</h2>
      <p class="body">{t('fullBody')}</p>
      <p class="numeral pct" aria-live="polite" use:fitText={{ min: 0.45, text: String(pct) }}>{pct}%</p>
      <ProgressBar percent={pct} label={t('fullLibrary')} />
      <div class="sizes">
        <span>{t('sizeOf', { a: formatBytes(s.verifiedBytes), b: formatBytes(s.totalBytes) })}</span>
        <span>{t('sizeLeft', { n: formatBytes(Math.max(0, s.totalBytes - s.verifiedBytes)) })}</span>
      </div>
      {#if complete}
        <p class="state"><Icon name="check" size={22} stroke={2.4} /><span>{t('libraryDownloaded')}</span></p>
        {#if listenPublished()}<p class="caption">{t('separateListen')}</p>{/if}
      {:else}
        <button class="btn-primary" onclick={toggle}>
          <Icon name={running ? 'pause' : 'download'} size={24} />
          <ButtonLabel
            text={running || s.bulkRetryAt || s.bulk === 'waiting-wifi' || s.bulk === 'offline'
              ? t('pauseDownload')
              : s.verifiedBytes > 0 && settings.prefs.downloadAll === false && s.bulk === 'paused'
                ? t('resumeDownload')
                : t('downloadLibrary')}
          />
        </button>
        {#if s.bulkRetryAt}<p class="caption hint">{t('libraryResumes', { time: formatMoment(s.bulkRetryAt) })}</p>
        {:else if s.bulk === 'waiting-wifi'}<p class="caption hint">{t('waitingWifi')}</p>
        {:else if s.bulk === 'offline'}<p class="caption hint">{t('offlinePaused')}</p>
        {:else}<p class="caption hint">{t('keepOpen')}</p>{/if}
        <ul class="rows mobile">
          <ToggleRow
            label={t('mobileData')}
            note={t('mobileDataBody')}
            checked={settings.prefs.bulkOnMobileData}
            onchange={(v) => settings.set('bulkOnMobileData', v)}
          />
        </ul>
      {/if}
    </div>
  </div>
</div>

<style>
  .mobile {
    margin-top: 22px;
  }
  .mobile :global(.row) {
    min-height: 60px;
  }
  .smart {
    display: flex;
    align-items: flex-start;
    gap: 16px;
  }
  /* The icon sits in the middle of the title's first line, however many lines a translation takes */
  .dl {
    flex: none;
    display: grid;
    place-items: center;
    height: calc(var(--fs-list-title) * 1.2);
    color: var(--accent);
  }
  /* "On" stays beside the title while both fit, and moves under it when they do not (Téléchargement intelligent) */
  .smart-head {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    column-gap: 12px;
  }
  .smart-title {
    margin: 0;
    font-size: var(--fs-list-title);
    font-weight: 700;
    letter-spacing: var(--track-list);
    line-height: 1.2;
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
  .section {
    margin: 0;
  }
  .pct {
    margin: 30px 0 14px;
    font-size: calc(var(--fs-numeral-sm) * var(--fit, 1));
    white-space: nowrap;
  }
  .sizes {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    column-gap: 16px;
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
