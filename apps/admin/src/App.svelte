<script lang="ts">
  /**
   * Fluent Admin: responsive, mobile-first, online-only.
   * Allowlist and roles, sign-in codes (admin-relay mode), learner submissions, the published catalog
   * publication history with rollback, and usage statistics. Learner progress is never visible here:
   * it stays on devices.
   */
  import type { MeResponse, PublicationView, SubmissionView, SupportReport, UserView } from '@fluent/shared/api';
  import type { CatalogShard, CardRecord, AudioIndexShard } from '@fluent/shared/catalog';
  import type { ReleaseManifest } from '@fluent/shared/release';
  import { api, ApiFailure } from './api.ts';
  import { formatDate as fmt } from './format.ts';
  import Usage from './Usage.svelte';

  type Tab = 'overview' | 'usage' | 'users' | 'submissions' | 'catalog' | 'releases';
  const TABS: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'usage', label: 'Usage' },
    { id: 'users', label: 'People' },
    { id: 'submissions', label: 'Submissions' },
    { id: 'catalog', label: 'Catalog' },
    { id: 'releases', label: 'Releases' }
  ];

  let me = $state<MeResponse['user'] | null>(null);
  let checking = $state(true);
  let tab = $state<Tab>((location.hash.slice(1) as Tab) || 'overview');
  let notice = $state('');
  let error = $state('');

  // Sign-in
  let email = $state('');
  let code = $state('');
  let step = $state<'email' | 'code'>('email');
  let busy = $state(false);

  // Data
  let overview = $state<{ users: Record<string, number>; submissionsWithEditor: number; publication: { generation: number; release_id: string; published_at: number } | null; otpDelivery: string } | null>(null);
  let support = $state<SupportReport | null>(null);
  let users = $state<UserView[]>([]);
  let codes = $state<{ email: string; code: string; expiresAt: number }[]>([]);
  let submissions = $state<SubmissionView[]>([]);
  let submissionFilter = $state('with_editor');
  let publications = $state<PublicationView[]>([]);
  let catalog = $state<CardRecord[]>([]);
  let categories = $state<string[]>([]);
  let audio = $state<AudioIndexShard['clips']>({});
  let manifest = $state<ReleaseManifest | null>(null);
  let query = $state('');
  let selected = $state<CardRecord | null>(null);
  let inviteEmail = $state('');
  let inviteRole = $state<'learner' | 'admin'>('learner');


  function fail(err: unknown) {
    error = err instanceof ApiFailure ? err.message : 'Something went wrong.';
    if (err instanceof ApiFailure && err.status === 401) me = null;
  }

  function flash(text: string) {
    notice = text;
    setTimeout(() => notice === text && (notice = ''), 3500);
  }

  async function init() {
    try {
      const res = await api<MeResponse>('/api/v1/me');
      me = res.user;
    } catch {
      me = null;
    } finally {
      checking = false;
    }
  }

  async function requestCode(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      await api('/api/v1/auth/request', { body: { email } });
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
    error = '';
    try {
      const res = await api<MeResponse>('/api/v1/auth/verify', { body: { email, code } });
      me = res.user;
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }

  async function signOut() {
    await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
    me = null;
    step = 'email';
    code = '';
  }

  async function load(t: Tab) {
    error = '';
    try {
      if (t === 'overview') [overview, support] = await Promise.all([api<typeof overview>('/api/v1/admin/overview'), api<SupportReport>('/api/v1/admin/support')]);
      if (t === 'users') {
        users = (await api<{ users: UserView[] }>('/api/v1/admin/users')).users;
        codes = (await api<{ codes: typeof codes }>('/api/v1/admin/sign-in-codes')).codes;
      }
      if (t === 'submissions') submissions = (await api<{ submissions: SubmissionView[] }>(`/api/v1/admin/submissions?status=${submissionFilter}`)).submissions;
      if (t === 'releases') publications = (await api<{ publications: PublicationView[] }>('/api/v1/admin/publications')).publications;
      if (t === 'catalog' && !catalog.length) await loadCatalog();
    } catch (err) {
      fail(err);
    }
  }

  async function loadCatalog() {
    const html = await (await fetch('/', { credentials: 'same-origin', headers: { Accept: 'text/html' } })).text();
    const url = /name="fluent-release-manifest" content="([^"]+)"/.exec(html)?.[1];
    if (!url) throw new ApiFailure(404, 'NO_RELEASE', 'No release is published yet.');
    manifest = (await (await fetch(url, { credentials: 'same-origin' })).json()) as ReleaseManifest;
    const [cat, aud] = await Promise.all([
      fetch(manifest.content.catalog, { credentials: 'same-origin' }).then((r) => r.json() as Promise<CatalogShard>),
      fetch(manifest.content.audioIndex, { credentials: 'same-origin' }).then((r) => r.json() as Promise<AudioIndexShard>)
    ]);
    catalog = cat.cards;
    categories = cat.categories;
    audio = aud.clips;
  }

  const money = (amount: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);

  async function invite(e: SubmitEvent) {
    e.preventDefault();
    try {
      await api('/api/v1/admin/users', { body: { email: inviteEmail, role: inviteRole } });
      flash(`${inviteEmail} can now sign in.`);
      inviteEmail = '';
      await load('users');
    } catch (err) {
      fail(err);
    }
  }

  async function updateUser(u: UserView, patch: { role?: string; status?: string }) {
    try {
      await api(`/api/v1/admin/users/${u.id}`, { method: 'PATCH', body: patch });
      await load('users');
    } catch (err) {
      fail(err);
    }
  }

  async function resolve(s: SubmissionView, status: 'accepted' | 'rejected') {
    try {
      await api(`/api/v1/admin/submissions/${s.id}/resolve`, { body: { status } });
      flash(`“${s.term}” marked ${status}.`);
      await load('submissions');
    } catch (err) {
      fail(err);
    }
  }

  async function republish(p: PublicationView) {
    if (!confirm(`Republish generation ${p.generation} as the live release?`)) return;
    try {
      const res = await api<{ generation: number }>(`/api/v1/admin/publications/${p.generation}/republish`, { method: 'POST' });
      flash(`Generation ${res.generation} is now live.`);
      await load('releases');
    } catch (err) {
      fail(err);
    }
  }

  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    const list = q ? catalog.filter((c) => c.t.toLowerCase().includes(q) || c.m.toLowerCase().includes(q) || c.i === q) : catalog;
    return list.slice(0, 200);
  });
  const audioCount = $derived(Object.values(audio).reduce((n, c) => n + Object.keys(c).length, 0));

  $effect(() => {
    void init();
  });

  $effect(() => {
    if (me?.role === 'admin') {
      history.replaceState(null, '', `#${tab}`);
      void load(tab);
    }
  });
