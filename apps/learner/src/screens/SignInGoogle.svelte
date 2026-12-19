<script lang="ts">
  /**
   * Where Google sends the person back after "Continue with Google" (decision 0022). This page collects the
   * session of the attempt this app started. On an installed iPhone app Google can open in a separate sheet,
   * where this page has no attempt to collect: it says to go back to Fluent, which collects it there. Closing Google's
   * page without choosing an account is no failure: Sign in shows its ways again; a real failure offers Try again and
   * the email code (decision 0188).
   */
  import { ApiFailure } from '../lib/api.ts';
  import Brand from '../components/Brand.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { signInError } from '../lib/sign-in/sign-in.ts';

  const POLL_MS = 1500;
  const MAX_POLLS = 20;

  let phase = $state<'finishing' | 'elsewhere' | 'failed'>('finishing');
  let error = $state('');
  let waiting = $state(false);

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
        // Sign-up is paused and this Google account has none, or the person closed Google's page: Sign in says so
        // (decisions 0045 and 0188).
        if (app.needsInvitation || app.signUpRefused || app.googleCancelled)
          return router.go('/sign-in', { replace: true, direction: 'back' });
        phase = 'failed';
        waiting = err instanceof ApiFailure && (err.code === 'GOOGLE_LIMITED' || err.code === 'SIGN_UP_PACED');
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
    <div class="scroll screen-intro">
      {#if phase === 'finishing'}
        <p class="screen-lead" role="status">{t('googleFinishing')}</p>
      {:else if phase === 'elsewhere'}
        <h1 class="screen-title">{t('googleReturnTitle')}</h1>
        <p class="screen-lead">{t('googleReturnBody')}</p>
      {:else}
        <h1 class="screen-title">{t('signInTitle')}</h1>
        <p class={waiting ? 'screen-lead' : 'error'} role={waiting ? 'status' : 'alert'}>{error}</p>
        <div class="actions">
          <button
            class="btn-primary"
            type="button"
            onclick={() => router.go('/sign-in', { replace: true, direction: 'back' })}
          >
            {t('tryAgain')}
          </button>
          <button
            class="btn-text"
            type="button"
            onclick={() => router.go('/sign-in/email', { replace: true, direction: 'forward' })}
          >
            {t('signInWithEmail')}
          </button>
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .actions {
    display: grid;
    justify-items: center;
    gap: 12px;
  }
  .error {
    margin: 0 0 40px;
    color: var(--danger);
    font-size: var(--fs-reading);
    line-height: 1.45;
  }
</style>
