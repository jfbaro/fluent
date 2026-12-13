<script lang="ts">
  /**
   * Fluent Admin: responsive, mobile-first, online-only.
   * People (sign-up, invitations, roles, blocking), sign-in protection, sign-in codes (admin-relay mode),
   * learner submissions, the published catalog, publication history with rollback, and usage statistics.
   * Learner progress is never visible here: it stays on devices.
   */
  import {
    SECURITY_EVENTS,
    type GoogleHandoff,
    type GoogleStart,
    type MeResponse,
    type PublicationView,
    type SecurityEvent,
    type SecurityReport,
    type SignInOptions,
    type SignUpChoice,
    type SubmissionView,
    type SupportReport,
    type UserView
  } from '@fluent/shared/api';
  import { humanCheck, type HumanCheck } from '@fluent/shared/human-check';
  import { beginHandoff, clearHandoff, pendingHandoff } from '@fluent/shared/google-sign-in';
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
  /** The admin takes only sessions signed in with Google, or email codes in the break-glass window (decision 0022) */
  let access = $state(false);
  const needsSignIn = $derived(!me || (me.role === 'admin' && !access));
  let checking = $state(true);
  let tab = $state<Tab>((location.hash.slice(1) as Tab) || 'overview');
  let notice = $state('');
  let error = $state('');

  // Sign-in
  let email = $state('');
  let code = $state('');
  let step = $state<'email' | 'code'>('email');
  let busy = $state(false);
  let signInOptions = $state<SignInOptions | null>(null);
  let checkBox: HTMLDivElement | undefined = $state();
  let check: HumanCheck | null = null;

  // Data
  let overview = $state<{
    users: Record<string, number>;
    submissionsWithEditor: number;
    publication: { generation: number; release_id: string; published_at: number } | null;
    otpDelivery: string;
  } | null>(null);
  let support = $state<SupportReport | null>(null);
  let security = $state<SecurityReport | null>(null);
  let capInput = $state('');
  let users = $state<UserView[]>([]);
  let peopleQuery = $state('');
  let peopleFilter = $state<'all' | 'new' | 'blocked'>('all');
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
    if (err instanceof ApiFailure && err.code === 'ADMIN_NEEDS_GOOGLE') access = false;
  }

  function flash(text: string) {
    notice = text;
    setTimeout(() => notice === text && (notice = ''), 3500);
  }

  async function init() {
    try {
      const res = await api<MeResponse>('/api/v1/me');
      me = res.user;
      access = !!res.adminAccess;
    } catch {
      me = null;
      access = false;
    }
    if (needsSignIn) {
      const user = await finishGoogle();
      if (user) {
        me = user;
        access = user.role === 'admin';
      }
    }
    checking = false;
  }

  /** Sign in with Google (decision 0022): leave for Google's account chooser; it sends the admin back here */
  async function startGoogle() {
    busy = true;
    error = '';
    try {
      const body: GoogleHandoff = { handoff: beginHandoff('admin'), returnTo: 'admin' };
      location.assign((await api<GoogleStart>('/api/v1/auth/google/start', { body })).url);
    } catch (err) {
      fail(err);
      busy = false;
    }
  }

  /** Collects the session of a Google sign-in this page started, back from Google */
  async function finishGoogle(): Promise<MeResponse['user'] | null> {
    const handoff = pendingHandoff('admin');
    if (!handoff) return null;
    history.replaceState(null, '', location.pathname + location.hash);
    for (let n = 0; n < 20; n++) {
      try {
        const res = await api<MeResponse | { pending: true }>('/api/v1/auth/google/collect', { body: { handoff } });
        if (!('pending' in res)) {
          clearHandoff('admin');
          return res.user;
        }
      } catch (err) {
        clearHandoff('admin');
        fail(err);
        return null;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    clearHandoff('admin');
    return null;
  }

  async function requestCode(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      const token = signInOptions?.humanCheck ? await check?.token() : undefined;
      if (token === null)
        throw new ApiFailure(
          403,
          'HUMAN_CHECK_FAILED',
          'The human check could not run. Check your connection and try again.'
        );
      await api('/api/v1/auth/request', { body: token ? { email, humanCheck: token } : { email } });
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
      await api<MeResponse>('/api/v1/auth/verify', { body: { email, code } });
      await init();
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }

  async function signOut() {
    await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
    me = null;
    access = false;
    step = 'email';
    code = '';
  }

  async function load(t: Tab) {
    error = '';
    try {
      if (t === 'overview') {
        [overview, support, security] = await Promise.all([
          api<typeof overview>('/api/v1/admin/overview'),
          api<SupportReport>('/api/v1/admin/support'),
          api<SecurityReport>('/api/v1/admin/security')
        ]);
        capInput = String(security?.dailyCap ?? '');
      }
      if (t === 'users') {
        users = (await api<{ users: UserView[] }>('/api/v1/admin/users')).users;
        codes = (await api<{ codes: typeof codes }>('/api/v1/admin/sign-in-codes')).codes;
      }
      if (t === 'submissions')
        submissions = (
          await api<{ submissions: SubmissionView[] }>(`/api/v1/admin/submissions?status=${submissionFilter}`)
        ).submissions;
      if (t === 'releases')
        publications = (await api<{ publications: PublicationView[] }>('/api/v1/admin/publications')).publications;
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
      fetch(manifest.content.audioIndex, { credentials: 'same-origin' }).then(
        (r) => r.json() as Promise<AudioIndexShard>
      )
    ]);
    catalog = cat.cards;
    categories = cat.categories;
    audio = aud.clips;
  }

  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);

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
    if (
      patch.status === 'blocked' &&
      !confirm(`Block ${u.email}? Their sessions end now and the address gets no more sign-in codes.`)
    )
      return;
    try {
      await api(`/api/v1/admin/users/${u.id}`, { method: 'PATCH', body: patch });
      await load('users');
    } catch (err) {
      fail(err);
    }
  }

  async function saveSettings(patch: { signUp?: SignUpChoice; dailyCap?: number }, done: string) {
    try {
      await api('/api/v1/admin/settings', { method: 'PATCH', body: patch });
      flash(done);
      await load('overview');
    } catch (err) {
      fail(err);
    }
  }

  /** What the sign-up switch means right now */
  function signUpSummary(r: SecurityReport): string {
    if (r.signUp === 'paused')
      return 'New people are told, kindly, to try again later. Everyone with an account, and anyone you add under People, signs in and studies as usual.';
    if (r.signUpInForce === 'invite')
      return `${r.google ? 'Anyone can create an account with Google. ' : ''}Email codes are relayed through this console, so only people you add under People get one until email delivery is on.`;
    return `Anyone can create an account with ${r.google ? 'Google or ' : ''}a code sent to their address. Block someone under People.`;
  }

  /** When the switch last changed, and by whom */
  function signUpChange(r: SecurityReport): string {
    const by = r.signUpChangedBy ? ` by ${r.signUpChangedBy}` : '';
    return `${r.signUp === 'paused' ? 'Paused' : 'Opened'} ${fmt(r.signUpChangedAt)}${by}.`;
  }

  /** The red button (decision 0045): pauses or resumes sign-up after a confirmation that says what changes */
  function switchSignUp(to: SignUpChoice) {
    const question =
      to === 'paused'
        ? 'Pause sign-ups?\n\nNew people who try to sign up are told to try again later. Everyone with an account keeps signing in and studying.'
        : 'Resume sign-ups?\n\nAnyone can create an account again.';
    if (!confirm(question)) return;
    void saveSettings({ signUp: to }, to === 'paused' ? 'Sign-ups are paused.' : 'Sign-ups are open again.');
  }

  function saveCap(e: SubmitEvent) {
    e.preventDefault();
    const cap = Number(capInput);
    if (!Number.isInteger(cap) || cap < 0) {
      error = 'The daily cap is a whole number, 0 or more.';
      return;
    }
    void saveSettings({ dailyCap: cap }, `Daily cap set to ${cap}.`);
  }

  const EVENT_LABELS: Record<SecurityEvent, string> = {
    'code.sentExisting': 'Codes to existing accounts',
    'code.sentNew': 'Codes to new addresses',
    'account.created': 'New accounts',
    'code.refusedByCheck': 'Stopped by the human check',
    'code.browserLimit': 'Browsers that tried a third address',
    'code.limited': 'Slowed by limits',
    'code.newAddressCapReached': 'New addresses over the daily cap',
    'code.signUpPaused': 'New addresses while paused',
    'code.invitationOnly': 'New addresses while invite only',
    'code.blockedAccount': 'Blocked addresses asking for codes',
    'verify.wrongCode': 'Wrong codes entered',
    'email.failed': 'Emails that failed to send',
    'google.signedIn': 'Google sign-ins',
    'google.cancelled': 'Google sign-ins cancelled',
    'google.unverified': 'Google accounts without a confirmed address',
    'google.signUpClosed': 'New Google accounts while sign-ups are paused',
    'google.blocked': 'Blocked accounts trying Google',
    'google.failed': 'Google sign-ins that failed'
  };
  const WEEK_MS = 7 * 86_400_000;

  const people = $derived.by(() => {
    const q = peopleQuery.trim().toLowerCase();
    const since = Date.now() - WEEK_MS;
    return users.filter(
      (u) =>
        (!q || u.email.includes(q)) &&
        (peopleFilter === 'all' || (peopleFilter === 'blocked' ? u.status === 'blocked' : u.createdAt >= since))
    );
  });

  $effect(() => {
    if (!needsSignIn || checking || step !== 'email') return;
    void api<SignInOptions>('/api/v1/auth/options')
      .then((o) => (signInOptions = o))
      .catch(() => undefined);
  });

  $effect(() => {
    const key = signInOptions?.humanCheck?.siteKey;
    if (!checkBox || !key || check) return;
    check = humanCheck(checkBox, key);
    return () => {
      check?.dispose();
      check = null;
    };
  });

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
      const res = await api<{ generation: number }>(`/api/v1/admin/publications/${p.generation}/republish`, {
        method: 'POST'
      });
      flash(`Generation ${res.generation} is now live.`);
      await load('releases');
    } catch (err) {
      fail(err);
    }
  }

  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? catalog.filter((c) => c.t.toLowerCase().includes(q) || c.m.toLowerCase().includes(q) || c.i === q)
      : catalog;
    return list.slice(0, 200);
  });
  const audioCount = $derived(Object.values(audio).reduce((n, c) => n + Object.keys(c).length, 0));

  $effect(() => {
    void init();
  });

  $effect(() => {
    if (me?.role === 'admin' && access) {
      history.replaceState(null, '', `#${tab}`);
      void load(tab);
    }
  });
