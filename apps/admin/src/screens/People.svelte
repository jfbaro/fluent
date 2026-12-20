<script lang="ts">
  import { wording } from '../lib/wording.ts';
  /**
   * People: invite someone, pass on sign-in codes while the admin relays them (decision 0008), find, block, unblock or
   * change the role of anyone with an account (decision 0014), and reset the progress of one account or of several
   * picked ones (decision 0402).
   */
  import { invitations as text } from '../lib/invitation-copy.ts';
  import InvitationHistory from '../components/InvitationHistory.svelte';
  import type { UserView, UsersPage } from '@fluent/shared/api';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import { joinMeta } from '@fluent/shared/typeset';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import ScrollTable from '../components/ScrollTable.svelte';
  import { api } from '../lib/api.ts';
  import { flash } from '../lib/feedback.svelte.ts';
  import { formatCountry, wrappingDate, formatDateInUtc, formatDay, plural } from '../lib/format.ts';
  import { peoplePath, type PeopleFilter } from '../lib/people.ts';
  import { inviteQuestion, roleQuestion } from '../lib/roles.ts';
  import { fail } from '../lib/session.svelte.ts';

  /** The signed-in administrator, who cannot block or demote themselves */
  let { self }: { self: string } = $props();

  let users = $state<UserView[]>([]);
  let next = $state<string | null>(null);
  let total = $state<number | null>(null);
  let paging = $state(false);
  let codes = $state<{ email: string; code: string; expiresAt: number }[]>([]);
  let query = $state('');
  let filter = $state<PeopleFilter>('all');
  let inviteEmail = $state('');
  let inviteRole = $state<'learner' | 'admin'>('learner');
  let inviting = $state(false);
  /** Accounts picked for Reset progress, with their addresses, which the question names even when a search hides them */
  let picked = $state<Record<string, string>>({});
  let resetting = $state<{ done: number; total: number } | null>(null);
  const pickedCount = $derived(Object.keys(picked).length);
  const allShownPicked = $derived(users.length > 0 && users.every((u) => u.id in picked));

  const STATUS: Record<UserView['status'], string> = { active: 'Active', invited: 'Invited', blocked: 'Blocked' };
  const ROLE: Record<UserView['role'], string> = { learner: 'Learner', admin: 'Administrator' };

  /** The first page for the search and filter on screen (decision 0401); a later answer never shows an older ask */
  let asked = 0;
  async function load() {
    const ask = ++asked;
    try {
      const page = await api<UsersPage>(peoplePath(filter, query));
      if (ask !== asked) return;
      ({ users, next, total } = page);
      codes = (await api<{ codes: typeof codes }>('/api/v1/admin/sign-in-codes')).codes;
    } catch (err) {
      fail(err, load);
    }
  }

  async function more() {
    if (!next || paging) return;
    paging = true;
    const ask = asked;
    try {
      const page = await api<UsersPage>(peoplePath(filter, query, next));
      if (ask !== asked) return;
      users = [...users, ...page.users];
      next = page.next;
    } catch (err) {
      fail(err, more);
    } finally {
      paging = false;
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

  function pick(u: UserView, on: boolean) {
    if (on) picked[u.id] = u.email;
    else delete picked[u.id];
  }

  function pickShown(on: boolean) {
    for (const u of users) pick(u, on);
  }

  /**
   * Reset progress asks first, naming every address and what is erased, then resets one account after another (decision
   * 0402). An account that failed stays picked for another try; resetting one again is harmless.
   */
  async function resetProgress(accounts: { id: string; email: string }[]) {
    if (resetting || !accounts.length) return;
    if (!confirm(wording.resetQuestion(accounts.map((a) => a.email)))) return;
    resetting = { done: 0, total: accounts.length };
    const reset: string[] = [];
    let failure: unknown = null;
    for (const a of accounts) {
      try {
        await api(`/api/v1/admin/users/${a.id}/reset-progress`, { method: 'POST', safeToRepeat: true });
        reset.push(a.email);
        delete picked[a.id];
      } catch (err) {
        failure ??= err;
      }
      resetting = { done: resetting.done + 1, total: accounts.length };
    }
    resetting = null;
    if (!failure) flash(wording.resetDone(reset));
    else {
      if (reset.length) flash(wording.resetPartly(reset.length, accounts.length));
      fail(failure);
    }
  }

  // A new search or filter asks the server again, a moment after the last key
  $effect(() => {
    void [filter, query];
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

{#snippet pickBox(u: UserView)}
  <label class="pick-target">
    <input
      type="checkbox"
      class="pick"
      checked={u.id in picked}
      aria-label={wording.pick(u.email)}
      onchange={(e) => pick(u, e.currentTarget.checked)}
    />
  </label>
{/snippet}

{#snippet status(u: UserView)}
  <span class="badge" class:accent={u.status === 'active'} class:danger={u.status === 'blocked'}>
    {STATUS[u.status]}
  </span>
{/snippet}

<PageHeader
  title="People"
  lead="Everyone with an account. Admins can’t see learners’ study history or private notes."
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
    note={total !== null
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
    {#if users.length}
      <div class="picked" role="group" aria-label={wording.resetProgress}>
        <span class="count" aria-live="polite">{wording.picked(pickedCount)}</span>
        <button
          class="button danger"
          disabled={!pickedCount || !!resetting}
          aria-busy={!!resetting}
          onclick={() => resetProgress(Object.entries(picked).map(([id, email]) => ({ id, email })))}
        >
          {resetting ? wording.resetting(resetting.done, resetting.total) : wording.resetProgress}
        </button>
        {#if !allShownPicked}
          <button class="button quiet" disabled={!!resetting} onclick={() => pickShown(true)}>
            {wording.pickAll}
          </button>
        {/if}
        {#if pickedCount}
          <button class="button quiet" disabled={!!resetting} onclick={() => (picked = {})}>{wording.unpick}</button>
        {/if}
      </div>
    {/if}
    {#if !users.length}
      <p class="empty" role="status">{wording.noAccounts}</p>
    {:else}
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
                <div class="who">
                  {@render pickBox(u)}
                  <div class="about">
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
                    <div class="when-narrow">{@render actions(u)}</div>
                  </div>
                </div>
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
  /* Each person has a box to pick them for Reset progress (decision 0402). The box sits on the panel's edge and its
     target runs on to the person's address, a whole tap wide; the Person heading starts where the addresses start. */
  .who {
    display: flex;
    align-items: center;
  }
  .about {
    flex: 1;
    min-width: 0;
  }
  .pick-target {
    display: flex;
    flex: none;
    align-items: center;
    width: var(--tap);
    min-height: var(--tap);
  }
  .pick {
    width: 22px;
    height: 22px;
    margin: 0;
    accent-color: var(--accent);
  }
  :global(.people) thead th:first-child {
    padding-left: var(--tap);
  }
  .picked {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-bottom: 12px;
  }
  .picked .count {
    margin-right: auto;
    color: var(--ink-2);
  }
</style>
