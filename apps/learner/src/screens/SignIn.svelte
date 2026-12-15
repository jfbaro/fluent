<script lang="ts">
  /**
   * Sign in (decision 0076). Google comes first: it is the one way in that needs nobody else. A code comes second, and
   * says where it comes from: by email where the Worker sends codes, from the person who invited you where an
   * administrator relays them (sign-up mode 'invite'), so nobody waits for an email that never comes (R72).
   */
  import Brand from '../components/Brand.svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { googleCancelled, signInError } from '../lib/sign-in.ts';

  let busy = $state(false);
  let error = $state('');
  let refusedTitle: HTMLHeadingElement | undefined = $state();
  let googleButton: HTMLButtonElement | undefined = $state();
  const options = $derived(app.signInOptions);
  /** Opened from the welcome, which Back returns to (decision 0079), or to sign in again over study (decision 0106) */
  const withBack = router.backTarget() === '/welcome' || app.boot === 'ready';
  /** Codes come from the person who invited you, not by email */
  const relayed = $derived(options?.signUp === 'invite');

  $effect(() => {
    void app.loadSignInOptions();
  });

  // Without Google, a code is the only way in: straight to it.
  $effect(() => {
    if (options && !options.google && !app.signUpRefused)
      router.go('/sign-in/email', { replace: true, direction: 'none' });
  });

  // A refusal replaces the screen, so a screen reader starts at its title.
  $effect(() => {
    if (app.signUpRefused) refusedTitle?.focus();
  });

  // Back from Google without an account chosen: focus where the person left, with the ways in below (decision 0136)
  $effect(() => {
    if (app.googleCancelled) googleButton?.focus();
  });

  function toEmail() {
    app.googleCancelled = false;
    router.go('/sign-in/email');
  }

  /** A sign-in that did not finish: a cancelled one is noted beside the ways in, anything else is an error */
  function failed(err: unknown) {
    if (!googleCancelled(err)) error = signInError(err);
  }

  // On an installed iPhone app Google opens in a sheet over this screen. When the sheet closes, collect the
  // sign-in that finished there (decision 0022).
  $effect(() => {
    const collect = () => {
      if (document.visibilityState !== 'visible' || !app.googlePending() || busy) return;
      void app
        .finishGoogle()
        .catch(failed)
        .then(() => undefined);
    };
    document.addEventListener('visibilitychange', collect);
    addEventListener('focus', collect);
    return () => {
      document.removeEventListener('visibilitychange', collect);
      removeEventListener('focus', collect);
    };
  });

  async function google() {
    error = '';
    app.googleCancelled = false;
    if (!navigator.onLine) {
      error = t('offlineSignIn');
      return;
    }
    busy = true;
    try {
      await app.startGoogle();
    } catch (err) {
      failed(err);
      busy = false;
    }
  }
</script>

<div class="screen">
  <TopBar>
    {#snippet left()}{#if withBack}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
          <Icon name="back" size={28} />
        </button>{/if}{/snippet}
    {#snippet center()}<Brand />{/snippet}
  </TopBar>
  <div class="surface">
    {#if app.signUpRefused}
      <!-- Sign-up is paused and this person has no account (decision 0045) -->
      <div class="scroll screen-intro">
        <h1 class="screen-title" tabindex="-1" bind:this={refusedTitle}>{t('signUpPausedTitle')}</h1>
        <p class="screen-lead">{t('signUpPausedBody')}</p>
        <p class="existing">{t('signUpPausedExisting')}</p>
        <button class="btn-secondary" type="button" onclick={() => (app.signUpRefused = false)}>
          {t('useAnotherAccount')}
        </button>
      </div>
    {:else}
      <div class="scroll screen-intro ways">
        <h1 class="screen-title">{t('signInTitle')}</h1>
        <p class="screen-lead">{t('signInGoogleLead')}</p>
        {#if options?.google?.signUp === 'paused'}<p class="note">{t('signUpPausedNote')}</p>{/if}
        <button
          class="btn-primary google"
          type="button"
          disabled={busy}
          aria-busy={busy}
          onclick={google}
          bind:this={googleButton}
        >
          <span class="g-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
          </span>
          <ButtonLabel text={t('continueWithGoogle')} />
        </button>
        {#if error}<p class="error" role="alert">{error}</p>
        {:else if app.googleCancelled}<p class="hint" role="status">{t('googleCancelledNote')}</p>{/if}
        <p class="or" aria-hidden="true"><span>{t('orDivider')}</span></p>
        <button class="btn-text to-email" type="button" onclick={toEmail}>
          {relayed ? t('haveInvitationCode') : t('signInWithEmail')}
        </button>
        <p class="privacy">{t('signInPrivacy')}</p>
      </div>
    {/if}
  </div>
</div>

<style>
  .screen-title:focus {
    outline: none;
  }
  .ways {
    display: flex;
    flex-direction: column;
  }
  .existing {
    margin: 0 0 16px;
    font-size: var(--fs-subhead);
    line-height: 1.4;
    color: var(--ink-2);
  }
  .note {
    margin: -24px 0 32px;
    padding: 14px 16px;
    border-radius: var(--radius-field);
    background: var(--field);
    font-size: var(--fs-subhead);
    line-height: 1.4;
    color: var(--ink-2);
  }
  .google {
    flex: none;
  }
  /* Google's mark keeps its own colours, on the surface colour: white by day, dark at night, as Google's own buttons */
  .g-mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--surface);
  }
  .error,
  .hint {
    margin: 12px 0 0;
    color: var(--danger);
    font-size: var(--fs-subhead);
  }
  .hint {
    color: var(--ink-2);
    text-align: center;
  }
  .or {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 20px 0 4px;
    color: var(--ink-2);
    font-size: var(--fs-subhead);
  }
  .or::before,
  .or::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--line);
  }
  .to-email {
    align-self: center;
  }
  /* What Fluent does with the address, at the foot of the screen */
  .privacy {
    margin: auto 0 0;
    padding-top: 32px;
    font-size: var(--fs-footnote);
    line-height: 1.4;
    color: var(--ink-2);
    text-align: center;
    text-wrap: balance;
  }
</style>
