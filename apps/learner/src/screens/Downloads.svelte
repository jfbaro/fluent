<script lang="ts">
  /** Show which audio is available offline and how much space it takes. */
  import { fitText } from '@fluent/shared/fit-text';
  import { listenPublished } from '../lib/listen/listen-entry.ts';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Icon from '../components/Icon.svelte';
  import ProgressBar from '../components/ProgressBar.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { formatBytes, formatMoment, t } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { sw } from '../lib/release/sw-client.svelte.ts';

  const s = $derived(sw.status);
  const pct = $derived(s.totalBytes ? Math.min(100, Math.floor((s.verifiedBytes / s.totalBytes) * 100)) : 0);
  const complete = $derived(pct === 100);
  const refresh = () => void sw.request({ type: 'status' });

  $effect(() => {
    refresh();
    const id = setInterval(refresh, 1500);
    return () => clearInterval(id);
  });

  const active = $derived(!!s.bulkRetryAt || s.bulk === 'running' || s.bulk === 'waiting-wifi' || s.bulk === 'offline');

  async function toggle() {
    const start = !active;
    await settings.set('downloadAll', start);
    await sw.request({
      type: 'bulk',
      action: start ? 'start' : 'pause',
      allowCellular: settings.prefs.bulkOnMobileData
    });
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
        <h2 class="group-title smart-title">{t('smartDownload')}</h2>
        <span class="on">{t('on')}</span>
      </div>
      <p class="body caption">{t('smartBody')}</p>
      <hr class="divider sep" />
      <h2 class="group-title section">{t('fullLibrary')}</h2>
      <p class="body caption">{t('fullBody')}</p>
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
          <Icon name={active ? 'pause' : 'download'} size={24} />
          <ButtonLabel
            text={active ? t('pauseDownload') : s.bulk === 'paused' ? t('resumeDownload') : t('downloadLibrary')}
          />
        </button>
        <p class="caption" role="status">
          {s.bulkRetryAt
            ? t('libraryResumes', { time: formatMoment(s.bulkRetryAt) })
            : t(
                s.bulk === 'waiting-wifi'
                  ? 'waitingWifi'
                  : s.bulk === 'offline'
                    ? 'offlinePaused'
                    : s.bulk === 'space'
                      ? 'audioStorage'
                      : 'keepOpen'
              )}
        </p>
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
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 12px;
  }
  .smart .smart-title {
    margin: 0;
  }
  .on {
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    font-weight: 600;
    color: var(--ink-2);
  }
  .sep {
    margin: var(--section-gap) 0;
  }
  .section {
    margin-top: 0;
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
    letter-spacing: var(--track-small);
    color: var(--ink-2);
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
