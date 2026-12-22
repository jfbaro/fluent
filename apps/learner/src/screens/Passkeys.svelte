<script lang="ts">
  /**
   * The passkeys that sign in to this account (decision 0534): make one on this phone, see where each is kept and
   * remove any. A change needs a sign-in from the last ten minutes, so the screen asks for one when it is older.
   */
  import type { Passkey, PasskeyList } from '@fluent/shared/api';
  import { createPasskey, passkeyDismissed, passkeyRepeated } from '@fluent/shared/passkey';
  import { onMount } from 'svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import ConfirmSheet from '../components/ConfirmSheet.svelte';
  import Icon from '../components/Icon.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { toast } from '../components/Toast.svelte';
  import { api, ApiFailure } from '../lib/api.ts';
  import { app } from '../lib/app.svelte.ts';
  import { formatDate, t } from '../lib/i18n/i18n.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { notePasskey } from '../lib/sign-in/passkeys.ts';

  const PATH = '/api/v1/passkeys';

  let list = $state.raw<PasskeyList>();
  let busy = $state(false);
  let failed = $state(false);
  let confirming = $state(false);
  let removing = $state.raw<Passkey | null>(null);

  onMount(() => {
    const load = () => void run(() => api<PasskeyList>(PATH));
    if (app.online) load();
    addEventListener('online', load);
    return () => removeEventListener('online', load);
  });

  /** One request at a time. False when it failed; an old sign-in is asked for again instead of an error. */
  async function run(change: () => Promise<PasskeyList>): Promise<boolean> {
    if (busy) return false;
    busy = true;
    failed = false;
    try {
      list = await change();
      return true;
    } catch (err) {
      const code = err instanceof ApiFailure && err.code;
      if (code === 'CONFIRM_ACCOUNT' || code === 'SIGNED_OUT') confirming = true;
      else if (passkeyRepeated(err) || code === 'PASSKEY_EXISTS') toast(t('passkeyHere'));
      else if (code === 'PASSKEY_LIMIT') toast(t('passkeyLimit'));
      else if (!list) failed = true;
      else if (!passkeyDismissed(err)) toast(t(app.online ? 'errGeneric' : 'passkeysOffline'));
      return false;
    } finally {
      busy = false;
    }
  }

  async function create() {
    if (!list?.confirmed) return void (confirming = true);
    const made = await run(async () => {
      const answer = await createPasskey(await api(`${PATH}/options`, { method: 'POST' }));
      return api<PasskeyList>(PATH, { body: { answer } });
    });
    if (!made) return;
    notePasskey(true);
    toast(t('passkeyCreated'));
  }

  function ask(key: Passkey) {
    if (list?.confirmed) removing = key;
    else confirming = true;
  }

  async function remove() {
    const id = removing?.id;
    removing = null;
    if (!(await run(() => api<PasskeyList>(`${PATH}/${id}`, { method: 'DELETE' })))) return;
    if (!list?.passkeys.length) notePasskey(false);
    toast(t('passkeyRemoved'));
  }
</script>

<div class="screen">
  <TopBar title={t('passkeys')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={() => router.back('/settings/account')}>
        <Icon name="back" size={28} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll" aria-busy={busy}>
      <p class="prose lead">{t('passkeysBody')}</p>
      {#if list}
        <ul class="rows">
          {#each list.passkeys as key (key.id)}
            <li class="row">
              <span class="grow" id={key.id}>
                <span class="name">{key.name ?? t('passkey')}</span>
                <span class="caption">
                  {t('passkeyMadeOn', { date: formatDate(key.createdAt) })}{#if key.lastUsedAt}<br />{t(
                      'passkeyUsedOn',
                      {
                        date: formatDate(key.lastUsedAt)
                      }
                    )}{/if}
                </span>
              </span>
              <button class="btn-text remove" aria-describedby={key.id} disabled={busy} onclick={() => ask(key)}>
                {t('remove')}
              </button>
            </li>
          {/each}
        </ul>
        <button
          class={list.passkeys.length ? 'btn-secondary' : 'btn-primary'}
          disabled={busy}
          aria-busy={busy}
          onclick={create}
        >
          <ButtonLabel text={t('createPasskey')} />
        </button>
      {:else if !app.online}<p class="caption" role="status">{t('passkeysOffline')}</p>
      {:else if failed}
        <p class="caption" role="alert">{t('errGeneric')}</p>
        <button class="btn-text" onclick={() => run(() => api<PasskeyList>(PATH))}>{t('tryAgain')}</button>
      {:else if busy}<p class="caption" role="status">{t('checking')}</p>{/if}
    </div>
  </div>
</div>

<ConfirmSheet
  open={confirming}
  onclose={() => (confirming = false)}
  title={t('passkeyConfirmTitle')}
  body={t('passkeyConfirmBody')}
  confirm={{
    label: t('signIn'),
    onclick: () => {
      confirming = false;
      app.confirmAccount();
    }
  }}
/>

<ConfirmSheet
  open={!!removing}
  onclose={() => (removing = null)}
  title={t('passkeyRemoveTitle')}
  body={t('passkeyRemoveBody')}
  danger
  confirm={{ label: t('passkeyRemove'), onclick: remove }}
/>

<style>
  .lead {
    margin: 4px 0 20px;
  }
  .rows:not(:empty) {
    margin-bottom: 24px;
    border-top: 1px solid var(--line);
  }
  .name {
    display: block;
    font-weight: 600;
  }
  .remove {
    min-height: var(--tap);
    color: var(--danger);
  }
</style>
