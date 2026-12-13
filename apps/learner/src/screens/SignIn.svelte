<script lang="ts">
  import Brand from '../components/Brand.svelte';
  import HumanCheck from '../components/HumanCheck.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { signInError } from '../lib/sign-in.ts';
  import { EMAIL_RE } from '@fluent/shared/api';

  let email = $state(app.pendingEmail);
  let busy = $state(false);
  let error = $state('');
  let check: HumanCheck | undefined = $state();
  let refusedTitle: HTMLHeadingElement | undefined = $state();
  const options = $derived(app.signInOptions);
  /** With Google on, the note follows Google's sign-up mode: email codes relayed by an admin are always invite only */
  const signUp = $derived(options?.google?.signUp ?? options?.signUp);

  $effect(() => {
    void app.loadSignInOptions();
  });

  // A refusal replaces the form, so a screen reader starts at its title.
  $effect(() => {
    if (app.signUpRefused) refusedTitle?.focus();
  });

  // On an installed iPhone app Google opens in a sheet over this screen. When the sheet closes, collect the
  // sign-in that finished there (decision 0022).
  $effect(() => {
    const collect = () => {
      if (document.visibilityState !== 'visible' || !app.googlePending() || busy) return;
      void app
        .finishGoogle()
        .catch((err: unknown) => (error = signInError(err)))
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
    if (!navigator.onLine) {
      error = t('offlineSignIn');
      return;
    }
    busy = true;
    try {
      await app.startGoogle();
    } catch (err) {
      error = signInError(err);
      busy = false;
    }
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    const value = email.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) {
      error = t('errInvalidEmail');
      return;
    }
    if (!navigator.onLine) {
      error = t('offlineSignIn');
      return;
    }
    busy = true;
    try {
      const opts = options ?? (await app.loadSignInOptions());
      const token = opts?.humanCheck ? await check?.token() : undefined;
      if (token === null) {
        error = t('errHumanCheck');
        return;
      }
      await app.requestCode(value, token ?? null);
      router.go('/sign-in/code');
    } catch (err) {
      error = signInError(err);
    } finally {
      busy = false;
    }
  }
</script>

<div class="screen">
  <TopBar>
    {#snippet center()}<Brand />{/snippet}
  </TopBar>
  <div class="surface">
    {#if app.signUpRefused}
      <!-- Sign-up is paused and this person has no account (decision 0045) -->
      <div class="scroll form">
        <h1 class="title" tabindex="-1" bind:this={refusedTitle}>{t('signUpPausedTitle')}</h1>
        <p class="lead">{t('signUpPausedBody')}</p>
        <p class="note">{t('signUpPausedRainCheck')}</p>
        <p class="existing">{t('signUpPausedExisting')}</p>
        <button class="btn-secondary" type="button" onclick={() => (app.signUpRefused = false)}>
          {t('useAnotherAccount')}
        </button>
      </div>
    {:else}
      <form class="scroll form" onsubmit={submit} novalidate>
        <h1 class="title">{t('signInTitle')}</h1>
        <p class="lead">{t('signInLead')}</p>
        {#if signUp === 'paused'}<p class="note">
            {t('signUpPausedNote')}
          </p>{:else if signUp === 'invite'}<p class="note">{t('invitationOnlyNote')}</p>{/if}
        <label class="label" for="email">{t('emailLabel')}</label>
        <div class="field" class:invalid={!!error}>
          <Icon name="mail" size={24} />
          <input
            id="email"
            type="email"
            inputmode="email"
            autocomplete="email"
            autocapitalize="off"
            spellcheck="false"
            placeholder={t('emailPlaceholder')}
            bind:value={email}
            aria-invalid={!!error}
            aria-describedby={error ? 'email-error' : undefined}
          />
        </div>
        {#if error}<p class="error" id="email-error" role="alert">{error}</p>{/if}
        <HumanCheck bind:this={check} siteKey={options?.humanCheck?.siteKey ?? null} />
        <button class="btn-primary submit" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? t('sendingCode') : t('sendCode')}
        </button>
        {#if options?.google}
          <p class="or" aria-hidden="true"><span>{t('orDivider')}</span></p>
          <button class="btn-secondary google" type="button" disabled={busy} onclick={google}>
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
            {t('continueWithGoogle')}
          </button>
        {/if}
      </form>
    {/if}
  </div>
</div>

<style>
  .form {
    padding-top: clamp(48px, 12vh, 120px);
  }
  .title {
    margin: 0 0 16px;
    font-size: var(--fs-screen);
    font-weight: 800;
    letter-spacing: -0.035em;
    line-height: 1.04;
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
  .title:focus {
    outline: none;
  }
  .existing {
    margin: 0 0 16px;
    font-size: var(--fs-subhead);
    line-height: 1.4;
    color: var(--ink-2);
  }
  .lead {
    margin: 0 0 40px;
    font-size: var(--fs-reading);
    color: var(--ink-2);
    line-height: 1.4;
  }
  .label {
    display: block;
    font-size: var(--fs-row);
    font-weight: 650;
    margin-bottom: 12px;
  }
  .field {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 62px;
    padding: 0 18px;
    border-radius: var(--radius-field);
    background: var(--field);
    color: var(--ink);
    border: 1.5px solid transparent;
  }
  .field.invalid {
    border-color: var(--danger);
  }
  .field input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    font-size: var(--fs-row);
  }
  .field input::placeholder {
    color: var(--ink-2);
  }
  .field:focus-within {
    border-color: var(--accent);
  }
  .error {
    margin: 10px 0 0;
    color: var(--danger);
    font-size: var(--fs-subhead);
  }
  .submit {
    margin-top: 40px;
  }
  .or {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 20px 0;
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
  .google {
    min-height: 60px;
  }
</style>
