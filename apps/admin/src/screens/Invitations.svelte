<script lang="ts">
  /**
   * Invitations: make, find and end invitation codes, and set the rules seats follow (decisions 0157, 0212 and 0215).
   */
  import { copyText } from '@fluent/shared/clipboard';
  import { onMount, tick } from 'svelte';
  import type { InterfaceLanguage } from '@fluent/shared/api';
  import { groupedCode, invitationStatus, type Invitation, type Invitations } from '@fluent/shared/invitations';
  import InvitationCode from '@fluent/shared/components/InvitationCode.svelte';
  import { api } from '../lib/api.ts';
  import { sectionFail } from '../lib/session.svelte.ts';
  import { flash, clearError } from '../lib/feedback.svelte.ts';
  import { wrappingDate, formatDay } from '../lib/format.ts';
  import { invitations as text, languages, messages } from '../lib/invitation-copy.ts';
  import { ADMIN_LANGUAGE } from '../lib/language.ts';
  import LoadingRows from '../components/LoadingRows.svelte';
  import PageHeader from '../components/PageHeader.svelte';

  const fail = sectionFail();
  const path = '/api/v1/admin/invitations';
  const langKey = 'invitation-language';
  const filters = ['waiting', 'used', 'ended'] as const;
  type Filter = (typeof filters)[number];
  let filter = $state<Filter>('waiting');
  let list = $state.raw<Invitations>();
  let item = $state<Invitation>();
  let busy = $state(false);
  let note = $state('');
  let seats = $state(10);
  let days = $state(7);
  let group = $state(false);
  let language = $state<InterfaceLanguage>('en');
  let dialog: HTMLDialogElement;
  let display = $state<'code' | 'qr'>();
  let copyFailed = $state(false);
  let copied = $state(false);
  let now = $state(Date.now());
  const url = $derived(location.origin + '/invite#' + (item?.code ?? ''));
  const message = $derived.by(() => {
    if (!item) return '';
    const words = messages[item.language];
    return [
      words.invitation + '.',
      words.message + ' ' + groupedCode(item.code) + '.',
      item.seats > 1 ? words.limited : words.personal,
      url
    ].join('\n');
  });
  const rows = $derived((list?.items ?? []).filter((i) => groupOf(i) === filter));
  function groupOf(i: Invitation) {
    const state = invitationStatus(i, now);
    return state === 'valid' ? 'waiting' : state === 'used' || state === 'full' ? 'used' : 'ended';
  }
  function heading(i: Invitation) {
    return i.note || (i.seats > 1 ? text.seats : text.one);
  }
  function status(i: Invitation) {
    if (i.taken === i.seats) return i.seats === 1 ? text.used : text.full;
    if (i.cancelled) return text.ended;
    return i.expires > now ? text.until + ' ' + formatDay(i.expires) : text.expired;
  }
  onMount(() => {
    try {
      const last = localStorage.getItem(langKey);
      if (last && Object.hasOwn(languages, last)) language = last as InterfaceLanguage;
    } catch {
      /* Storage may be unavailable. */
    }
    void refresh();
    const comeBack = () => {
      now = Date.now();
      if (!dialog.open) void refresh();
    };
    window.addEventListener('focus', comeBack);
    return () => window.removeEventListener('focus', comeBack);
  });
  function announceFull(items: Invitation[]) {
    const filled = items.filter((i) => i.seats > 1 && i.seats === i.taken);
    const names: string[] = [];
    try {
      for (const i of filled) {
        const key = 'filled-' + i.id;
        if (localStorage.getItem(key) === String(i.seats)) continue;
        localStorage.setItem(key, String(i.seats));
        names.push(heading(i));
      }
    } catch {
      // Used always shows the current state, even without local storage.
    }
    if (names.length) flash([text.full, ...names].join(' · '));
  }
  /** One request at a time. A failure closes the sheet and says why, with Reload. */
  async function during(work: () => Promise<void>) {
    if (busy) return;
    busy = true;
    clearError();
    try {
      await work();
    } catch (err) {
      dialog.close();
      fail(err, refresh);
    } finally {
      busy = false;
    }
  }
  /** The server answers every change with the list as it is now */
  function show(answer: Invitations) {
    now = Date.now();
    list = answer;
  }
  const refresh = () =>
    during(async () => {
      const answer = await api<Invitations>(path);
      announceFull(answer.items);
      show(answer);
    });
  const more = (shown: Invitations) =>
    during(async () => {
      const last = shown.items.at(-1)!;
      const answer = await api<Invitations>(`${path}?time=${last.created}&before=${last.id}`);
      announceFull(answer.items);
      show({ ...answer, items: [...shown.items, ...answer.items] });
    });
  const create = () =>
    during(async () => {
      const body = { language, note: note.trim(), seats: group ? seats : 1, days: group ? days : 30 };
      const answer = await api<Invitations & { created: string }>(path, { body });
      show(answer);
      try {
        localStorage.setItem(langKey, language);
      } catch {
        /* Optional preference. */
      }
      filter = 'waiting';
      await open(answer.items.find((i) => i.id === answer.created));
    });
  const end = (current: Invitation) =>
    confirm(text.endAsk) &&
    during(async () => {
      show(await api<Invitations>(path + '/' + current.id, { method: 'DELETE' }));
      dialog.close();
      filter = 'ended';
    });
  const extend = (current: Invitation) =>
    confirm(text.addAsk) &&
    during(async () => {
      const change = await api<Pick<Invitation, 'seats' | 'code'>>(path + '/' + current.id, {
        method: 'PATCH',
        body: { seats: current.seats + 1 }
      });
      const updated = { ...current, ...change };
      if (list) list = { ...list, items: list.items.map((i) => (i.id === current.id ? updated : i)) };
      item = updated;
      filter = 'waiting';
    });
  const revoke = (person: Invitation['people'][number]) =>
    confirm(person.email + '\n\n' + text.revokeAsk) &&
    during(async () => {
      await api('/api/v1/admin/users/' + person.id, { method: 'PATCH', body: { status: 'blocked' } });
      person.blocked = true;
      flash(text.blocked);
    });
  async function open(chosen?: Invitation) {
    item = chosen;
    now = Date.now();
    note = '';
    seats = 10;
    days = 7;
    group = false;
    display = undefined;
    copyFailed = copied = false;
    await tick();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('h2')?.focus({ preventScroll: true });
  }
  async function copy() {
    if (await copyText(url)) copied = true;
    else copyFailed = true;
  }
