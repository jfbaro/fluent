<script lang="ts">
  /** Settings › About Fluent: which version this is, whether a newer one waits, and whether the phone may clear the app */
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { releaseName } from '../lib/study/content.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { sw } from '../lib/release/sw-client.svelte.ts';
  import { updateCheckAnswer } from '../lib/release/update-check.ts';
  import { META_SEPARATOR } from '@fluent/shared/typeset';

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
</script>

<div class="screen">
  <TopBar title={t('aboutFluent')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll">
      <ul class="rows list">
        <li class="row">
          <span class="grow">{t('version')}</span><span class="value">
            {releaseName(META_SEPARATOR) ?? '–'}
          </span>
        </li>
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
      </ul>
    </div>
  </div>
</div>

<style>
  .list {
    margin-top: 4px;
  }
  .list :global(.row) {
    min-height: 60px;
  }
</style>
