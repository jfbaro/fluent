<script lang="ts">
  /**
   * The invitation code on the sign-in screen (decision 0157): typed, pasted or from a link, checked before any way in is
   * offered. One that cannot be used says why, and a person who needs one is told how to get it.
   */
  import { onMount } from 'svelte';
  import { fitText } from '@fluent/shared/fit-text';
  import { invitationDigits, type InvitationStatus } from '@fluent/shared/invitations';
  import { api } from '../lib/api.ts';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { signInError } from '../lib/sign-in/sign-in.ts';

  let {
    onvalid,
    onleave
  }: {
    onvalid: (seats: boolean) => void;
    /** Back to the ways in, or `another` code to type; either way this one is forgotten */
    onleave: (another: boolean) => void;
  } = $props();

  const REFUSED = {
    expired: 'invitationExpired',
    cancelled: 'invitationCancelled',
    full: 'invitationFull',
    used: 'invitationUsed',
    paused: 'signUpPausedNote',
    invalid: 'invitationInvalid'
  } as const;

  let digits = $state(app.invitationLink ?? app.invitation);
  /** Why the last code cannot be used */
  let reason = $state('');
  let error = $state('');
  let busy = $state(false);
  let refusedTitle: HTMLHeadingElement | undefined = $state();

  onMount(() => {
    if (app.invitationLink === null && !app.invitation) return;
    app.invitationLink = null;
    void check();
  });

  // A refusal replaces the form, so a screen reader starts at its title.
  $effect(() => {
    if (app.needsInvitation || reason) refusedTitle?.focus();
  });

  async function check() {
    const invitation = invitationDigits(digits);
    if (!invitation) {
      error = t('invitationHint');
      return;
    }
    busy = true;
    error = '';
    try {
      const { status, seats } = await api<{ status: InvitationStatus; seats?: boolean }>('/api/v1/auth/invitation', {
        body: { invitation }
      });
      app.invitation = status === 'valid' ? invitation : '';
      if (status === 'valid') onvalid(!!seats);
      else reason = t(REFUSED[status]);
    } catch (err) {
      error = signInError(err);
    } finally {
      busy = false;
    }
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    void check();
  }

  function leave(another: boolean) {
    digits = reason = error = '';
    onleave(another);
  }

  /** Takes the code out of whatever was copied with it, such as the whole invitation message */
  function paste(e: ClipboardEvent) {
    const code = invitationDigits(e.clipboardData?.getData('text/plain') ?? '');
    if (!code) return;
    e.preventDefault();
    digits = code;
  }
</script>

{#if app.needsInvitation || reason}
  <div class="scroll screen-intro">
    <h1 class="screen-title whole-words" use:fitText={{ min: 0.4 }} tabindex="-1" bind:this={refusedTitle}>
      {reason || t('invitationRequired')}
    </h1>
    {#if !reason}<p class="screen-lead">{t('wordOfMouth')}</p>{/if}
    <button class="btn-primary" onclick={() => leave(true)}>
      {reason ? t('anotherInvitation') : t('enterInvitation')}
    </button>
    <button class="btn-text" onclick={() => leave(false)}>{t('signIn')}</button>
  </div>
{:else}
  <form class="scroll screen-intro" onsubmit={submit}>
    <h1 class="screen-title whole-words" use:fitText={{ min: 0.4 }}>{t('invitationCode')}</h1>
    <p class="screen-lead">{t('invitationHint')}</p>
    <label class="field">
      <input
        aria-label={t('invitationCode')}
        autocomplete="off"
        inputmode="numeric"
        bind:value={digits}
        onpaste={paste}
      />
    </label>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <button class="btn-primary" disabled={busy}>{busy ? t('checking') : t('continue')}</button>
    <button type="button" class="btn-text" disabled={busy} onclick={() => leave(false)}>{t('signIn')}</button>
  </form>
{/if}

<style>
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
</style>
