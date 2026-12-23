<script lang="ts">
  /**
   * The admin's sign-in: Google (decision 0029), a passkey made for the admin on a browser that can keep one (0535),
   * and an email code while the break-glass window is open (decision 0022, `npm run admin:break-glass`).
   */
  import type { MeResponse, SignInOptions } from '@fluent/shared/api';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import { humanCheck, type HumanCheck } from '@fluent/shared/human-check';
  import { passkeyDismissed, passkeysWork, passkeyUsedHere, signInWithPasskey } from '@fluent/shared/passkey';
  import { api, ApiFailure } from '../lib/api.ts';
  import { errorMessage } from '../lib/errors.ts';
  import { clearError, feedback } from '../lib/feedback.svelte.ts';
  import { sectionFail, session, startGoogle, startSession } from '../lib/session.svelte.ts';
  import { wording } from '../lib/wording.ts';

  const fail = sectionFail();
  let email = $state('');
  let code = $state('');
  let step = $state<'email' | 'code'>('email');
  let busy = $state(false);
  let options = $state<SignInOptions | null>(null);
  let checkBox: HTMLDivElement | undefined = $state();
  let check: HumanCheck | null = null;
  /** Which panel the last error belongs to, so it shows inside that panel */
  let failedIn = $state<'google' | 'code'>('google');
  /** This server has no Google client: a new staging, say. Nothing to press until it is set up */
  let googleOff = $state(false);
  const text = wording.passkeys;
  /** A browser that has used one here shows it first; another that can keep one, as a quiet line */
  const returning = passkeyUsedHere('admin');
  let able = $state(false);
  const passkeys = $derived(returning ? options?.passkeys !== false : able && !!options?.passkeys);
  let passkeyNote = $state('');

  void passkeysWork().then((work) => (able = work));

  $effect(() => {
    if (options && !options.google) googleOff = true;
  });

  async function google() {
    busy = true;
    failedIn = 'google';
    passkeyNote = '';
    clearError();
    try {
      await startGoogle();
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'GOOGLE_OFF') googleOff = true;
      else fail(err);
      busy = false;
    }
  }

  async function passkey() {
    busy = true;
    failedIn = 'google';
    passkeyNote = '';
    clearError();
    try {
      await signInWithPasskey('admin', api);
      await startSession();
    } catch (err) {
      if (passkeyDismissed(err)) passkeyNote = text.notUsed;
      else fail(err);
    } finally {
      busy = false;
    }
  }

  async function requestCode(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    failedIn = 'code';
    clearError();
    try {
      const token = options?.humanCheck ? await check?.token() : undefined;
      if (token === null)
        throw new ApiFailure(
          403,
          'HUMAN_CHECK_FAILED',
          errorMessage(403, 'HUMAN_CHECK_FAILED', 'The human check could not run. Check your connection and try again.')
        );
      await api('/api/v1/auth/request', {
        body: token ? { email, humanCheck: token } : { email },
        safeToRepeat: true
      });
      step = 'code';
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }

  async function verify(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    failedIn = 'code';
    clearError();
    try {
      await api<MeResponse>('/api/v1/auth/verify', { body: { email, code }, safeToRepeat: true });
      await startSession();
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }

  $effect(() => {
    if (step !== 'email') return;
    void api<SignInOptions>('/api/v1/auth/options')
      .then((o) => (options = o))
      .catch(() => undefined);
  });

  $effect(() => {
    const key = options?.humanCheck?.siteKey;
    if (!checkBox || !key || check) return;
    check = humanCheck(checkBox, key);
    return () => {
      check?.dispose();
      check = null;
    };
  });
</script>

{#snippet error(here: boolean)}
  {#if here && feedback.error}<p class="error" role="alert">{feedback.error}</p>{/if}
{/snippet}

<main class="sign-in">
  <div class="brand">
    <img src="./icon.svg" alt="" width="64" height="64" />
    <h1 class="page-title">Fluent Admin</h1>
  </div>
  {#if step === 'email'}
    <section class="panel">
      <h2 class="panel-title">Sign in</h2>
      {#if googleOff}
        <p class="note">
          Google sign-in is not set up on this server yet, so nobody can open the admin here. Set it up with
          <code>npm run setup:cloudflare</code> and <code>--google-json</code>, then reload this page.
        </p>
      {:else}
        <p class="note">
          {#if passkeys}
            {text.ways}
            {#if session.me}{text.as} <EmailAddress address={session.me.email} />.{/if}
          {:else if session.me}
            The admin takes Google sign-in only. Continue with Google as <EmailAddress address={session.me.email} />.
          {:else}
            Administrators sign in with their Google account.
          {/if}
        </p>
        {#if passkeys && returning}
          <button type="button" class="button primary wide" disabled={busy} onclick={passkey}>{text.signIn}</button>
        {/if}
        <button
          type="button"
          class="button wide"
          class:primary={!passkeys || !returning}
          disabled={busy}
          onclick={google}
        >
          Continue with Google
        </button>
      {/if}
      {#if passkeys && (googleOff || !returning)}
        <button type="button" class="link" disabled={busy} onclick={passkey}>{text.signIn}</button>
      {/if}
      {#if passkeyNote}<p class="note" role="status">{passkeyNote}</p>{/if}
      {@render error(failedIn === 'google' || !options?.adminCodes)}
    </section>
    {#if options?.adminCodes}
      <form onsubmit={requestCode} class="panel">
        <h2 class="panel-title">Break-glass sign-in</h2>
        <p class="note">Email codes are open for the admin for a short time. Get the code on the Mac.</p>
        <label class="labelled">
          Email address
          <input class="field" type="email" autocomplete="email" required bind:value={email} />
        </label>
        <div bind:this={checkBox}></div>
        <button class="button primary wide" disabled={busy}>Send code</button>
        {@render error(failedIn === 'code')}
      </form>
    {/if}
  {:else}
    <form onsubmit={verify} class="panel">
      <h2 class="panel-title">Check your email</h2>
      <p class="note">Enter the 6-digit code sent to <strong><EmailAddress address={email} /></strong>.</p>
      <label class="labelled">
        Code
        <input
          class="field code"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="6"
          pattern={'[0-9]{6}'}
          required
          bind:value={code}
        />
      </label>
      <button class="button primary wide" disabled={busy}>Sign in</button>
      <button type="button" class="link" onclick={() => (step = 'email')}>Change email</button>
      {@render error(true)}
    </form>
  {/if}
</main>

<style>
  /* One centred column: the icon, the name and a panel whose words are centred under them */
  .sign-in {
    max-width: 420px;
    margin: 0 auto;
    padding: calc(clamp(48px, 14vh, 128px) + env(safe-area-inset-top)) var(--gutter) 48px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gutter);
  }
  .brand {
    display: grid;
    justify-items: center;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    margin-bottom: 12px;
    text-align: center;
  }
  @media (max-width: 767.98px) {
    .sign-in {
      padding-top: calc(env(safe-area-inset-top) + var(--pad));
    }
    .brand {
      margin: 0;
      gap: var(--inset);
    }
    .brand .page-title {
      font-size: var(--fs-list-title);
    }
  }
  .brand img {
    border-radius: 15px;
  }
  .panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--gutter);
    text-align: center;
  }
  .panel .note {
    margin: -8px auto 0;
    max-width: 32ch;
  }
  .labelled {
    text-align: left;
  }
  .wide {
    width: 100%;
  }
  .link {
    justify-self: center;
  }
  .error {
    margin: 0;
    color: var(--danger);
    font-size: var(--fs-footnote);
    font-weight: 600;
  }
  .code {
    font-size: var(--fs-row);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.2em;
  }
</style>
