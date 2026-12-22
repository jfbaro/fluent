<script lang="ts">
  /** Check the six digits sent to the learner without losing them when the connection drops. */
  import { requestCode } from '../lib/sign-in/request-code.ts';
  import Brand from '../components/Brand.svelte';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import HumanCheck from '../components/HumanCheck.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { ApiFailure } from '../lib/api.ts';
  import { app } from '../lib/app.svelte.ts';
  import { t, formatMoment } from '../lib/i18n/i18n.svelte.ts';
  import { aboveKeyboard } from '../lib/above-keyboard.ts';
  import { mailAppFor } from '../lib/platform/mail-app.ts';
  import { router } from '../lib/router.svelte.ts';
  import { RESEND_AFTER_S, resendLabel, signInError } from '../lib/sign-in/sign-in.ts';
  import { CODE_LENGTH, codeFrom } from '../lib/sign-in/sign-in-code.ts';

  let code = $state('');
  /** An administrator relays codes (decision 0076): the person who invited you gives it, no email comes */
  const relayed = $derived(app.signInOptions?.signUp === 'invite');
  /** On Android, the learner's own mail app: opened by a tap, never a website (decision 0492) */
  const mailApp = $derived(relayed ? null : mailAppFor(app.pendingEmail));
  let busy = $state(false);
  let error = $state('');
  let paced = $state(false);
  let retry = $state(false);
  let input: HTMLInputElement | undefined = $state();
  let check: HumanCheck | undefined = $state();
  let now = $state(Date.now());
  let resending = $state(false);
  const refusedUntil = $derived(app.codeRefused?.email === app.pendingEmail ? app.codeRefused.until : 0);
  const wait = $derived(
    Math.max(
      0,
      Math.ceil(
        (Math.max(app.codeSentAt + (app.signInOptions?.highLoad ? 120 : RESEND_AFTER_S) * 1000, refusedUntil) - now) /
          1000
      )
    )
  );

  /** The countdown ran here, so its end is worth saying once */
  let counted = $state(false);
  const resendReady = $derived(counted && wait === 0);

  $effect(() => {
    if (wait === 0) return;
    counted = true;
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (!app.pendingEmail) router.go('/sign-in', { replace: true, direction: 'back' });
    // The screen is entering from the right. Only the form may scroll to reveal the code (0304).
    input?.focus({ preventScroll: true });
  });

  /** The field holds only the code, and a whole code signs in at once */
  function take(value: string) {
    code = value;
    paced = false;
    retry = false;
    error = '';
    if (code.length === CODE_LENGTH) void submit();
  }

  function onInput(e: Event) {
    // A keyboard's suggestion or a code from Mail or Messages arrives in one piece, after any digits already typed:
    // that piece is the code (R111)
    const inserted = (e as InputEvent).data;
    const piece = inserted && inserted.length > 1 ? codeFrom(inserted) : '';
    take(piece.length === CODE_LENGTH ? piece : codeFrom(code));
  }

  /** A paste replaces what was typed with the code in the copied text: "482916", "482 916", or a line of the email (R111) */
  function onPaste(e: ClipboardEvent) {
    const pasted = codeFrom(e.clipboardData?.getData('text/plain') ?? '');
    e.preventDefault();
    if (pasted) take(pasted);
  }

  async function submit(e?: SubmitEvent) {
    e?.preventDefault();
    if (code.length !== CODE_LENGTH || busy || resending) return;
    error = '';
    busy = true;
    try {
      await app.verify(app.pendingEmail, code);
    } catch (err) {
      // Sign-up was paused after this code was sent: Sign in says so (decision 0045).
      if (app.needsInvitation || app.signUpRefused) return router.go('/sign-in', { replace: true, direction: 'back' });
      paced = err instanceof ApiFailure && err.code === 'SIGN_UP_PACED';
      error = signInError(err);
      // Keep the digits after a missed answer or a wait. Only a tap submits again.
      retry = paced || (err instanceof ApiFailure && err.status === 0);
      if (retry) input?.blur();
      else {
        code = '';
        input?.focus();
      }
    } finally {
      busy = false;
    }
  }

  async function resend() {
    if (wait > 0 || resending || busy) return;
    resending = true;
    try {
      const token = app.signInOptions?.humanCheck ? await check?.token() : undefined;
      if (token === null) {
        toast(t('errHumanCheck'));
        return;
      }
      await requestCode(app.pendingEmail, token ?? null);
      now = Date.now();
      take('');
      toast(t(app.codeWait ? 'codeWaiting' : 'codeResent'));
    } catch (err) {
      now = Date.now();
      toast(signInError(err));
    } finally {
      resending = false;
    }
  }
</script>