</script>

<PageHeader
  title={text.title}
  lead={list ? (list.mode === 'invitations' ? text.mode : list.mode === 'paused' ? text.paused : text.open) : undefined}
>
  {#snippet actions()}
    <button class="button primary big" onclick={() => open()} disabled={busy}>{text.createNew}</button>
  {/snippet}
</PageHeader>
<div class="panel invites">
  <div class="choices">
    {#each filters as tab}<button class="button" aria-pressed={tab === filter} onclick={() => (filter = tab)}>
        {text[tab]}
      </button>{/each}
  </div>
  {#if list}
    {#each rows as entry (entry.id)}
      <button class="invite" onclick={() => open(entry)}>
        <strong>
          {heading(entry)}{!entry.note && entry.code ? ' · ' + entry.code.slice(-4) : ''}
        </strong>
        <span class="note">
          {entry.seats > 1 ? entry.taken + ' / ' + entry.seats : languages[entry.language]} · {status(entry)}
        </span>
      </button>
    {:else}
      <p class="empty" role="status">{text.empty}</p>
    {/each}
    {#if list.more}<button class="button" disabled={busy} onclick={() => list && more(list)}>{text.more}</button>{/if}
  {:else}
    <LoadingRows />
  {/if}
</div>
<dialog class="panel" bind:this={dialog} aria-labelledby="invite-title" onclose={() => (display = undefined)}>
  <div class="detail-actions">
    <button class="link" onclick={() => dialog.close()}>{text.close}</button>
  </div>
  <h2 class="panel-title" tabindex="-1" id="invite-title">{item ? heading(item) : text.createNew}</h2>
  {#if item}
    {@const active = invitationStatus(item, now) === 'valid'}
    <p class="note">{item.seats > 1 ? item.taken + ' / ' + item.seats : languages[item.language]} · {status(item)}</p>
    {#if active}
      <p class="digits">{groupedCode(item.code)}</p>
      <div class="send">
        <a href={'https://wa.me/?text=' + encodeURIComponent(message)} rel="noreferrer" target="_blank">WhatsApp</a>
        <a
          href={'mailto:?subject=' +
            encodeURIComponent(messages[item.language].invitation) +
            '&body=' +
            encodeURIComponent(message)}
        >
          {text.mail}
        </a>
        <button onclick={() => (display = 'code')}>{text.code}</button>
        <button onclick={() => (display = 'qr')}>{text.qr}</button>
        <button onclick={copy}>{copied ? text.copied : text.copy}</button>
        {#if copyFailed}<input
            class="field"
            readonly
            value={url}
            aria-label={text.copy}
            onfocus={(e) => e.currentTarget.select()}
          />{/if}
      </div>
    {/if}
    {#if item.taken}
      <h3>{text.taken} {item.taken} / {item.seats}</h3>
      {#each item.people as person (person.id)}
        <div class="person">
          <div>
            {person.email}
            <p class="note">{wrappingDate(person.used)}</p>
          </div>
          {#if item.seats > 1}
            {#if person.blocked}<span>{text.blocked}</span>
            {:else}<button class="button quiet danger" disabled={busy} onclick={() => revoke(person)}>
                {text.revoke}
              </button>{/if}
          {/if}
        </div>
      {/each}
      {#if item.people.length < item.taken}<p class="note">{text.closed} ({item.taken - item.people.length})</p>{/if}
    {/if}
    {#if item.seats > 1 && item.seats < 50 && !item.cancelled && item.expires > now}
      <button class="button quiet" disabled={busy} onclick={() => item && extend(item)}>{text.addSeat}</button>
    {/if}
    {#if active}
      <button class="button quiet danger" disabled={busy} onclick={() => item && end(item)}>
        {item.seats > 1 ? text.end : text.cancel}
      </button>
    {/if}
  {:else}
    <form
      onsubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <div class="choices">
        <button class="button" type="button" aria-pressed={!group} onclick={() => (group = false)}>{text.one}</button>
        <button class="button" type="button" aria-pressed={group} onclick={() => (group = true)}>{text.seats}</button>
      </div>
      <label class="labelled">
        {group ? text.where : text.person}
        <input class="field" maxlength="60" bind:value={note} />
        <span class="note">{text.note}</span>
      </label>
      {#if group}
        <div class="pair">
          <label class="labelled">
            {text.count}<input
              class="field"
              type="number"
              inputmode="numeric"
              min="2"
              max="50"
              required
              bind:value={seats}
            />
          </label>
          <label class="labelled">
            {text.duration}<input
              class="field"
              type="number"
              inputmode="numeric"
              min="1"
              max="30"
              required
              bind:value={days}
            />
          </label>
        </div>
        {#if days >= 1 && days <= 30}<p class="note">{text.until} {formatDay(now + days * 86400000)}</p>{/if}
      {:else}<p class="note">
          {messages[ADMIN_LANGUAGE].personal}
        </p>{/if}
      <label class="labelled">
        {text.language}
        <select class="field" bind:value={language}>
          {#each Object.entries(languages) as [key, name]}<option value={key}>{name}</option>{/each}
        </select>
      </label>
      <button class="button primary big" disabled={busy}>{text.create}</button>
    </form>
  {/if}
</dialog>
{#if display && item}
  <InvitationCode
    code={item.code}
    {url}
    qr={display === 'qr'}
    label={display === 'qr' ? text.qr : text.digits}
    close={text.close}
    hint={text.hint}
    onclose={() => (display = undefined)}
  />
{/if}

<style>
  .invites .choices {
    max-width: 26rem;
    margin-bottom: var(--gutter);
  }
  .invite:hover strong {
    color: var(--accent-text);
  }
  .choices,
  .pair,
  .person {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .person {
    justify-content: space-between;
  }
  .choices {
    border-radius: var(--radius-control);
    padding: 3px;
    background: var(--chip);
    gap: 3px;
  }
  .choices .button {
    flex: 1 0 auto;
    padding-inline: 6px;
    font-size: var(--fs-footnote);
  }
  @container (width < 16rem) {
    .choices {
      flex-direction: column;
      align-items: stretch;
    }
  }
  .button[aria-pressed='true'] {
    background: var(--surface);
    box-shadow: var(--surface-shadow);
  }
  .invite,
  .send > * {
    display: flex;
    width: 100%;
    min-height: var(--tap);
    color: var(--ink);
    border-bottom: 1px solid var(--line);
    text-align: left;
    text-decoration: none;
    align-items: center;
    padding: 10px 0;
  }
  .send > * {
    color: var(--accent-text);
  }
  .invite {
    flex-direction: column;
    align-items: start;
    gap: 4px;
  }
  @container (min-width: 40rem) {
    .invite {
      flex-direction: row;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--pad);
    }
    .invite .note {
      flex: none;
      font-variant-numeric: tabular-nums;
    }
  }
  .invite:last-child {
    border-bottom: none;
  }
  dialog {
    inset: auto 0 0;
    margin: 0 auto;
    border: 0;
    width: min(100%, 32rem);
    max-width: 100%;
    max-height: 95dvh;
    border-radius: var(--radius-surface) var(--radius-surface) 0 0;
    padding-bottom: max(var(--pad), env(safe-area-inset-bottom));
    overflow: auto;
    color: var(--ink);
  }
  h2:focus {
    outline: none;
  }
  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    margin-top: 16px;
  }
  .pair label {
    flex: 1 1 9rem;
  }
  .person > div,
  .invite strong,
  .invite .note {
    min-width: 0;
    max-width: 100%;
  }
  .digits,
  h3 {
    margin-top: 16px;
    font-weight: 700;
    font-size: var(--fs-row);
    font-variant-numeric: tabular-nums;
  }
  .person {
    padding: 10px 0;
  }
  .person .danger {
    margin-left: auto;
  }
  dialog > .button {
    margin-top: var(--inset);
  }
  @media (min-width: 768px) {
    dialog {
      inset: 0;
      margin: auto;
      border-radius: var(--radius-surface);
    }
  }
</style>
