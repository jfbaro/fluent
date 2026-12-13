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
  const options = $derived(app.signInOptions);

  $effect(() => {
    void app.loadSignInOptions();
  });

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
    <form class="scroll form" onsubmit={submit} novalidate>
      <h1 class="title">{t('signInTitle')}</h1>
      <p class="lead">{t('signInLead')}</p>
      {#if options?.signUp === 'paused'}<p class="note">
          {t('signUpPausedNote')}
        </p>{:else if options?.signUp === 'invite'}<p class="note">{t('invitationOnlyNote')}</p>{/if}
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
    </form>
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
</style>
