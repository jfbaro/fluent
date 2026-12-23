<script lang="ts">
  /**
   * The signed-in administrator's own passkeys for the admin (decision 0535): make one on this device, see where each
   * is kept and remove any. The learner app's keys are apart. A change needs a sign-in from the last ten minutes, so
   * the panel asks for one first when it is older, and the first key asks for Google.
   */
  import type { Passkey, PasskeyList } from '@fluent/shared/api';
  import {
    createPasskey,
    notePasskey,
    passkeyDismissed,
    passkeyRepeated,
    signInWithPasskey
  } from '@fluent/shared/passkey';
  import { onMount } from 'svelte';
  import LoadingRows from '../components/LoadingRows.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import { api, ApiFailure } from '../lib/api.ts';
  import { clearError, flash } from '../lib/feedback.svelte.ts';
  import { formatDay } from '../lib/format.ts';
  import { sectionFail, startGoogle, startSession } from '../lib/session.svelte.ts';
  import { wording } from '../lib/wording.ts';

  const fail = sectionFail();
  const PATH = '/api/v1/admin/passkeys';
  const text = wording.passkeys;

  let list = $state.raw<PasskeyList>();
  let busy = $state(false);
  /** The first key is made straight after Google, whatever way this session was opened */
  let needsGoogle = $state(false);

  /** One request at a time. False when it changed nothing; an old sign-in is asked for again instead of an error. */
  async function run(change: () => Promise<PasskeyList>): Promise<boolean> {
    if (busy) return false;
    busy = true;
    clearError();
    try {
      list = await change();
      return true;
    } catch (err) {
      const code = err instanceof ApiFailure && err.code;
      if (code === 'CONFIRM_ACCOUNT' && list) list = { ...list, confirmed: false };
      else if (code === 'CONFIRM_WITH_GOOGLE') needsGoogle = true;
      else if (passkeyRepeated(err)) flash(text.here);
      else if (!passkeyDismissed(err)) fail(err, load);
      return false;
    } finally {
      busy = false;
    }
  }

  const load = () => run(() => api<PasskeyList>(PATH));

  async function create() {
    const made = await run(async () => {
      const answer = await createPasskey(await api(`${PATH}/options`, { method: 'POST', safeToRepeat: true }));
      return api<PasskeyList>(PATH, { body: { answer } });
    });
    if (!made) return;
    notePasskey('admin', true);
    flash(text.created);
  }

  async function remove(key: Passkey) {
    if (!confirm(text.ask) || !(await run(() => api<PasskeyList>(`${PATH}/${key.id}`, { method: 'DELETE' })))) return;
    if (!list?.passkeys.length) notePasskey('admin', false);
    flash(text.removed);
  }

  /** Signs in again, with a new session of whoever the key or the Google account belongs to */
  async function prove(signIn: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    clearError();
    try {
      await signIn();
    } catch (err) {
      if (!passkeyDismissed(err)) fail(err);
    } finally {
      busy = false;
    }
  }

  const withPasskey = () => prove(() => signInWithPasskey('admin', api).then(startSession));

  onMount(() => void load());
</script>

<!-- What the page is for, or what it takes to change it, beside the buttons that do it -->
<PageHeader
  title={text.title}
  lead={needsGoogle ? text.confirmGoogle : list && !list.confirmed ? text.confirm : text.lead}
>
  {#snippet actions()}
    {#if list?.confirmed && !needsGoogle}
      <button class="button primary" disabled={busy} aria-busy={busy} onclick={create}>{text.create}</button>
    {:else if list}
      <button class="button primary" disabled={busy} onclick={() => prove(startGoogle)}>{text.google}</button>
      {#if list.passkeys.length && !needsGoogle}
        <button class="button" disabled={busy} onclick={withPasskey}>{text.use}</button>
      {/if}
    {/if}
  {/snippet}
</PageHeader>

<Panel title={text.panel} note={text.only}>
  {#if list?.passkeys.length}
    <ul class="rows">
      {#each list.passkeys as key (key.id)}
        <li>
          <span id={key.id}>
            <strong>{key.name ?? text.passkey}</strong><br />
            <span class="meta">
              {text.made}
              {formatDay(key.createdAt)}{#if key.lastUsedAt}<br />{text.used} {formatDay(key.lastUsedAt)}{/if}
            </span>
          </span>
          {#if list.confirmed}
            <button class="button danger" aria-describedby={key.id} disabled={busy} onclick={() => remove(key)}>
              {text.remove}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if list}
    <p class="empty" role="status">{text.none}</p>
  {:else}
    <LoadingRows />
  {/if}
</Panel>
