<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Sheet from '../components/Sheet.svelte';
  import Toggle from '../components/Toggle.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { formatBytes, LANGUAGE_NAMES, t, uiLanguage } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { sw } from '../lib/sw-client.svelte.ts';
  import { SUPPORT, supportAvailable } from '../lib/support.ts';
  import { usage } from '../lib/usage.ts';

  const p = $derived(settings.prefs);
  const appearance = $derived(p.appearance === 'day' ? t('day') : p.appearance === 'night' ? t('night') : t('automatic'));
  const iface = $derived(p.interface === 'auto' ? LANGUAGE_NAMES[uiLanguage()] : LANGUAGE_NAMES[p.interface]);
  $effect(() => void sw.request({ type: 'status' }));

  let supportOpen = $state(false);
  let copied = $state(false);

  function openSupport() {
    supportOpen = true;
    copied = false;
    usage.count('support.opened');
  }

  async function copyPix() {
    try {
      await navigator.clipboard.writeText(SUPPORT.pixKey);
      copied = true;
      usage.count('support.pix');
    } catch {
      copied = false;
    }
  }
</script>

{#snippet link(label: string, value: string, path: string)}
  <li><button class="row" onclick={() => router.go(path)}><span class="grow">{label}</span><span class="value">{value}</span><span class="chev"><Icon name="chevron" size={22} /></span></button></li>
{/snippet}

<div class="screen">
  <TopBar title={t('settings')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}><Icon name="back" size={28} /></button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <h2 class="group-title">{t('preferences')}</h2>
      <ul class="rows">
        {@render link(t('appearance'), appearance, '/settings/appearance')}
        {@render link(t('interface'), iface ?? '', '/settings/interface')}
        {@render link(t('explanations'), LANGUAGE_NAMES[p.explanations] ?? '', '/settings/explanations')}
        {@render link(t('pronunciation'), `${p.accent.toUpperCase()} · ${p.speed}×`, '/settings/pronunciation')}
      </ul>
      <h2 class="group-title">{t('study')}</h2>
      <ul class="rows">
        {@render link(t('newCardsPerDay'), String(p.newPerDay), '/settings/new-cards')}
        <li class="row">
          <span class="grow">{t('confirmBeforeHiding')}</span>
          <Toggle checked={p.confirmHide} label={t('confirmBeforeHiding')} onchange={(v) => settings.set('confirmHide', v)} />
        </li>
        {@render link(t('swipeGuide'), '', '/settings/swipe-guide')}
        {@render link(t('advanced'), '', '/settings/advanced')}
      </ul>
      <h2 class="group-title">{t('yourData')}</h2>
      <ul class="rows">
        {@render link(t('offlineDownloads'), sw.status.verifiedBytes ? formatBytes(sw.status.verifiedBytes) : '', '/settings/downloads')}
        {@render link(t('accountBackup'), '', '/settings/account')}
      </ul>
      {#if supportAvailable()}
        <button class="support-line" onclick={openSupport}>{t('supportLine', { name: SUPPORT.creator })}</button>
      {/if}
    </div>
  </div>
</div>

{#if supportAvailable()}
  <Sheet open={supportOpen} onclose={() => (supportOpen = false)} label={t('supportTitle')}>
    <h2 class="sheet-title">{t('supportTitle')}</h2>
    <p class="sheet-body">{t('supportBody', { name: SUPPORT.creator })}</p>
    {#if SUPPORT.pixKey}
      <div class="pix">
        <span class="grow"><span class="caption">{t('pixKey')}</span><span class="key">{SUPPORT.pixKey}</span></span>
        <button class="btn-secondary copy" onclick={copyPix}>{copied ? t('copied') : t('copy')}</button>
      </div>
    {/if}
    {#if SUPPORT.url}
      <a class="btn-primary sheet-cta" href={SUPPORT.url} target="_blank" rel="noopener noreferrer" onclick={() => usage.count('support.link')}>{t('openSupportPage')}</a>
    {/if}
  </Sheet>
{/if}

<style>
  .row {
    min-height: 54px;
    padding: 8px 0;
    font-size: 19px;
  }
  .group-title {
    margin-top: 20px;
  }
  .group-title:first-child {
    margin-top: 4px;
  }
  /* Deliberately quiet: the last thing in Settings, in caption ink, never during study. */
  .support-line {
    display: block;
    margin: 34px auto 8px;
    padding: 12px 16px;
    min-height: 44px;
    border: 0;
    background: none;
    font-size: 14px;
    color: var(--ink-3);
  }
  .pix {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 16px;
    border-radius: 16px;
    background: var(--field);
  }
  .pix .grow {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .key {
    font-size: 17px;
    font-weight: 600;
    overflow-wrap: anywhere;
    user-select: all;
  }
  .copy {
    width: auto;
    padding: 0 18px;
  }
</style>
