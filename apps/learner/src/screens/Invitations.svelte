<script lang="ts">
  /** Show whom the learner has invited and which invitations they can still give (0339). */
  import { overflows } from '../lib/overflow.ts';
  import { onMount } from 'svelte';
  import { type Invitation, type Invitations, invitationStatus, groupedCode } from '@fluent/shared/invitations';
  import InvitationCode from '@fluent/shared/components/InvitationCode.svelte';
  import TopBar from '../components/TopBar.svelte';
  import Icon from '../components/Icon.svelte';
  import ConfirmSheet from '../components/ConfirmSheet.svelte';
  import { toast } from '../components/Toast.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { api } from '../lib/api.ts';
  import { t, uiLanguage } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { sendLink } from '../lib/share.ts';
  import { usage } from '../lib/usage/usage.ts';

  const db = app.db;
  const path = '/api/v1/invitations';
  const key = 'invitations';
  let list = $state.raw<Invitations>();
  let busy = $state(false);
  let error = $state(false);
  let showing = $state<{ code: string; qr: boolean } | null>(null);
  let cancelling = $state<Invitation | null>(null);
  let now = $state(Date.now());
  const paused = $derived(list?.mode === 'paused');
  const waiting = $derived(list?.items.filter((item) => invitationStatus(item, now) === 'valid') ?? []);
  const used = $derived(list?.items.filter((item) => item.taken) ?? []);
  const date = (time: number) =>
    new Date(time).toLocaleDateString(uiLanguage(), { day: 'numeric', month: 'short', year: 'numeric' });
  const link = (code: string) => location.origin + '/invite#' + code;
  onMount(() => {
    usage.count('invite.opened');
    void db
      ?.meta<Invitations>(key)
      .then((saved) => {
        list ??= saved;
      })
      .catch(() => undefined);
    const refresh = () => {
      now = Date.now();
      if (app.online) void load();
    };
    refresh();
    addEventListener('online', refresh);
    addEventListener('focus', refresh);
    return () => {
      removeEventListener('online', refresh);
      removeEventListener('focus', refresh);
    };
  });
  async function load(action: 'refresh' | 'more' | 'create' | 'cancel' = 'refresh') {
    if (busy || !app.online) return;
    busy = true;
    error = false;
    const last = list?.items.at(-1);
    const suffix =
      action === 'more' && last
        ? '?time=' + last.created + '&before=' + last.id
        : action === 'cancel'
          ? '/' + cancelling?.id
          : '';
    cancelling = null;
    try {
      const result = await api<Invitations & { created?: string }>(
        path + suffix,
        action === 'create' ? { body: { language: uiLanguage() } } : action === 'cancel' ? { method: 'DELETE' } : {}
      );
      if (app.db !== db) return;
      now = Date.now();
      if (action === 'more') result.items = [...(list?.items ?? []), ...result.items];
      list = result;
      app.saveInvitations(result);
      void db?.setMeta(key, result).catch(() => undefined);
      const created = result.items.find((item) => item.id === result.created);
      if (created && router.route.name === 'invitations') void send(created.code);
    } catch {
      error = true;
    } finally {
      busy = false;
    }
  }
  async function send(code: string) {
    const outcome = await sendLink({
      title: t('appName'),
      text: t('inviteMessage', { code: groupedCode(code) }),
      url: link(code)
    });
    if (outcome === 'copied' || outcome === 'sent') usage.count('invite.shared');
    if (outcome === 'copied') toast(t('linkCopied'));
    if (outcome === 'failed') toast(t('inviteRetry'));
  }
  function display(code: string, qr: boolean) {
    usage.count(qr ? 'invite.qrShown' : 'invite.codeShown');
    showing = { code, qr };
  }
</script>

