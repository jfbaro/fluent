<script lang="ts">
  /**
   * One card holds the screenshot and the words (decisions 0462 and 0523). The report stays on this phone as a draft until
   * the learner sends or discards it, and nothing is sent until Send report.
   */
  import { ISSUE_MESSAGE_LIMIT } from '@fluent/shared/api';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import ConfirmSheet from '../components/ConfirmSheet.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { ApiFailure } from '../lib/api.ts';
  import { app } from '../lib/app.svelte.ts';
  import { t, uiLanguage } from '../lib/i18n/i18n.svelte.ts';
  import { aboveKeyboard } from '../lib/above-keyboard.ts';
  import { router } from '../lib/router.svelte.ts';
  import { forgetReportDraft, loadReportDraft, saveReportDraft } from '../lib/usage/report-draft.ts';
  import { reportSender } from '../lib/usage/report.ts';
  import { shrinkScreenshot } from '../lib/usage/report-picture.ts';
  import { usage } from '../lib/usage/usage.ts';

  const accountId = app.account!.id;
  const send = reportSender(accountId);
  const draft = loadReportDraft(accountId);
  let message = $state(draft?.message ?? '');
  let picture = $state(draft?.picture ?? '');
  let busy = $state(false);
  let sent = $state(false);
  let asking = $state(false);
  let picking = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();
  const tooLong = $derived(message.length > ISSUE_MESSAGE_LIMIT);
  const canSend = $derived(!busy && !picking && !sent && app.online && !tooLong && !!message.trim());
  const details = $derived(usage.reportDetails(uiLanguage()));
  let failure = $state<'reportFailed' | 'reportLimit' | 'signInAgainTitle' | 'reportPictureFailed' | null>(null);
  const kept = $derived(!sent && (!!message.trim() || !!picture));

  // The draft waits on the phone a moment after each change, and at once when the page is hidden.
  let timer: ReturnType<typeof setTimeout> | undefined;
  function keep() {
    clearTimeout(timer);
    if (!sent) saveReportDraft(accountId, message, picture);
  }
  $effect(() => {
    void message;
    void picture;
    timer = setTimeout(keep, 400);
    return () => clearTimeout(timer);
  });
  $effect(() => {
    const hidden = () => document.visibilityState === 'hidden' && keep();
    document.addEventListener('visibilitychange', hidden);
    addEventListener('pagehide', keep);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      removeEventListener('pagehide', keep);
    };
  });

  function confirmBack() {
    if (router.route.name !== 'report-issue') return false;
    if (busy) return true;
    if (!message.trim() && !picture) return false;
    asking = true;
    return true;
  }

  $effect(() => {
    router.confirmBack = confirmBack;
    return () => {
      if (router.confirmBack === confirmBack) router.confirmBack = undefined;
    };
  });

  function discard() {
    clearTimeout(timer);
    message = '';
    picture = '';
    forgetReportDraft();
    asking = false;
    router.back();
  }

  async function choose(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    picking = true;
    failure = null;
    try {
      picture = await shrinkScreenshot(file);
    } catch {
      failure = 'reportPictureFailed';
    } finally {
      picking = false;
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!canSend) return;
    busy = true;
    failure = null;
    try {
      await send({ message, picture, details });
      clearTimeout(timer);
      forgetReportDraft();
      message = '';
      picture = '';
      sent = true;
    } catch (error) {
      const status = error instanceof ApiFailure ? error.status : 0;
      failure = status === 429 ? 'reportLimit' : status === 401 || status === 409 ? 'signInAgainTitle' : 'reportFailed';
    } finally {
      busy = false;
    }
  }
</script>

