<script lang="ts">
  /**
   * Sign in with Google, a code or a passkey. Explain where the code comes from before requesting one (0076, R72). The
   * passkey comes first on a phone that has used one, and is a quiet line elsewhere (0534).
   */
  import { onMount } from 'svelte';
  import { fitText } from '@fluent/shared/fit-text';
  import { passkeyDismissed, passkeysWork } from '@fluent/shared/passkey';
  import { invitationDigits, type InvitationStatus } from '@fluent/shared/invitations';
  import { api, ApiFailure } from '../lib/api.ts';
  import googleMark from '../assets/google-g.png';
  import Brand from '../components/Brand.svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { passkeyUsedHere, signInWithPasskey } from '../lib/sign-in/passkeys.ts';
  import { googleCancelled } from '../lib/sign-in/sign-in-outcome.ts';
  import { signInError } from '../lib/sign-in/sign-in.ts';

  let entering = $state(false);
  let digits = $state('');
  let reason = $state('');
  let seats = $state(false);
  const options = $derived(app.signInOptions);
  const inviteOnly = $derived(options?.signUp === 'invitations' || options?.google?.signUp === 'invitations');
  function reset(enter = false) {
    app.needsInvitation = false;
    app.signUpRefused = false;
    app.invitation = '';
    app.invitationLink = null;
    entering = enter;
    reason = digits = error = '';
  }
  onMount(() => {
    if (app.invitationLink !== null || app.invitation) {
      digits = app.invitationLink ?? app.invitation;
      app.invitationLink = null;
      entering = true;
      void checkInvitation();
    }
  });
  async function checkInvitation() {
    const invitation = invitationDigits(digits);
    if (!invitation) {
      error = t('invitationHint');
      return;
    }
    busy = true;
    error = '';
    try {
      const result = await api<{ status: InvitationStatus; seats?: boolean }>('/api/v1/auth/invitation', {
        body: { invitation }
      });
      if (result.status === 'valid') {
        app.invitation = invitation;
        seats = !!result.seats;
        entering = false;
      } else {
        reason = t(
          (
            {
              expired: 'invitationExpired',
              cancelled: 'invitationCancelled',
              full: 'invitationFull',
              used: 'invitationUsed',
              paused: 'signUpPausedNote',
              invalid: 'invitationInvalid'
            } as const
          )[result.status]
        );
        app.invitation = '';
      }
    } catch (err) {
      error = signInError(err);
    } finally {
      busy = false;
    }
  }
  let busy = $state(false);
  let error = $state('');
  /** What the last way tried has to say, shown under its own button */
  let tried = $state<'google' | 'passkey'>('google');
  let passkeyNote = $state('');
  const returning = passkeyUsedHere();
  let able = $state(false);
  void passkeysWork().then((work) => (able = work));
  const passkeys = $derived(returning ? options?.passkeys !== false : able && !!options?.passkeys);
  let refusedTitle: HTMLHeadingElement | undefined = $state();
  let googleButton: HTMLButtonElement | undefined = $state();

  /** Opened from the welcome, which Back returns to (decision 0079), or to sign in again over study (decision 0106) */
  const withBack = router.backTarget() === '/welcome' || app.boot === 'ready';
  /** Codes come from the person who invited you, not by email */
  const relayed = $derived(options?.signUp === 'invite');

  $effect(() => {
    if (!withBack || app.boot === 'ready' || !options) void app.loadSignInOptions();
  });

  // Without Google, a code is the only way in: straight to it.
  $effect(() => {
    if (
      options &&
      !options.google &&
      !passkeys &&
      !app.signUpRefused &&
      !inviteOnly &&
      !entering &&
      !app.invitation &&
      app.invitationLink === null &&
      !app.needsInvitation
    )
      router.go('/sign-in/email', { replace: true, direction: 'none' });
  });

  // A refusal replaces the screen, so a screen reader starts at its title.
  $effect(() => {
    if (app.signUpRefused || app.needsInvitation || reason) refusedTitle?.focus();
  });

  // Back from Google without an account chosen: focus where the person left, with the ways in below (decision 0188)
  $effect(() => {
    if (app.googleCancelled) googleButton?.focus();
  });

  function toEmail() {
    app.googleCancelled = false;
    router.go('/sign-in/email');
  }

  /** A sign-in that did not finish: a cancelled one is noted beside the ways in, anything else is an error */
  function failed(err: unknown) {
    tried = 'google';
    if (err instanceof ApiFailure && err.code === 'INVITATION_REQUIRED') {
      app.needsInvitation = true;
      return;
    }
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

  /** Starts a way in: clears what the last one said, and says at once when there is no connection */
  function begin(way: typeof tried): boolean {
    tried = way;
    error = passkeyNote = '';
    app.googleCancelled = false;
    if (!navigator.onLine) error = t('offlineSignIn');
    else busy = true;
    return busy;
  }

  async function passkey() {
    if (!begin('passkey')) return;
    try {
      await app.signedIn(await signInWithPasskey());
    } catch (err) {
      if (passkeyDismissed(err)) passkeyNote = t('passkeyNotUsed');
      else error = signInError(err);
    } finally {
      busy = false;
    }
  }

  async function google() {
    if (!begin('google')) return;
    try {
      await app.startGoogle();
    } catch (err) {
      failed(err);
      busy = false;
    }
  }
</script>

{#snippet outcome(way: typeof tried, note: string)}
  {#if tried === way && error}<p class="error" role="alert">{error}</p>
  {:else if note}<p class="hint" role="status">{note}</p>{/if}
{/snippet}

<div class="screen">
  <TopBar>
    {#snippet left()}{#if withBack}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
          <Icon name="back" size={28} />
        </button>{/if}{/snippet}
    {#snippet center()}<Brand />{/snippet}
  </TopBar>
  <div class="surface">
    {#if app.needsInvitation || reason}
      <div class="scroll screen-intro">
        <h1 class="screen-title whole-words" use:fitText={{ min: 0.4 }} tabindex="-1" bind:this={refusedTitle}>
          {reason || t('invitationRequired')}
        </h1>
        {#if !reason}<p class="screen-lead">{t('wordOfMouth')}</p>{/if}
        <button class="btn-primary" onclick={() => reset(true)}>
          {reason ? t('anotherInvitation') : t('enterInvitation')}
        </button>
        <button class="btn-text" onclick={() => reset()}>{t('signIn')}</button>
      </div>
    {:else if entering}
      <form
        class="scroll screen-intro"
        onsubmit={(e) => {
          e.preventDefault();
          void checkInvitation();
        }}
      >
        <h1 class="screen-title whole-words" use:fitText={{ min: 0.4 }}>{t('invitationCode')}</h1>
        <p class="screen-lead">{t('invitationHint')}</p>
        <label class="field">
          <input
            aria-label={t('invitationCode')}
            autocomplete="off"
            inputmode="numeric"
            bind:value={digits}
            onpaste={(e) => {
              const code = invitationDigits(e.clipboardData?.getData('text/plain') ?? '');
              if (code) {
                e.preventDefault();
                digits = code;
              }
            }}
          />
        </label>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <button class="btn-primary" disabled={busy}>{busy ? t('checking') : t('continue')}</button>
        <button type="button" class="btn-text" disabled={busy} onclick={() => reset()}>{t('signIn')}</button>
      </form>
    {:else if app.signUpRefused}
      <!-- Sign-up is paused and this person has no account (decision 0045) -->
      <div class="scroll screen-intro">
        <h1 class="screen-title whole-words" use:fitText={{ min: 0.4 }} tabindex="-1" bind:this={refusedTitle}>
          {t('signUpPausedTitle')}
        </h1>
        <p class="screen-lead">{t('signUpPausedBody')}</p>
        <p class="existing">{t('signUpPausedExisting')}</p>
        <button class="btn-secondary" type="button" onclick={() => (app.signUpRefused = false)}>
          {t('useAnotherAccount')}
        </button>
      </div>
    {:else}
      <div class="scroll screen-intro ways">
        <h1 class="screen-title whole-words" use:fitText={{ min: 0.4 }}>
          {app.invitation ? t('invitedTitle') : t('signInTitle')}
        </h1>
        <p class="screen-lead">
          {app.invitation ? t('invitedLead') : inviteOnly ? t('byInvitation') : t('signInGoogleLead')}
        </p>
        {#if app.invitation}<p class="note">
            {seats ? t('invitationSeats') : t('invitationPersonal')}
            {t('invitationPrivacy')}
          </p>{/if}
        {#if options?.google?.signUp === 'paused'}<p class="note">{t('signUpPausedNote')}</p>{/if}
        {#if options?.highLoad && options.google}<p class="note">{t('quickGoogle')}</p>{/if}
        {#if passkeys && returning}
          <button class="btn-primary first" type="button" disabled={busy} onclick={passkey}>
            <ButtonLabel text={t('signInWithPasskey')} />
          </button>
          {@render outcome('passkey', passkeyNote)}
        {/if}
        {#if options?.google || !options}
          <button
            class="btn-primary google"
            type="button"
            disabled={busy}
            aria-busy={busy}
            onclick={google}
            bind:this={googleButton}
          >
            <img src={googleMark} alt="" />
            <ButtonLabel text={t('continueWithGoogle')} />
          </button>
          {@render outcome('google', app.googleCancelled ? t('googleCancelledNote') : '')}
        {/if}
        <button class="btn-secondary to-email" type="button" onclick={toEmail}>
          {#if !relayed}<Icon name="mail" size={20} />{/if}
          <ButtonLabel text={relayed ? t('haveInvitationCode') : t('signInWithEmail')} />
        </button>
        {#if passkeys && !returning && !app.invitation}
          <button class="btn-text" type="button" disabled={busy} onclick={passkey}>{t('signInWithPasskey')}</button>
          {@render outcome('passkey', passkeyNote)}
        {/if}
        {#if inviteOnly && !app.invitation}<button class="btn-text" type="button" onclick={() => reset(true)}>
            {t('enterInvitation')}
          </button>{/if}
        {#if app.invitation}<button class="btn-text" type="button" onclick={() => reset()}>{t('cancel')}</button>{/if}
        {#if !app.invitation}<p class="privacy">{t('signInPrivacy')}</p>{/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .screen-title {
    font-size: max(var(--fs-subhead), calc(var(--fs-screen) * var(--fit, 1)));
  }
  .screen-title:focus {
    outline: none;
  }
  .field {
    margin-bottom: 20px;
  }
  input {
    min-width: 0;
    width: 100%;
    min-height: 62px;
    padding: 12px 16px;
    font-size: var(--fs-row);
    font-variant-numeric: tabular-nums;
    background: var(--field);
    border-radius: var(--radius-field);
    color: var(--ink);
    border: 0;
  }
  .ways {
    display: flex;
    flex-direction: column;
  }
  .existing {
    margin: 0 0 16px;
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    line-height: 1.45;
    color: var(--ink-2);
  }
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
  /* Google Sans Medium for the four button labels only (decision 0151). */
  @font-face {
    font-family: 'Google Sans';
    font-weight: 500;
    font-display: swap;
    src: url('../../../../packages/shared/src/fonts/google-sans-sign-in.woff2') format('woff2');
  }
  .btn-primary.google {
    flex: none;
    padding-inline: var(--google-padding);
    border: var(--hairline) solid var(--google-line);
    background: var(--google-fill);
    color: var(--google-text);
    font:
      500 var(--fs-caption) / 1.42857 'Google Sans',
      var(--font);
    letter-spacing: normal;
  }
  .google img {
    flex: none;
    height: var(--google-mark);
  }
  .error,
  .hint {
    margin: 12px 0 0;
    color: var(--danger);
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
  }
  .hint {
    color: var(--ink-2);
    text-align: center;
  }
  .first {
    margin-bottom: 12px;
  }
  .to-email {
    margin-top: 12px;
    background: var(--field);
    color: var(--ink);
    font-size: var(--fs-subhead);
    font-weight: 400;
    letter-spacing: var(--track-small);
  }
</style>