<div class="screen">
  <TopBar title={t('invites')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back()}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll invitations" use:overflows aria-busy={busy}>
      {#if !app.online}<p role="status">{t('inviteOffline')}</p>
      {:else if error}<p role="alert">{t('errGeneric')}</p>
        <button class="btn-text" onclick={() => load()}>{t('tryAgain')}</button>
      {:else if busy && !list}<p role="status">{t('checking')}</p>{/if}
      {#if list}
        {#if paused || list.mode === 'open'}
          <div class="empty-state">
            <span class="state-mark" aria-hidden="true"><Icon name="mail" size={34} stroke={2.2} /></span>
            <p class="caption">{t(paused ? 'invitesPaused' : 'invitesOpen')}</p>
          </div>
        {:else if list.available > 0}
          <h2 class="group-title">{t('inviteAvailable', { n: list.available })}</h2>
          <p>{t('inviteTerms')}</p>
          <button class="btn-primary" disabled={busy || !app.online || error} onclick={() => load('create')}>
            {t('inviteSomeone')}
          </button>
        {:else}<p>{t('inviteNone')}</p>{/if}
        {#if waiting.length}
          <h2 class="group-title">{t('inviteWaiting')}</h2>
          {#each waiting as item (item.id)}
            {@const id = 'code-' + item.id}
            <section>
              <strong {id}>{groupedCode(item.code)}</strong>
              <p>
                {t('inviteSent', { date: date(item.created) })}<br />{t('inviteUntil', { date: date(item.expires) })}
              </p>
              <div class="actions">
                <button class="btn-text" aria-describedby={id} disabled={paused} onclick={() => send(item.code)}>
                  {t('inviteAgain')}
                </button>
                <button class="btn-text" aria-describedby={id} onclick={() => display(item.code, false)}>
                  {t('inviteShow')}
                </button>
                <button class="btn-text" aria-describedby={id} onclick={() => display(item.code, true)}>
                  {t('inviteQr')}
                </button>
                <button
                  class="btn-text danger"
                  aria-describedby={id}
                  disabled={busy || !app.online}
                  onclick={() => (cancelling = item)}
                >
                  {t('cancel')}
                </button>
              </div>
            </section>
          {/each}
        {/if}
        {#if used.length}
          <h2 class="group-title">{t('inviteUsed')}</h2>
          {#each used as item (item.id)}
            <section>
              <b>{item.people[0]?.email ?? t('inviteClosed')}</b>
              {#if item.people[0]}<p>{t('inviteJoined', { date: date(item.people[0].used) })}</p>{/if}
            </section>
          {/each}
        {/if}
        {#if list.more}<button class="btn-text" disabled={busy || !app.online} onclick={() => load('more')}>
            {t('inviteMore')}
          </button>{/if}
      {/if}
    </div>
  </div>
</div>
<ConfirmSheet
  open={!!cancelling}
  onclose={() => (cancelling = null)}
  title={t('inviteCancel')}
  body={cancelling ? t('inviteCancelAsk', { code: groupedCode(cancelling.code) }) : ''}
  danger
  confirm={{ label: t('inviteCancel'), onclick: () => load('cancel'), disabled: !app.online }}
  cancel={{ label: t('inviteKeep') }}
/>
{#if showing}
  <InvitationCode
    code={showing.code}
    url={link(showing.code)}
    qr={showing.qr}
    label={t(showing.qr ? 'inviteQr' : 'invitationCode')}
    close={t('close')}
    hint={t('enterInvitation')}
    onclose={() => (showing = null)}
  />
{/if}

<style>
  .invitations {
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    line-height: 1.45;
  }
  p {
    margin: 0 0 16px;
    color: var(--ink-2);
  }
  b,
  strong {
    color: var(--ink);
  }
  section {
    padding: 16px 0 8px;
    border-bottom: 1px solid var(--line);
  }
  .group-title + section {
    padding-top: 4px;
  }
  section p {
    margin: 4px 0;
  }
  strong {
    font-size: var(--fs-row);
    font-variant-numeric: tabular-nums;
    user-select: all;
  }
  .actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, max(45%, 7.25em)), 1fr));
    column-gap: 8px;
  }
  .btn-text {
    text-align: start;
    padding-block: 4px;
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
  }
  .btn-text:disabled {
    color: var(--ink-3);
  }
  .danger {
    color: var(--danger);
  }
</style>
