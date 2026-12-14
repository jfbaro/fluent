<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { releaseName } from '../lib/content.ts';
  import { formatNumber, t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { study } from '../lib/study.svelte.ts';
  import { sw } from '../lib/sw-client.svelte.ts';
  import { updateCheckAnswer } from '../lib/update-check.ts';
  import { META_SEPARATOR } from '@fluent/shared/typeset';
  import { usage } from '../lib/usage.ts';

  let persisted = $state<boolean | null>(null);
  let checking = $state(false);

  $effect(() => {
    if (!navigator.storage?.persisted) persisted = false;
    else
      void navigator.storage
        .persisted()
        .then((v) => (persisted = v))
        .catch(() => (persisted = false));
  });

  /**
   * Says what the check found: an update, nothing new, offline, or no answer. Never "up to date" while a new release
   * waits: it says why it has not arrived, with Sign in when a sign-in is what it waits for (decision 0106).
   */
  async function check() {
    if (!navigator.onLine) {
      toast(t('updateOffline'));
      return;
    }
    checking = true;
    const status = await sw.request({ type: 'check-update' }, 60_000).catch(() => null);
    checking = false;
    const answer = updateCheckAnswer(status);
    if (answer === 'updateNeedsSignIn') toast(t(answer), { label: t('signIn'), run: () => app.signInAgain() });
    else toast(t(answer));
  }

  async function setShareUsage(on: boolean) {
    await settings.set('shareUsage', on);
    await usage.setEnabled(on);
  }

  async function setRetention(v: number) {
    await settings.set('retention', v);
    await study.replan();
  }
</script>

<div class="screen">
  <TopBar title={t('advanced')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <h2 class="group-title">{t('desiredRetention')}</h2>
      <Segmented
        label={t('desiredRetention')}
        value={settings.prefs.retention}
        onchange={setRetention}
        options={[
          { value: 0.85, label: '85%' },
          { value: 0.9, label: '90%' },
          { value: 0.95, label: '95%' }
        ]}
      />
      <h2 class="group-title">{t('maximumInterval')}</h2>
      <Segmented
        label={t('maximumInterval')}
        value={settings.prefs.maxInterval}
        onchange={(v) => settings.set('maxInterval', v)}
        options={[
          { value: 180, label: t('nDays', { n: formatNumber(180) }) },
          { value: 365, label: t('nDays', { n: formatNumber(365) }) },
          { value: 36500, label: t('nDays', { n: formatNumber(36500) }) }
        ]}
      />
      <ul class="rows list">
        <ToggleRow
          label={t('mobileData')}
          note={t('mobileDataBody')}
          checked={settings.prefs.bulkOnMobileData}
          onchange={(v) => settings.set('bulkOnMobileData', v)}
        />
        <ToggleRow
          label={t('shareUsage')}
          note={t('shareUsageBody')}
          checked={settings.prefs.shareUsage}
          onchange={setShareUsage}
        />
        <li>
          <button class="row" onclick={check} disabled={checking}>
            <span class="grow">{checking ? t('checking') : t('checkForUpdates')}</span>
          </button>
        </li>
        <li class="row">
          <span class="grow caption">
            {persisted === null ? t('storageUnknown') : persisted ? t('storageProtected') : t('storageNotProtected')}
          </span>
        </li>
        <li class="row">
          <span class="grow">{t('version')}</span><span class="value">
            {releaseName(META_SEPARATOR) ?? '–'}
          </span>
        </li>
      </ul>
    </div>
  </div>
</div>

<style>
  .list {
    margin-top: 26px;
  }
  /* Every row of the list, the switch rows of ToggleRow included */
  .list :global(.row) {
    min-height: 60px;
  }
</style>
