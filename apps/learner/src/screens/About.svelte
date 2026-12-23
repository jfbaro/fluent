<script lang="ts">
  /** Settings › About Fluent: which version this is, whether a newer one waits, and whether the phone may clear the app (0341) */
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { storageProtected } from '../lib/platform/platform.ts';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import { connected } from '../lib/api.ts';
  import { app } from '../lib/app.svelte.ts';
  import { releaseName } from '../lib/study/content.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { sw } from '../lib/release/sw-client.svelte.ts';
  import { updateCheckAnswer } from '../lib/release/update-check.ts';
  import { META_SEPARATOR } from '@fluent/shared/typeset';

  let protection = $state<'checking' | 'storageProtected' | 'storageNotProtected'>('checking');
  void storageProtected()
    .catch(() => false)
    .then((kept) => (protection = kept ? 'storageProtected' : 'storageNotProtected'));

  // Follow a download to completion. Leave this check and its feedback on this screen (0106, 0341).
  let checkState = $state<'checking' | 'checked' | 'updateOffline' | 'updateCheckFailed'>();
  const answer = $derived(checkState === 'checked' ? updateCheckAnswer(sw.status) : checkState);
  $effect(() => {
    if (checkState === 'updateOffline' && app.online) checkState = undefined;
  });

  /** On the next frame, once its words have the size that fits: before that it is taller and would end elsewhere (R605) */
  function reveal(node: HTMLElement) {
    requestAnimationFrame(() => node.scrollIntoView({ block: 'nearest' }));
  }

  async function check() {
    checkState = 'checking';
    if (!(await connected())) checkState = 'updateOffline';
    else
      checkState = (await sw.request({ type: 'check-update' }, 60_000).catch(() => null))
        ? 'checked'
        : 'updateCheckFailed';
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
      <div class="row">
        <span class="grow">{t('version')}</span>
        <span class="value">{releaseName(META_SEPARATOR) ?? '–'}</span>
      </div>
      <button class="btn-secondary" onclick={check} disabled={checkState === 'checking'}>
        <ButtonLabel text={t(checkState === 'checking' ? 'checking' : 'checkForUpdates')} />
      </button>
      <div role="status" class="caption">
        {#if answer && answer !== 'checking'}
          <span class="whole-words" use:reveal>{t(answer)}</span>
          {#if answer === 'updateNeedsSignIn'}
            <button class="btn-text" onclick={() => app.signInAgain()}>{t('signIn')}</button>
          {/if}
        {/if}
      </div>
      <p class="caption">{t(protection)}</p>
    </div>
  </div>
</div>

<style>
  .row {
    margin-bottom: 12px;
  }
  .whole-words {
    display: block;
    margin-top: 16px;
    color: var(--ink);
  }
  p {
    margin-top: 24px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
  }
</style>
