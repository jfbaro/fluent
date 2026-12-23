<script lang="ts">
  /**
   * People: invite someone, pass on sign-in codes while the admin relays them (decision 0008), and find, block,
   * unblock or change the role of anyone with an account (decision 0014). On staging, also make accounts start as new,
   * to see what someone new sees (decision 0402).
   */
  import { wording } from '../lib/wording.ts';
  import { invitations as text } from '../lib/invitation-copy.ts';
  import InvitationHistory from '../components/InvitationHistory.svelte';
  import PersonActivity from '../components/PersonActivity.svelte';
  import type { UserView } from '@fluent/shared/api';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import { joinMeta } from '@fluent/shared/typeset';
  import PageHeader from '../components/PageHeader.svelte';
  import LoadingRows from '../components/LoadingRows.svelte';
  import Panel from '../components/Panel.svelte';
  import ScrollTable from '../components/ScrollTable.svelte';
  import { api, ApiFailure } from '../lib/api.ts';
  import { flash } from '../lib/feedback.svelte.ts';
  import { formatCountry, wrappingDate, formatDateInUtc, formatDay, plural } from '../lib/format.ts';
  import { peoplePage, type PeopleFilter } from '../lib/people.ts';
  import { inviteQuestion, roleQuestion } from '../lib/roles.ts';
  import { fail } from '../lib/session.svelte.ts';

  /** The signed-in administrator, who cannot block or demote themselves */
  let { self }: { self: string } = $props();

  let users = $state<UserView[]>([]);
  let results = $state<'pending' | 'ready' | 'failed'>('pending');
  let next = $state<string | null>(null);
  let total = $state<number | null>(null);
  let paging = $state(false);
  let codes = $state<{ email: string; code: string; expiresAt: number }[]>([]);
  let query = $state('');
  let filter = $state<PeopleFilter>('all');
  let inviteEmail = $state('');
  let inviteRole = $state<'learner' | 'admin'>('learner');
  let inviting = $state(false);
  /** Staging only (decision 0402): the accounts picked to start as new, by ID, with the address the question names */
  let startsAsNew = $state(false);
  let picked = $state<Record<string, string>>({});
  let starting = $state(false);
  const pickedCount = $derived(Object.keys(picked).length);

  const STATUS: Record<UserView['status'], string> = { active: 'Active', invited: 'Invited', blocked: 'Blocked' };
  const ROLE: Record<UserView['role'], string> = { learner: 'Learner', admin: 'Administrator' };

  /** The first page for the search and filter on screen (decision 0401); a later answer never shows an older ask */
  let asked = 0;
  function readFailed(err: unknown, ask: number, retry: () => Promise<void>) {
    // A previous query cannot replace the current results. A refusal of the session still applies.
    if (ask === asked) fail(err, retry);
    else if (err instanceof ApiFailure && (err.status === 401 || err.code === 'ADMIN_NEEDS_GOOGLE')) fail(err);
  }

  async function load() {
    const ask = ++asked;
    paging = false;
    if (results === 'failed') results = 'pending';
    try {
      const page = await peoplePage(filter, query, undefined, () => ask === asked);
      if (ask !== asked) return;
      ({ users, next, total } = page);
      startsAsNew = !!page.startsAsNew;
      results = 'ready';
      const reply = await api<{ codes: typeof codes }>('/api/v1/admin/sign-in-codes');
      if (ask === asked) codes = reply.codes;
    } catch (err) {
      if (ask === asked && results === 'pending') results = 'failed';
      readFailed(err, ask, load);
    }
  }

  async function more() {
    if (results !== 'ready' || !next || paging) return;
    paging = true;
    const ask = asked;
    try {
      const page = await peoplePage(filter, query, next, () => ask === asked);
      if (ask !== asked) return;
      users = [...users, ...page.users];
      next = page.next;
    } catch (err) {
      readFailed(err, ask, more);
    } finally {
      if (ask === asked) paging = false;
    }
  }

  /** An administrator's invitation asks first; the role goes back to Learner once it is sent (decision 0185) */
  async function invite(e: SubmitEvent) {
    e.preventDefault();
    if (inviting) return;
    const email = inviteEmail.trim();
    if (inviteRole === 'admin' && !confirm(inviteQuestion(email))) return;
    inviting = true;
    try {
      await api('/api/v1/admin/users', { body: { email, role: inviteRole } });
      flash(`${email} can now sign in.`);
      inviteEmail = '';
      inviteRole = 'learner';
      await load();
    } catch (err) {
      fail(err, load);
    } finally {
      inviting = false;
    }
  }

  /** Block and a change of role ask first, naming the whole address and what changes (decisions 0014, 0185) */
  async function update(u: UserView, patch: { role?: UserView['role']; status?: string }) {
    if (
      patch.status === 'blocked' &&
      !confirm(`Block ${u.email}? Their sessions end now and the address gets no more sign-in codes.`)
    )
      return;
    if (patch.role && !confirm(roleQuestion(u.email, u.role, patch.role))) return;
    try {
      await api(`/api/v1/admin/users/${u.id}`, { method: 'PATCH', body: patch });
      await load();
    } catch (err) {
      fail(err, load);
    }
  }

  /** Asks first, naming every address, then goes one account after another. One that failed stays picked. */
  async function startAsNew() {
    const emails = Object.values(picked);
    if (
      starting ||
      !confirm(
        `Start as new?\n\n${emails.join('\n')}\n\nTheir saved progress is erased now. Each of their phones forgets the account the next time it connects and opens on the welcome. The account stays. This cannot be undone.`
      )
    )
      return;
    starting = true;
    try {
      for (const id of Object.keys(picked)) {
        await api(`/api/v1/admin/users/${id}/start-as-new`, { method: 'POST', safeToRepeat: true });
        delete picked[id];
      }
      flash(`${plural(emails.length, 'account starts', 'accounts start')} as new.`);
    } catch (err) {
      fail(err);
    } finally {
      starting = false;
    }
  }

  // A new search or filter asks the server again, a moment after the last key
  $effect(() => {
    void [filter, query];
    // Invalidate the previous search now, including the time spent waiting for the last keystroke.
    asked++;
    results = 'pending';
    paging = false;
    const timer = setTimeout(load, query ? 250 : 0);
    return () => clearTimeout(timer);
  });
