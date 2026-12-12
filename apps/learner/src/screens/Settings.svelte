<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Toggle from '../components/Toggle.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { formatBytes, LANGUAGE_NAMES, t, uiLanguage } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { sw } from '../lib/sw-client.svelte.ts';

  const p = $derived(settings.prefs);
  const appearance = $derived(p.appearance === 'day' ? t('day') : p.appearance === 'night' ? t('night') : t('automatic'));
  const iface = $derived(p.interface === 'auto' ? LANGUAGE_NAMES[uiLanguage()] : LANGUAGE_NAMES[p.interface]);
  $effect(() => void sw.request({ type: 'status' }));
</script>

{#snippet link(label: string, value: string, path: string)}
  <li><button class="row" onclick={() => router.go(path)}><span class="grow">{label}</span><span class="value">{value}</span><span class="chev"><Icon name="chevron" size={22} /></span></button></li>
{/snippet}

<div class="screen">
  <TopBar title={t('settings')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back('/')}><Icon name="back" size={28} /></button>{/snippet}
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
        <li>
          <button class="row" onclick={() => { void settings.set('swipeGuideSeen', false); router.go('/', { direction: 'back' }); }}>
            <span class="grow">{t('swipeGuide')}</span><span class="chev"><Icon name="chevron" size={22} /></span>
          </button>
        </li>
        {@render link(t('advanced'), '', '/settings/advanced')}
      </ul>
      <h2 class="group-title">{t('yourData')}</h2>
      <ul class="rows">
        {@render link(t('offlineDownloads'), sw.status.verifiedBytes ? formatBytes(sw.status.verifiedBytes) : '', '/settings/downloads')}
        {@render link(t('accountBackup'), '', '/settings/account')}
      </ul>
    </div>
  </div>
</div>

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
</style>