<div class="screen">
  <TopBar title={t('reportIssue')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} disabled={busy} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    {#if sent}
      <!-- One calm state: the mark settles once, the words rise in behind it. Nothing loops (0520). -->
      <div class="scroll sent" role="status">
        <span class="mark" aria-hidden="true">
          <span class="ring"></span>
          <span class="tick"><Icon name="check" size={40} stroke={2.4} /></span>
        </span>
        <h2 class="state-title title">{t('reportSent')}</h2>
        <p class="body">{t('reportSentBody')}</p>
      </div>
      <div class="foot">
        <button class="btn-primary" onclick={() => router.back()}>{t('close')}</button>
      </div>
    {:else}
      <form class="scroll" onsubmit={submit}>
        <div class="compose">
          {#if picture}
            <div class="tile">
              <img src={picture} alt={t('reportPictureAlt')} />
              <button
                type="button"
                class="remove"
                aria-label={t('reportRemovePicture')}
                disabled={busy}
                onclick={() => (picture = '')}
              >
                <Icon name="close" size={14} stroke={2.6} />
              </button>
            </div>
          {/if}
          <textarea
            id="issue"
            class="plain"
            rows="5"
            placeholder={t('reportPlaceholder')}
            aria-label={t('whatHappened')}
            autocomplete="off"
            aria-invalid={tooLong}
            aria-describedby={tooLong ? 'report-note report-length' : 'report-note'}
            readonly={busy}
            bind:value={message}
            use:aboveKeyboard></textarea>
          <div class="foot-row">
            {#if !picture}
              <button type="button" class="attach" disabled={busy || picking} onclick={() => fileInput?.click()}>
                <Icon name="plus" size={20} stroke={2.2} />
                <ButtonLabel text={t('reportAddPicture')} />
              </button>
            {/if}
            {#if kept}<span class="saved">{t('reportDraftSaved')}</span>{/if}
          </div>
          <input
            bind:this={fileInput}
            class="file"
            type="file"
            accept="image/*"
            tabindex="-1"
            aria-hidden="true"
            onchange={choose}
          />
        </div>
        {#if tooLong}
          <p id="report-length" class="caption" role="alert">{t('reportTooLong', { n: ISSUE_MESSAGE_LIMIT })}</p>
        {/if}
        {#if !app.online}<p class="caption" role="status">{t('reportOffline')}</p>
        {:else if failure}<p class="caption" role="alert">{t(failure)}</p>{/if}
        <button class="btn-primary submit" type="submit" disabled={!canSend} aria-busy={busy}>
          <ButtonLabel text={t(busy ? 'sendingCode' : 'sendReport')} />
        </button>
        <p class="caption note" id="report-note">{t(details ? 'reportNoteDevice' : 'reportNote')}</p>
      </form>
    {/if}
  </div>
</div>

<!-- Discard removes the modal before Settings restores focus to its row. -->
{#if message}
  <ConfirmSheet
    open={asking}
    onclose={() => (asking = false)}
    title={t('discardReport')}
    danger
    confirm={{ label: t('discard'), onclick: discard }}
    cancel={{ label: t('keepEditing') }}
  />
{/if}

<style>
  /* The screenshot and the words share one card, as in a message composer */
  .compose {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 12px;
    border-radius: 22px;
    background: var(--field);
  }
  .plain {
    width: 100%;
    border: 0;
    outline: 0;
    resize: none;
    background: transparent;
    padding: 4px 6px;
    font-size: var(--fs-callout);
    letter-spacing: var(--track-small);
    line-height: 1.45;
  }
  .plain:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: 8px;
  }
  .tile {
    position: relative;
    justify-self: start;
    width: 96px;
    height: 128px;
    border-radius: 14px;
    overflow: hidden;
    background: var(--surface);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .tile img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top;
  }
  /* The target is the full 44 points while the mark stays small */
  .remove {
    position: absolute;
    top: 0;
    right: 0;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 0;
    background: transparent;
    color: #fff;
  }
  .remove::before {
    content: '';
    position: absolute;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: rgba(40, 42, 50, 0.72);
  }
  .remove :global(svg) {
    position: relative;
  }
  .foot-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    min-height: 44px;
  }
  .attach {
    display: flex;
    min-width: 0;
    max-width: 100%;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 6px;
    border: 0;
    background: transparent;
    color: var(--accent-text);
    font-size: var(--fs-callout);
    font-weight: 600;
  }
  .attach:disabled {
    opacity: 0.5;
  }
  .saved {
    margin-left: auto;
    padding: 0 6px;
    font-size: var(--fs-caption);
    color: var(--ink-3);
  }
  .file {
    display: none;
  }
  .submit {
    margin-top: 16px;
  }
  .note {
    margin-top: 14px;
  }
  /* The words sit a little above the middle, where the eye rests, with the button kept at the foot */
  .sent {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    padding-bottom: 72px;
    text-align: center;
  }
  .mark {
    position: relative;
    display: grid;
    place-items: center;
    width: 88px;
    height: 88px;
    margin-bottom: 10px;
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent);
  }
  .ring {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    border: 2px solid var(--accent);
    opacity: 0;
  }
  .tick {
    display: grid;
  }
  .title {
    max-width: 18em;
    text-wrap: balance;
  }
  .body {
    max-width: 24em;
    margin: 0;
    font-size: var(--fs-callout);
    letter-spacing: var(--track-small);
    line-height: 1.45;
    color: var(--ink-2);
  }
  /* Transform and opacity only, once. With Reduce Motion everything is simply there. */
  @media (prefers-reduced-motion: no-preference) {
    .mark {
      animation: settle var(--dur-slow) var(--ease-spring) both;
    }
    .ring {
      animation: halo var(--dur-result) var(--ease-out) 160ms both;
    }
    .tick {
      animation: settle var(--dur-slow) var(--ease-spring) 140ms both;
    }
    .title {
      animation: rise var(--dur-slow) var(--ease-out) 240ms both;
    }
    .body {
      animation: rise var(--dur-slow) var(--ease-out) 340ms both;
    }
    .foot {
      animation: rise var(--dur-slow) var(--ease-out) 440ms both;
    }
  }
  @keyframes settle {
    from {
      opacity: 0;
      transform: scale(0.7);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
  @keyframes halo {
    from {
      opacity: 0.4;
      transform: scale(1);
    }
    to {
      opacity: 0;
      transform: scale(1.55);
    }
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
</style>