<div class="screen">
  <TopBar>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
    {#snippet center()}<Brand />{/snippet}
  </TopBar>
  <div class="surface">
    <form class="scroll screen-intro" onsubmit={submit}>
      <h1 class="screen-title">{relayed ? t('relayedCodeTitle') : t('checkEmailTitle')}</h1>
      <p class="screen-lead">
        {relayed ? t('relayedCodeLead') : t('codeLead')}<br /><strong>
          <EmailAddress address={app.pendingEmail} />
        </strong>
      </p>
      {#if app.signInOptions?.signUp === 'invitations'}<p class="hint">{t('invitationCodeNote')}</p>{/if}
      {#if !paced && !relayed && (app.signInOptions?.highLoad || app.codeWait)}
        <p class="hint" role="status">
          {app.signInOptions?.highLoad ? t('slowCode') : t('codeWaiting')}
          {#if app.codeWait > 300}{t('codeArrival', { time: formatMoment(app.codeSentAt + app.codeWait * 1000) })}
          {:else if app.codeWait >= 30}{t('codeMinutes', { n: Math.ceil(app.codeWait / 60) })}{/if}
        </p>
      {/if}
      {#if mailApp}
        <a class="btn-secondary mail-app" href={mailApp.href}>{t('openMailApp', { name: mailApp.name })}</a>
      {/if}
      <label class="boxes" aria-label={t('codeLabel')}>
        <input
          use:aboveKeyboard
          bind:this={input}
          class="hidden-input"
          inputmode="numeric"
          enterkeyhint="done"
          autocomplete="one-time-code"
          pattern="[0-9]*"
          bind:value={code}
          oninput={onInput}
          onpaste={onPaste}
          readonly={busy}
          aria-invalid={!!error && !retry}
          aria-describedby={error ? 'code-error' : undefined}
        />
        {#each { length: CODE_LENGTH } as _, i (i)}
          <span class="box" class:filled={i < code.length}>{code[i] ?? ''}</span>
        {/each}
      </label>
      {#if error}<p class={paced ? 'hint' : 'error'} id="code-error" role={paced ? 'status' : 'alert'}>{error}</p>{/if}
      <button
        class="btn-primary submit"
        type="submit"
        disabled={busy || resending || code.length !== CODE_LENGTH}
        aria-busy={busy}
      >
        {busy ? t('checkingCode') : retry ? t('tryAgain') : t('signIn')}
      </button>
      <HumanCheck bind:this={check} siteKey={app.signInOptions?.humanCheck?.siteKey ?? null} />
      <button type="button" class="btn-text link" onclick={resend} disabled={wait > 0 || resending || busy}>
        {wait > 0 ? resendLabel(wait) : t('resendCode')}
      </button>
      <!-- Said once when a new code can be asked for, not every second of the countdown -->
      <span class="visually-hidden" aria-live="polite">{resendReady ? t('resendCode') : ''}</span>
      <button type="button" class="btn-text link" onclick={() => router.back()}>{t('changeEmail')}</button>
      {#if !paced && app.signInOptions?.google && (app.codeWait || app.signInOptions.highLoad)}
        <button
          type="button"
          class="btn-text link"
          onclick={() => router.go('/sign-in', { replace: true, direction: 'back' })}
        >
          {t('backToGoogle')}
        </button>
      {/if}
      <!-- A new address gets no code while sign-up is paused, or while codes are relayed by invitation, and the answer
           cannot say so (decision 0014); the screen says why a code may not come, and where else to go (R72) -->
      {#if app.signInOptions?.signUp === 'paused'}<p class="note">{t('signUpPausedCodeNote')}</p>
      {:else if relayed && app.signInOptions?.google}<p class="note">
          {app.signInOptions.google.signUp === 'open' ? t('relayedCodeNote') : t('noInvitationPausedNote')}
        </p>{/if}
    </form>
  </div>
</div>

<style>
  .screen-lead strong {
    color: var(--ink);
    font-weight: 600;
  }
  .mail-app {
    flex: none;
    margin-bottom: 20px;
    text-decoration: none;
  }
  .boxes {
    position: relative;
    display: grid;
    flex: none;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 8px;
  }
  .hidden-input {
    /* A browser's tint on a filled field cannot be painted over here: the boxes show through (decision 0520) */
    --autofill-fill: transparent;
    --autofill-ink: transparent;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    margin: 0;
    border: 0;
    border-radius: 14px;
    background: transparent;
    /* Never opacity 0: iOS Safari then shows no Paste callout on a long press (R285). The field is painted and
       selectable; only its digits, caret and selection are clear, because the boxes show the code. */
    color: transparent;
    -webkit-text-fill-color: transparent;
    caret-color: transparent;
    outline: none; /* the box with the caret shows the focus */
    -webkit-user-select: text;
    user-select: text;
    font-size: var(--fs-input-min); /* 16px or more stops iOS from zooming into the field */
    z-index: 1;
  }
  /* Over the boxes, a field cannot be painted over, so a tint that starts is let to take longer than anyone looks */
  .hidden-input:is(:autofill, :-webkit-autofill) {
    transition: background-color 600000s;
  }
  .hidden-input::selection {
    background: transparent;
  }
  .box {
    display: grid;
    place-items: center;
    width: 100%;
    min-height: var(--code-height);
    aspect-ratio: 1 / 1.12;
    border-radius: 14px;
    background: var(--field);
    font-size: min(var(--fs-heading), var(--code-digit-max));
    line-height: 1;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    border: 1.5px solid transparent;
  }
  /* Focus belongs to the native input. Mark only the first empty cell. */
  .hidden-input:focus + .box:not(.filled),
  .boxes:focus-within .filled + .box:not(.filled) {
    border-color: var(--accent);
  }
  .error {
    margin: 12px 0 0;
    color: var(--danger);
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
  }
  .link {
    flex: none;
    max-width: 100%;
    overflow-wrap: anywhere;
    align-self: center;
    margin-top: 12px;
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
  }
  .note {
    margin: 28px 0 0;
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    line-height: 1.45;
    color: var(--ink-2);
    text-align: center;
    text-wrap: balance;
  }
  .link:disabled {
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
</style>
