<script lang="ts">
  /** The message stays in this editor until the learner sends or discards it (0462). */
  import { ISSUE_MESSAGE_LIMIT } from '@fluent/shared/api';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import ConfirmSheet from '../components/ConfirmSheet.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { ApiFailure } from '../lib/api.ts';
  import { app } from '../lib/app.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { aboveKeyboard } from '../lib/above-keyboard.ts';
  import { router } from '../lib/router.svelte.ts';
  import { reportSender } from '../lib/usage/report.ts';

  const send = reportSender(app.account!.id);
  let message = $state('');
  let busy = $state(false);
  let sent = $state(false);
  let asking = $state(false);
  const tooLong = $derived(message.length > ISSUE_MESSAGE_LIMIT);
  const canSend = $derived(!busy && !sent && app.online && !tooLong && !!message.trim());
  let failure = $state<'reportFailed' | 'reportLimit' | 'signInAgainTitle' | null>(null);

  function confirmBack() {
    if (router.route.name !== 'report-issue') return false;
    if (busy) return true;
    if (!message.trim()) return false;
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
    message = '';
    asking = false;
    router.back();
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!canSend) return;
    busy = true;
    failure = null;
    try {
      await send(message);
      message = '';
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
      <div class="scroll">
        <div class="state-mark" aria-hidden="true"><Icon name="check" size={32} /></div>
        <p class="group-title" role="status">{t('reportSent')}</p>
        <button class="btn-primary" onclick={() => router.back()}>{t('close')}</button>
      </div>
    {:else}
      <form class="scroll" onsubmit={submit}>
        <label class="field-label" for="issue">{t('whatHappened')}</label>
        <div>
          <textarea
            id="issue"
            class="entry-field"
            rows="5"
            autocomplete="off"
            aria-invalid={tooLong}
            aria-describedby={tooLong ? 'report-note report-length' : 'report-note'}
            readonly={busy}
            bind:value={message}
            use:aboveKeyboard></textarea>
        </div>
        <p class="caption" id="report-note">{t('reportNote')}</p>
        {#if tooLong}
          <p id="report-length" class="caption" role="alert">{t('reportTooLong', { n: ISSUE_MESSAGE_LIMIT })}</p>
        {/if}
        {#if !app.online}<p class="caption" role="status">{t('reportOffline')}</p>
        {:else if failure}<p class="caption" role="alert">{t(failure)}</p>{/if}
        <button class="btn-primary submit" type="submit" disabled={!canSend} aria-busy={busy}>
          <ButtonLabel text={t(busy ? 'sendingCode' : 'sendReport')} />
        </button>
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