</script>

{#snippet actions(u: UserView)}
  {#if u.id !== self}
    <div class="buttons">
      {#if u.status === 'blocked'}
        <button class="button quiet only" onclick={() => update(u, { status: 'active' })}>
          Unblock <span class="visually-hidden">{u.email}</span>
        </button>
      {:else}
        <button class="button quiet" onclick={() => update(u, { role: u.role === 'admin' ? 'learner' : 'admin' })}>
          {u.role === 'admin' ? 'Make learner' : 'Make admin'} <span class="visually-hidden">{u.email}</span>
        </button>
        <button class="button quiet danger" onclick={() => update(u, { status: 'blocked' })}>
          Block <span class="visually-hidden">{u.email}</span>
        </button>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet pick(u: UserView)}
  <label class="pick">
    <input
      type="checkbox"
      checked={u.id in picked}
      onchange={(e) => {
        if (e.currentTarget.checked) picked[u.id] = u.email;
        else delete picked[u.id];
      }}
    />
    Start as new <span class="visually-hidden">{u.email}</span>
  </label>
{/snippet}

{#snippet status(u: UserView)}
  <span class="badge" class:accent={u.status === 'active'} class:danger={u.status === 'blocked'}>
    {STATUS[u.status]}
  </span>
{/snippet}

<PageHeader
  title="People"
  lead="Everyone with an account. Admins see each person’s last 7 days as counts and fault reports, never their study history or private notes."
/>

<div class="stack">
  <Panel title={text.add} note="They can sign in at once, even while sign-ups are paused.">
    <form class="invite" onsubmit={invite}>
      <input
        class="field"
        type="email"
        placeholder={wording.email}
        required
        bind:value={inviteEmail}
        aria-label={wording.email}
      />
      <Segmented
        size="sm"
        label="Role"
        value={inviteRole}
        onchange={(v) => (inviteRole = v)}
        options={[
          { value: 'learner', label: 'Learner' },
          { value: 'admin', label: 'Administrator' }
        ]}
      />
      <button class="button primary" disabled={inviting} aria-busy={inviting}>Invite</button>
    </form>
  </Panel>

  {#if codes.length}
    <Panel title="Pending sign-in codes" note="Pass each code on to its person. Codes expire after a few minutes.">
      <table class="table codes records">
        <thead class="head-when-wide">
          <tr>
            <th scope="col">Email</th><th scope="col" class="when-wide">Code</th><th scope="col" class="when-wide">
              {wording.until}
            </th>
          </tr>
        </thead>
        <tbody>
          {#each codes as c (c.email + c.code)}
            <tr>
              <td>
                <EmailAddress address={c.email} />
                <div class="when-narrow">
                  <div class="code">{c.code}</div>
                  <div class="meta">{wording.until} {wrappingDate(c.expiresAt)}</div>
                </div>
              </td>
              <td class="code when-wide">{c.code}</td>
              <td class="when-wide">{wrappingDate(c.expiresAt)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </Panel>
  {/if}

  <Panel
    title="Accounts"
    note={results !== 'ready'
      ? undefined
      : total !== null
        ? plural(total, 'account', 'accounts')
        : `${plural(users.length, 'account', 'accounts')} shown`}
  >
    {#snippet action()}
      <Segmented
        size="sm"
        label="Show"
        value={filter}
        onchange={(v) => (filter = v)}
        options={[
          { value: 'all', label: 'Everyone' },
          { value: 'new', label: 'This week' },
          { value: 'blocked', label: 'Blocked' }
        ]}
      />
    {/snippet}
    <label class="labelled search">
      <span>{wording.findPerson}</span>
      <input type="search" class="field" bind:value={query} />
    </label>
    {#if pickedCount}
      <div class="picked">
        <span role="status">{pickedCount} selected</span>
        <button class="button quiet" disabled={starting} onclick={() => (picked = {})}>Clear</button>
        <button class="button danger" disabled={starting} aria-busy={starting} onclick={startAsNew}>
          Start as new
        </button>
      </div>
    {/if}
    {#if results === 'pending'}
      <LoadingRows />
    {:else if results === 'ready' && !users.length}
      <p class="empty" role="status">{wording.noAccounts}</p>
    {:else if results === 'ready'}
      <ScrollTable label="People" class="people records">
        <thead class="head-when-wide">
          <tr>
            <th scope="col">Person</th>
            <th scope="col" class="when-wide">Status</th>
            <th scope="col" class="when-wide">{wording.joined}</th>
            <th scope="col" class="when-wide">Last seen (UTC)</th>
            <th scope="col" class="actions when-wide"><span class="visually-hidden">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {#each users as u (u.id)}
            <tr>
              <td class="person">
                <span class="email"><EmailAddress address={u.email} /></span>
                <div class="meta when-wide">{joinMeta([ROLE[u.role], u.country && formatCountry(u.country)])}</div>
                <div class="meta when-narrow">
                  {@render status(u)}{' '}{joinMeta([
                    ROLE[u.role],
                    u.country && formatCountry(u.country),
                    `${wording.joined} ${formatDay(u.createdAt)}`,
                    u.lastSeenAt ? `seen ${wrappingDate(u.lastSeenAt)}` : null
                  ])}
                </div>
                <InvitationHistory id={u.id} />
                <PersonActivity id={u.id} />
                {#if startsAsNew}{@render pick(u)}{/if}
                <div class="when-narrow">{@render actions(u)}</div>
              </td>
              <td class="when-wide">{@render status(u)}</td>
              <td class="when-wide nowrap">{formatDay(u.createdAt)}</td>
              <td class="when-wide nowrap">{formatDateInUtc(u.lastSeenAt)}</td>
              <td class="actions when-wide">{@render actions(u)}</td>
            </tr>
          {/each}
        </tbody>
      </ScrollTable>
      {#if next}
        <div class="more">
          <button class="button" disabled={paging} aria-busy={paging} onclick={more}>Show more</button>
        </div>
      {/if}
    {/if}
  </Panel>
</div>

<style>
  .invite {
    display: grid;
    gap: 12px;
  }
  @container (min-width: 38rem) {
    .invite {
      grid-template-columns: minmax(0, 1fr) 17rem auto;
      align-items: center;
    }
  }
  .search {
    margin-bottom: 12px;
  }
  .more {
    margin-top: 12px;
  }
  .pick,
  .picked {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-height: var(--tap);
  }
  .code {
    font-size: var(--fs-row);
    font-weight: 700;
    letter-spacing: 0.12em;
  }
  :global(.people) td {
    vertical-align: middle;
  }
  .email {
    display: block;
    font-size: var(--fs-subhead);
    font-weight: 600;
  }
  .person .meta {
    margin-top: 2px;
  }
  .person .meta .badge {
    margin-right: 2px;
  }
  /* Two columns of one width in every row, so each action lines up with the same action above it; Unblock takes
     the place of Block. The actions are words, not filled buttons, so the list reads as people, not as buttons. In a
     narrow panel they sit under the person, their words on the left edge of the email above. */
  .actions {
    width: 1%;
  }
  .buttons {
    display: grid;
    grid-template-columns: 8.5rem 6rem;
    justify-items: end;
  }
  .actions .only {
    grid-column: 2;
  }
  .when-narrow .buttons {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin: 0.25em 0 0;
    justify-content: space-between;
  }
</style>
