<script lang="ts">
  /**
   * The admin's sign-in: Google only (decision 0029), and an email code while the break-glass window is open
   * (decision 0022, `npm run admin:break-glass`).
   */
  import type { MeResponse, SignInOptions } from '@fluent/shared/api';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import { humanCheck, type HumanCheck } from '@fluent/shared/human-check';
  import { api, ApiFailure } from '../lib/api.ts';
  import { feedback } from '../lib/feedback.svelte.ts';
  import { fail, session, startGoogle, startSession } from '../lib/session.svelte.ts';

  let email = $state('');
  let code = $state('');
  let step = $state<'email' | 'code'>('email');
  let busy = $state(false);
  let options = $state<SignInOptions | null>(null);
  let checkBox: HTMLDivElement | undefined = $state();
  let check: HumanCheck | null = null;

  async function google() {
    busy = true;
    feedback.error = '';
    try {
      await startGoogle();
    } catch (err) {
      fail(err);
      busy = false;
    }
  }

  async function requestCode(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    feedback.error = '';
    try {
      const token = options?.humanCheck ? await check?.token() : undefined;
      if (token === null)
        throw new ApiFailure(
          403,
          'HUMAN_CHECK_FAILED',
          'The human check could not run. Check your connection and try again.'
        );
      await api('/api/v1/auth/request', { body: token ? { email, humanCheck: token } : { email } });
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
    feedback.error = '';
    try {
      await api<MeResponse>('/api/v1/auth/verify', { body: { email, code } });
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

<main class="sign-in">
  <div class="brand">
    <img src="./icon.svg" alt="" width="56" height="56" />
    <h1 class="page-title">Fluent Admin</h1>
  </div>
  {#if step === 'email'}
    <section class="panel">
      <h2 class="panel-title">Sign in</h2>
      <p class="note">
        {#if session.me}
          The admin takes Google sign-in only. Continue with Google as {session.me.email}.
        {:else}
          Administrators sign in with their Google account.
        {/if}
      </p>
      <!-- A site without a Google client says so, never a bare error code (R74) -->
      {#if options && !options.google}
        <p class="note">
          Sign in with Google is not set up on this site yet. The steps are in
          <code>docs/operations/google-sign-in.md</code>.
        </p>
      {:else}
        <button type="button" class="button primary wide" disabled={busy} onclick={google}>Continue with Google</button>
      {/if}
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
    </form>
  {/if}
  {#if feedback.error}<p class="alert" role="alert">{feedback.error}</p>{/if}
</main>

<style>
  .sign-in {
    max-width: 440px;
    margin: 0 auto;
    padding: calc(clamp(48px, 14vh, 128px) + env(safe-area-inset-top)) var(--inset) 48px;
    display: grid;
    gap: 16px;
  }
  .brand {
    display: grid;
    justify-items: center;
    gap: 16px;
    margin-bottom: 16px;
    text-align: center;
  }
  .brand img {
    border-radius: 14px;
  }
  .panel {
    display: grid;
    gap: 16px;
  }
  .panel .note {
    margin-top: -8px;
  }
  .wide {
    width: 100%;
  }
  .code {
    font-size: var(--fs-row);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.2em;
  }
</style>