</script>

{#if checking}
  <div class="center muted">Loading…</div>
{:else if !me}
  <main class="signin">
    <h1 class="brand"><img src="./icon.svg" alt="" width="40" height="40" /> Fluent Admin</h1>
    {#if step === 'email'}
      <form onsubmit={requestCode} class="card">
        <h2>Sign in</h2>
        <p class="muted">We’ll send a one-time code to an administrator address.</p>
        <label>Email address <input type="email" autocomplete="email" required bind:value={email} /></label>
        <button class="primary" disabled={busy}>Send code</button>
      </form>
    {:else}
      <form onsubmit={verify} class="card">
        <h2>Check your email</h2>
        <p class="muted">Enter the 6-digit code sent to <strong>{email}</strong>.</p>
        <label>Code <input inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern={"[0-9]{6}"} required bind:value={code} /></label>
        <button class="primary" disabled={busy}>Sign in</button>
        <button type="button" class="link" onclick={() => (step = 'email')}>Change email</button>
      </form>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </main>
{:else if me.role !== 'admin'}
  <main class="signin">
    <div class="card">
      <h2>Administrator access required</h2>
      <p class="muted">{me.email} is a learner account. Open Fluent at <a href="/">the learner app</a>.</p>
      <button class="secondary" onclick={signOut}>Sign out</button>
    </div>
  </main>
{:else}
  <div class="shell">
    <header class="top">
      <span class="brand small"><img src="./icon.svg" alt="" width="28" height="28" /> Admin</span>
      <span class="who muted">{me.email}</span>
      <button class="link" onclick={signOut}>Sign out</button>
    </header>
    <nav class="tabs" aria-label="Sections">
      {#each TABS as t (t.id)}
        <button class:active={tab === t.id} aria-current={tab === t.id ? 'page' : undefined} onclick={() => (tab = t.id)}>{t.label}</button>
      {/each}
    </nav>
    <main class="content">
      {#if notice}<p class="notice" role="status">{notice}</p>{/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}

      {#if tab === 'overview' && overview}
        <section class="grid">
          <div class="card stat"><span class="muted">Active learners</span><strong>{overview.users.active ?? 0}</strong></div>
          <div class="card stat"><span class="muted">Invited</span><strong>{overview.users.invited ?? 0}</strong></div>
          <div class="card stat"><span class="muted">With editor</span><strong>{overview.submissionsWithEditor}</strong></div>
          <div class="card stat"><span class="muted">Live generation</span><strong>{overview.publication?.generation ?? '–'}</strong></div>
        </section>
        <div class="card">
          <h2>Sign-in delivery</h2>
          {#if overview.otpDelivery === 'email'}
            <p class="muted">Codes are emailed through Cloudflare Email Service.</p>
          {:else}
            <p class="muted">No sending domain is configured yet. Learners’ codes appear under People so you can pass them on. Add a domain to Cloudflare and switch delivery to email when ready.</p>
          {/if}
          <p class="muted">Learning history never reaches this console. Progress stays on each learner’s device.</p>
        </div>
        {#if support}
          <div class="card">
            <h2>Support on Ko-fi</h2>
            {#if !support.configured}
              <p class="muted">Not connected. On Ko-fi, open More › API › Webhooks, set the URL to <code>{location.origin}/api/v1/webhooks/ko-fi</code>, copy the verification token, then run <code>npm run setup:cloudflare -- --kofi-token &lt;token&gt;</code>.</p>
            {:else if !support.allTime.length}
              <p class="muted">Connected. No tips yet.</p>
            {:else}
              <ul class="list">
                {#each support.allTime as total (total.currency)}
                  {@const recent = support.last30Days.find((r) => r.currency === total.currency)}
                  <li><span class="grow"><strong>{money(total.amount, total.currency)}</strong> from {total.count} {total.count === 1 ? 'payment' : 'payments'}</span><span class="muted">{recent ? `${money(recent.amount, recent.currency)} in the last 30 days` : 'none in the last 30 days'}</span></li>
                {/each}
              </ul>
              <h3 class="sub">Latest</h3>
              <ul class="list">
                {#each support.recent as p (p.paidAt + p.name)}
                  <li>
                    <span class="grow"><strong>{p.name}</strong> · {money(Number(p.amount), p.currency)}{p.tier ? ` · ${p.tier}` : ''}{p.type !== 'Donation' ? ` · ${p.type}` : ''}{#if p.message}<br /><span class="muted">“{p.message}”</span>{/if}</span>
                    <span class="muted">{fmt(p.paidAt)}</span>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {/if}
      {/if}

      {#if tab === 'usage'}<Usage />{/if}

      {#if tab === 'users'}
        <form class="card row-form" onsubmit={invite}>
          <h2>Invite someone</h2>
          <input type="email" placeholder="name@example.com" required bind:value={inviteEmail} aria-label="Email address" />
          <select bind:value={inviteRole} aria-label="Role">
            <option value="learner">Learner</option>
            <option value="admin">Administrator</option>
          </select>
          <button class="primary">Invite</button>
        </form>
        {#if codes.length}
          <div class="card">
            <h2>Pending sign-in codes</h2>
            <ul class="list">
              {#each codes as c (c.email + c.code)}
                <li><span>{c.email}</span><code class="code">{c.code}</code><span class="muted">until {fmt(c.expiresAt)}</span></li>
              {/each}
            </ul>
          </div>
        {/if}
        <div class="card">
          <h2>People</h2>
          <ul class="list">
            {#each users as u (u.id)}
              <li>
                <span class="grow"><strong>{u.email}</strong><br /><span class="muted">{u.role} · {u.status} · last seen {fmt(u.lastSeenAt)}</span></span>
                {#if u.id !== me.id}
                  {#if u.status === 'revoked'}
                    <button class="secondary" onclick={() => updateUser(u, { status: 'invited' })}>Restore</button>
                  {:else}
                    <button class="secondary" onclick={() => updateUser(u, { role: u.role === 'admin' ? 'learner' : 'admin' })}>{u.role === 'admin' ? 'Make learner' : 'Make admin'}</button>
                    <button class="danger" onclick={() => updateUser(u, { status: 'revoked' })}>Revoke</button>
                  {/if}
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      {#if tab === 'submissions'}
        <div class="card">
          <div class="head-row">
            <h2>Learner submissions</h2>
            <select bind:value={submissionFilter} onchange={() => load('submissions')} aria-label="Status">
              <option value="with_editor">With editor</option>
              <option value="accepted">Accepted</option>
              <option value="rejected">Rejected</option>
              <option value="all">All</option>
            </select>
          </div>
          {#if !submissions.length}<p class="muted">Nothing here.</p>{/if}
          <ul class="list">
            {#each submissions as s (s.id)}
              <li>
                <span class="grow"><strong lang="en">{s.term}</strong><br /><span class="muted">{s.meaning || 'No meaning given'} · {s.email} · {fmt(s.createdAt)}</span></span>
                {#if s.status === 'with_editor'}
                  <button class="secondary" onclick={() => resolve(s, 'accepted')}>Accept</button>
                  <button class="danger" onclick={() => resolve(s, 'rejected')}>Reject</button>
                {:else}<span class="pill">{s.status}</span>{/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      {#if tab === 'catalog'}
        <div class="card">
          <div class="head-row">
            <h2>Published catalog</h2>
            <span class="muted">{catalog.length} cards · {audioCount} audio clips{manifest ? ` · release ${manifest.releaseId}` : ''}</span>
          </div>
          <input type="search" placeholder="Search terms, meanings or IDs" bind:value={query} aria-label="Search catalog" />
          <ul class="list">
            {#each filtered as c (c.i)}
              <li>
                <button class="entry" onclick={() => (selected = c)}>
                  <strong lang="en">{c.t}</strong>
                  <span class="muted">{c.m}</span>
                </button>
                <span class="pill">{audio[c.i] ? `${Object.keys(audio[c.i] ?? {}).length}/3 audio` : 'no audio'}</span>
              </li>
            {/each}
          </ul>
          {#if catalog.length > filtered.length}<p class="muted">Showing the first 200 matches.</p>{/if}
          <p class="muted">The catalog is edited in <code>content/catalog/candidates-v8.1.0.csv</code> and published with <code>npm run deploy</code>.</p>
        </div>
        {#if selected}
          <div class="card detail">
            <div class="head-row"><h2 lang="en">{selected.t}</h2><button class="link" onclick={() => (selected = null)}>Close</button></div>
            <p>{selected.m}</p>
            <p class="muted" lang="en">{selected.x}</p>
            {#if selected.n}<p class="muted">Note: {selected.n}</p>{/if}
            <p class="muted">{categories[selected.c]} · priority {selected.p} · tier {selected.r === 1 ? 'C1/C2 core' : 'everyday'} · <code>{selected.i}</code></p>
            {#if selected.u}<p class="muted">US IPA /{selected.u}/</p>{/if}
          </div>
        {/if}
      {/if}

      {#if tab === 'releases'}
        <div class="card">
          <h2>Publication history</h2>
          <p class="muted">The live learner release is the highest generation. Republishing an earlier one creates a new generation with the same content, so installed apps never move backwards.</p>
          <ul class="list">
            {#each publications as p (p.generation)}
              <li>
                <span class="grow"><strong>Generation {p.generation}</strong>{#if p.current} <span class="pill live">live</span>{/if}<br /><span class="muted">release {p.releaseId} · {fmt(p.publishedAt)} · {p.publishedBy}{p.note ? ` · ${p.note}` : ''}</span></span>
                {#if !p.current}<button class="secondary" onclick={() => republish(p)}>Republish</button>{/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </main>
  </div>
{/if}
