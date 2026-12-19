<script lang="ts">
  /**
   * The code way in (decision 0076): the address a code goes to. Where an administrator relays codes (sign-up mode
   * 'invite'), only invited addresses get one, and it comes from the person who invited you, so the screen says so
   * and points everyone else back to Google (R72). Where the Worker emails codes, it says it will email one. Only a
   * wrong address marks the field; a connection or service failure is said beside the button (decision 0188).
   */
  import { requestCode } from '../lib/sign-in/request-code.ts';
  import Brand from '../components/Brand.svelte';
  import HumanCheck from '../components/HumanCheck.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { aboveKeyboard } from '../lib/sign-in/sign-in-keyboard.ts';
  import { router } from '../lib/router.svelte.ts';
  import { addressRefused, signInError } from '../lib/sign-in/sign-in.ts';
  import { EMAIL_RE } from '@fluent/shared/api';

  let email = $state(app.pendingEmail);
  let busy = $state(false);
  /** The address is not one: said under the field, which is marked wrong */
  let fieldError = $state('');
  /** The request did not go through (connection, human check, service): said above the button */
  let failure = $state('');
  let check: HumanCheck | undefined = $state();
  const options = $derived(app.signInOptions);
  const relayed = $derived(options?.signUp === 'invite');

  $effect(() => {
    if (!options) void app.loadSignInOptions();
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    fieldError = '';
    failure = '';
    const value = email.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) {
      fieldError = t('errInvalidEmail');
      return;
    }
    if (!navigator.onLine) {
      failure = t('offlineSignIn');
      return;
    }
    busy = true;
    try {
      const opts = options ?? (await app.loadSignInOptions());
      const token = opts?.humanCheck ? await check?.token() : undefined;
      if (token === null) {
        failure = t('errHumanCheck');
        return;
      }
      await requestCode(value, token ?? null);
      router.go('/sign-in/code');
    } catch (err) {
      if (addressRefused(err)) fieldError = signInError(err);
      else failure = signInError(err);
    } finally {
      busy = false;
    }
  }
</script>

<div class="screen">
  <TopBar>
    {#snippet left()}{#if options?.google}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
          <Icon name="back" size={28} />
        </button>{/if}{/snippet}
    {#snippet center()}<Brand />{/snippet}
  </TopBar>
  <div class="surface">
    <form class="scroll screen-intro" onsubmit={submit} novalidate>
      <h1 class="screen-title">{relayed ? t('invitationTitle') : t('emailSignInTitle')}</h1>
      <p class="screen-lead">{relayed ? t('invitationLead') : t('signInLead')}</p>
      <!-- A new address gets no code while sign-up is paused (decision 0045) -->
      {#if options?.signUp === 'paused'}<p class="note">{t('signUpPausedNote')}</p>{/if}
      <label class="label" for="email">{t('emailLabel')}</label>
      <label for="email" class="field" class:invalid={!!fieldError}>
        <Icon name="mail" size={24} />
        <input
          use:aboveKeyboard
          id="email"
          type="email"
          inputmode="email"
          autocomplete="email"
          autocapitalize="off"
          spellcheck="false"
          placeholder={t('emailPlaceholder')}
          bind:value={email}
          aria-invalid={!!fieldError}
          aria-describedby={fieldError ? 'email-error' : undefined}
        />
      </label>
      {#if fieldError}<p class="error" id="email-error" role="alert">{fieldError}</p>{/if}
      <HumanCheck bind:this={check} siteKey={options?.humanCheck?.siteKey ?? null} />
      {#if failure}<p class="error failure" role="alert">{failure}</p>{/if}
      <button class="btn-primary submit" type="submit" disabled={busy} aria-busy={busy}>
        {relayed ? t('continue') : busy ? t('sendingCode') : t('sendCode')}
      </button>
      <!-- Without an invitation, Google is the way in only while its sign-ups are open (R79) -->
      {#if relayed && options?.google}<p class="aside">
          {options.google.signUp === 'open' ? t('noInvitationNote') : t('noInvitationPausedNote')}
        </p>{/if}
    </form>
  </div>
</div>

<style>
  .note {
    margin: -24px 0 32px;
    padding: 14px 16px;
    border-radius: var(--radius-field);
    background: var(--field);
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    line-height: 1.45;
    color: var(--ink-2);
  }
  .label {
    display: block;
    font-size: var(--fs-row);
    font-weight: 600;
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
    letter-spacing: var(--track-small);
  }
  .submit {
    flex: none;
    margin-top: 40px;
  }
  /* A failed request is said right above the button that tries again */
  .failure + .submit {
    margin-top: 12px;
  }
  /* Where to go without an invitation, at the foot of the screen */
  .aside {
    margin: auto 0 0;
    padding-top: 32px;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    line-height: 1.45;
    color: var(--ink-2);
    text-align: center;
    text-wrap: balance;
  }
</style>