</script>

{#if checking}
  <div class="center muted">Loading…</div>
{:else if !me || (me.role === 'admin' && !access)}
  <main class="signin">
    <h1 class="brand"><img src="./icon.svg" alt="" width="40" height="40" /> Fluent Admin</h1>
    {#if step === 'email'}
      <div class="card">
        <h2>Sign in</h2>
        {#if me}<p class="muted">The admin takes Google sign-in only. Continue with Google as {me.email}.</p>{/if}
        <button type="button" class="primary" disabled={busy} onclick={startGoogle}>Continue with Google</button>
      </div>
      {#if signInOptions?.adminCodes}
        <form onsubmit={requestCode} class="card">
          <h2>Break-glass sign-in</h2>
          <p class="muted">Email codes are open for the admin for a short time. Get the code on the Mac.</p>
          <label>Email address <input type="email" autocomplete="email" required bind:value={email} /></label>
          <div bind:this={checkBox}></div>
          <button class="primary" disabled={busy}>Send code</button>
        </form>
      {/if}
    {:else}
      <form onsubmit={verify} class="card">
        <h2>Check your email</h2>
        <p class="muted">Enter the 6-digit code sent to <strong>{email}</strong>.</p>
        <label>
          Code <input
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            pattern={'[0-9]{6}'}
            required
            bind:value={code}
          />
        </label>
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
        <button
          class:active={tab === t.id}
          aria-current={tab === t.id ? 'page' : undefined}
          onclick={() => (tab = t.id)}
        >
          {t.label}
        </button>
      {/each}
    </nav>
    <main class="content">
      {#if notice}<p class="notice" role="status">{notice}</p>{/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}

      {#if tab === 'overview' && overview}
        {#if security}
          {@const paused = security.signUp === 'paused'}
          <section class="card sign-ups" class:paused aria-labelledby="sign-ups-title">
            <h2 id="sign-ups-title">Sign-ups</h2>
            <p class="sign-ups-state"><span class="dot" aria-hidden="true"></span>{paused ? 'Paused' : 'Open'}</p>
            <p class="muted">{signUpSummary(security)}</p>
            {#if security.signUpChangedAt}<p class="muted">{signUpChange(security)}</p>{/if}
            {#if paused}
              <button class="primary" onclick={() => switchSignUp('open')}>Resume sign-ups</button>
            {:else}
              <button class="red-button" onclick={() => switchSignUp('paused')}>Pause sign-ups</button>
            {/if}
          </section>
        {/if}
        <section class="grid">
          <div class="card stat">
            <span class="muted">Active learners</span><strong>{overview.users.active ?? 0}</strong>
          </div>
          <div class="card stat"><span class="muted">Invited</span><strong>{overview.users.invited ?? 0}</strong></div>
          <div class="card stat"><span class="muted">Blocked</span><strong>{overview.users.blocked ?? 0}</strong></div>
          <div class="card stat">
            <span class="muted">With editor</span><strong>{overview.submissionsWithEditor}</strong>
          </div>
          <div class="card stat">
            <span class="muted">Live generation</span><strong>{overview.publication?.generation ?? '–'}</strong>
          </div>
        </section>
        <div class="card">
          <h2>Sign-in delivery</h2>
          {#if overview.otpDelivery === 'email'}
            <p class="muted">Codes are emailed through Cloudflare Email Service.</p>
          {:else}
            <p class="muted">
              No sending domain is configured yet. Learners’ codes appear under People so you can pass them on. Add a
              domain to Cloudflare and switch delivery to email when ready.
            </p>
          {/if}
          <p class="muted">Learning history never reaches this console. Progress stays on each learner’s device.</p>
        </div>
        {#if security}
          <div class="card">
            <h2>Sign-in protection</h2>
            <form class="row-form inline" onsubmit={saveCap}>
              <label>
                Daily cap on codes to new addresses <input
                  type="number"
                  min="0"
                  max="100000"
                  step="1"
                  inputmode="numeric"
                  bind:value={capInput}
                />
              </label>
              <button class="secondary">Save</button>
            </form>
            <p class="muted">
              Today (UTC): {security.newAddressCodesToday} of {security.dailyCap}. When the cap is reached, new
              addresses wait until midnight UTC{security.delivery === 'email' ? ' and you get one email' : ''}; existing
              accounts are not affected.
            </p>
            <p class="muted">
              Human check: {security.humanCheck
                ? 'on (Cloudflare Turnstile)'
                : 'off. Add a Turnstile widget and run setup with --turnstile-site-key and --turnstile-secret.'}
            </p>
            {#if security.days.length}
              <!-- A table that scrolls sideways must be reachable by keyboard (WCAG 2.1.1) -->
              <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
              <div class="table-wrap" tabindex="0" role="region" aria-label="Sign-in activity by day">
                <table class="table">
                  <thead>
                    <tr>
                      <th scope="col">Day (UTC)</th>{#each SECURITY_EVENTS as e (e)}<th scope="col">
                          {EVENT_LABELS[e]}
                        </th>{/each}
                    </tr>
                  </thead>
                  <tbody>
                    {#each security.days as d (d.day)}
                      <tr>
                        <th scope="row">{d.day}</th>{#each SECURITY_EVENTS as e (e)}<td>{d.events[e] ?? 0}</td>{/each}
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            {:else}<p class="muted">No sign-in activity in the last 14 days.</p>{/if}
          </div>
        {/if}
        {#if support}
          <div class="card">
            <h2>Support on Ko-fi</h2>
            {#if !support.configured}
              <p class="muted">
                Not connected. On Ko-fi, open More › API › Webhooks, set the URL to <code>
                  {location.origin}/api/v1/webhooks/ko-fi
                </code>, copy the verification token, then run
                <code>npm run setup:cloudflare -- --kofi-token &lt;token&gt;</code>.
              </p>
            {:else if !support.allTime.length}
              <p class="muted">Connected. No tips yet.</p>
            {:else}
              <ul class="list">
                {#each support.allTime as total (total.currency)}
                  {@const recent = support.last30Days.find((r) => r.currency === total.currency)}
                  <li>
                    <span class="grow">
                      <strong>{money(total.amount, total.currency)}</strong> from {total.count}
                      {total.count === 1 ? 'payment' : 'payments'}
                    </span><span class="muted">
                      {recent
                        ? `${money(recent.amount, recent.currency)} in the last 30 days`
                        : 'none in the last 30 days'}
                    </span>
                  </li>
                {/each}
              </ul>
              <h3 class="sub">Latest</h3>
              <ul class="list">
                {#each support.recent as p (p.paidAt + p.name)}
                  <li>
                    <span class="grow">
                      <strong>{p.name}</strong> · {money(Number(p.amount), p.currency)}{p.tier
                        ? ` · ${p.tier}`
                        : ''}{p.type !== 'Donation' ? ` · ${p.type}` : ''}{#if p.message}<br /><span class="muted">
                          “{p.message}”
                        </span>{/if}
                    </span>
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
          <input
            type="email"
            placeholder="name@example.com"
            required
            bind:value={inviteEmail}
            aria-label="Email address"
          />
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
                <li>
                  <span>{c.email}</span><code class="code">{c.code}</code><span class="muted">
                    until {fmt(c.expiresAt)}
                  </span>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
        <div class="card">
          <div class="head-row">
            <h2>People</h2>
            <select bind:value={peopleFilter} aria-label="Show">
              <option value="all">Everyone</option>
              <option value="new">Joined this week</option>
              <option value="blocked">Blocked</option>
            </select>
          </div>
          <input
            type="search"
            class="search"
            placeholder="Search by email"
            bind:value={peopleQuery}
            aria-label="Search people"
          />
          {#if !people.length}<p class="muted">Nobody here.</p>{/if}
          <ul class="list">
            {#each people as u (u.id)}
              <li>
                <span class="grow">
                  <strong>{u.email}</strong><br /><span class="muted">
                    {u.role === 'admin' ? 'Administrator' : 'Learner'} · {u.status === 'blocked'
                      ? 'Blocked'
                      : u.status === 'invited'
                        ? 'Invited'
                        : 'Active'} · joined {fmt(u.createdAt)}{u.country ? ` · ${u.country}` : ''} · last seen {fmt(
                      u.lastSeenAt
                    )}
                  </span>
                </span>
                {#if u.id !== me.id}
                  {#if u.status === 'blocked'}
                    <button class="secondary" onclick={() => updateUser(u, { status: 'active' })}>Unblock</button>
                  {:else}
                    <button
                      class="secondary"
                      onclick={() => updateUser(u, { role: u.role === 'admin' ? 'learner' : 'admin' })}
                    >
                      {u.role === 'admin' ? 'Make learner' : 'Make admin'}
                    </button>
                    <button class="danger" onclick={() => updateUser(u, { status: 'blocked' })}>Block</button>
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
                <span class="grow">
                  <strong lang="en">{s.term}</strong><br /><span class="muted">
                    {s.meaning || 'No meaning given'} · {s.email} · {fmt(s.createdAt)}
                  </span>
                </span>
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
            <span class="muted">
              {catalog.length} cards · {audioCount} audio clips{manifest ? ` · release ${manifest.releaseId}` : ''}
            </span>
          </div>
          <input
            type="search"
            placeholder="Search terms, meanings or IDs"
            bind:value={query}
            aria-label="Search catalog"
          />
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
          <p class="muted">
            The catalog is edited in <code>content/catalog/candidates-v8.1.0.csv</code> and published with
            <code>npm run deploy</code>.
          </p>
        </div>
        {#if selected}
          <div class="card detail">
            <div class="head-row">
              <h2 lang="en">{selected.t}</h2>
              <button class="link" onclick={() => (selected = null)}>Close</button>
            </div>
            <p>{selected.m}</p>
            <p class="muted" lang="en">{selected.x}</p>
            {#if selected.n}<p class="muted">Note: {selected.n}</p>{/if}
            <p class="muted">
              {categories[selected.c]} · priority {selected.p} · tier {selected.r === 1 ? 'C1/C2 core' : 'everyday'} ·
              <code>{selected.i}</code>
            </p>
            {#if selected.u}<p class="muted">US IPA /{selected.u}/</p>{/if}
          </div>
        {/if}
      {/if}

      {#if tab === 'releases'}
        <div class="card">
          <h2>Publication history</h2>
          <p class="muted">
            The live learner release is the highest generation. Republishing an earlier one creates a new generation
            with the same content, so installed apps never move backwards.
          </p>
          <ul class="list">
            {#each publications as p (p.generation)}
              <li>
                <span class="grow">
                  <strong>Generation {p.generation}</strong>{#if p.current}
                    <span class="pill live">live</span>{/if}<br /><span class="muted">
                    release {p.releaseId} · {fmt(p.publishedAt)} · {p.publishedBy}{p.note ? ` · ${p.note}` : ''}
                  </span>
                </span>
                {#if !p.current}<button class="secondary" onclick={() => republish(p)}>Republish</button>{/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </main>
  </div>
{/if}
