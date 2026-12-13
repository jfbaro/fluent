<script lang="ts">
  /**
   * Where Google sends the person back after "Continue with Google" (decision 0022). This page collects the
   * session of the attempt this app started. On an installed iPhone app Google can open in a separate sheet,
   * where this page has no attempt to collect: it says to go back to Fluent, which collects it there.
   */
  import Brand from '../components/Brand.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { signInError } from '../lib/sign-in.ts';

  const POLL_MS = 1500;
  const MAX_POLLS = 20;

  let phase = $state<'finishing' | 'elsewhere' | 'failed'>('finishing');
  let error = $state('');

  $effect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = async (n: number) => {
      try {
        const result = await app.finishGoogle();
        if (stopped) return;
        if (result === 'elsewhere') phase = 'elsewhere';
        else if (result === 'pending') {
          if (n < MAX_POLLS) timer = setTimeout(() => void attempt(n + 1), POLL_MS);
          else {
            phase = 'failed';
            error = t('errGoogleFailed');
          }
        }
      } catch (err) {
        if (stopped) return;
        // Sign-up is paused and this Google account has none: Sign in says so (decision 0045).
        if (app.signUpRefused) return router.go('/sign-in', { replace: true, direction: 'back' });
        phase = 'failed';
        error = signInError(err);
      }
    };
    void attempt(0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  });
</script>

<div class="screen">
  <TopBar>
    {#snippet center()}<Brand />{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll body">
      {#if phase === 'finishing'}
        <p class="lead" role="status">{t('googleFinishing')}</p>
      {:else if phase === 'elsewhere'}
        <h1 class="title">{t('googleReturnTitle')}</h1>
        <p class="lead">{t('googleReturnBody')}</p>
      {:else}
        <h1 class="title">{t('signInTitle')}</h1>
        <p class="error" role="alert">{error}</p>
        <button
          class="btn-primary"
          type="button"
          onclick={() => router.go('/sign-in', { replace: true, direction: 'back' })}
        >
          {t('tryAgain')}
        </button>
      {/if}
    </div>
  </div>
</div>

<style>
  .body {
    padding-top: clamp(48px, 12vh, 120px);
  }
  .title {
    margin: 0 0 16px;
    font-size: var(--fs-screen);
    font-weight: 800;
    letter-spacing: -0.035em;
    line-height: 1.04;
  }
  .lead {
    margin: 0 0 40px;
    font-size: var(--fs-reading);
    color: var(--ink-2);
    line-height: 1.4;
  }
  .error {
    margin: 0 0 40px;
    color: var(--danger);
    font-size: var(--fs-reading);
    line-height: 1.4;
  }
</style>
