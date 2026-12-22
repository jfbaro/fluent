<script lang="ts">
  /**
   * Overview: the red button that pauses sign-ups (decision 0045), counts of people, submissions and the live
   * release, sign-in protection with the last 14 days of sign-in activity (decision 0014), and Ko-fi tips (0013).
   */
  import { issues as traffic } from '../lib/strings.ts';
  import type { LoadMode } from '@fluent/shared/api';
  import InvitationRules from '../components/InvitationRules.svelte';
  import { invitations as text } from '../lib/invitation-copy.ts';
  import { utcDay } from '@fluent/shared/time';
  import type { SecurityReport, SignUpChoice, SupportReport } from '@fluent/shared/api';
  import { fitText } from '@fluent/shared/fit-text';
  import { joinMeta } from '@fluent/shared/typeset';
  import Figures from '../components/Figures.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import LoadingRows from '../components/LoadingRows.svelte';
  import Panel from '../components/Panel.svelte';
  import ScrollTable from '../components/ScrollTable.svelte';
  import { api } from '../lib/api.ts';
  import { flash, showError } from '../lib/feedback.svelte.ts';
  import { formatCount, formatDate, formatDayShort, formatMoney, plural } from '../lib/format.ts';
  import { fail } from '../lib/session.svelte.ts';
  import { readDailyCap, ZERO_CAP_QUESTION } from '../lib/sign-in/daily-cap.ts';
  import { activityTable } from '../lib/sign-in/sign-in-activity.ts';
  import { signUpChange, signUpSummary } from '../lib/sign-in/sign-ups.ts';

  interface OverviewReport {
    users: Record<string, number>;
    submissionsWithEditor: number;
    publication: { generation: number; release_id: string; published_at: number } | null;
    otpDelivery: string;
  }

  let loading = $state(true);
  let overview = $state<OverviewReport | null>(null);
  let support = $state<SupportReport | null>(null);
  let security = $state<SecurityReport | null>(null);
  let paceInput = $state<number>();
  let capInput = $state<string | number | null>('');
  let capField: HTMLInputElement | undefined = $state();

  async function load() {
    loading = true;
    try {
      [overview, support, security] = await Promise.all([
        api<OverviewReport>('/api/v1/admin/overview'),
        api<SupportReport>('/api/v1/admin/support'),
        api<SecurityReport>('/api/v1/admin/security')
      ]);
      paceInput = security.signUpPace;
      capInput = String(security?.dailyCap ?? '');
    } catch (err) {
      fail(err, load);
    } finally {
      loading = false;
    }
  }

  async function saveSettings(
    patch: {
      signUp?: SignUpChoice;
      highLoad?: LoadMode;
      dailyCap?: number;
      signUpPace?: number;
      invitationRules?: import('@fluent/shared/invitations').InvitationRules;
    },
    done: string
  ) {
    try {
      await api('/api/v1/admin/settings', { method: 'PATCH', body: patch });
      flash(done);
      await load();
    } catch (err) {
      fail(err, load);
    }
  }

  /** The red button (decision 0045): pauses or resumes sign-up after a confirmation that says what changes */
  function switchSignUp(to: SignUpChoice) {
    const question =
      to === 'invitations'
        ? text.ask
        : to === 'paused'
          ? 'Pause sign-ups?\n\nNew people who try to sign up are told to try again later. Everyone with an account keeps signing in and studying.'
          : 'Resume sign-ups?\n\nAnyone can create an account again.';
    if (!confirm(question)) return;
    void saveSettings(
      { signUp: to },
      to === 'invitations' ? text.current : to === 'paused' ? 'Sign-ups are paused.' : 'Sign-ups are open again.'
    );
  }

  /** An empty field asks for a number and sends nothing; 0 stops codes to new addresses, so it asks first (0185) */
  function saveCap(e: SubmitEvent) {
    e.preventDefault();
    const typed = readDailyCap(capInput);
    if ('error' in typed) {
      showError(typed.error);
      capField?.focus();
      return;
    }
    if (typed.cap === 0 && !confirm(ZERO_CAP_QUESTION)) return;
    void saveSettings({ dailyCap: typed.cap }, `Daily cap set to ${formatCount(typed.cap)}.`);
  }

  const activity = $derived(security ? activityTable(security) : null);

  $effect(() => {
    void load();
  });
</script>

<PageHeader title="Overview" lead="Who can join, who is here, and how sign-in is holding up." />

{#if overview && security}
  {@const paused = security.signUp === 'paused'}
  <div class="stack">
    <section class="panel sign-ups" class:paused aria-labelledby="sign-ups-title">
      <div class="state">
        <h2 id="sign-ups-title" class="group-title">{text.join}</h2>
        <p class="sign-ups-state" use:fitText={{ min: 0.77, text: security.signUp }}>
          <span class="dot" aria-hidden="true"></span><span class="mode">
            {paused ? text.paused : security.signUp === 'invitations' ? text.mode : text.open}
          </span>
        </p>
        <p class="note">{signUpSummary(security)}</p>
        {#if security.signUpChangedAt}<p class="note">{signUpChange(security)}</p>{/if}
      </div>
      <div class="modes">
        {#if paused}
          <button class="button primary big" onclick={() => switchSignUp('open')}>Resume sign-ups</button>
        {:else}
          <button class="button red" onclick={() => switchSignUp('paused')}>Pause sign-ups</button>
        {/if}
        {#if security.signUp !== 'invitations'}<button class="button" onclick={() => switchSignUp('invitations')}>
            {text.mode}
          </button>{/if}
        {#if security.signUp === 'invitations'}<button class="button" onclick={() => switchSignUp('open')}>
            {text.everyone}
          </button>{/if}
      </div>
      <div class="counts">
        <p class="note totals">
          {text.week}
          <b>
            {security.days
              .filter((row) => row.day >= utcDay(Date.now() - 6 * 86400000))
              .reduce((n, row) => n + (row.events['invitation.used'] ?? 0), 0)}
          </b>
        </p>
        <p class="note totals">{text.waiting} <b>{security.waitingInvitations ?? 0}</b></p>
      </div>
    </section>
    <Figures
      label="At a glance"
      items={[
        { label: 'Active learners', value: formatCount(overview.users.active ?? 0) },
        { label: 'Invited', value: formatCount(overview.users.invited ?? 0) },
        { label: 'Blocked', value: formatCount(overview.users.blocked ?? 0) },
        { label: 'Submissions to review', value: formatCount(overview.submissionsWithEditor) },
        { label: 'Live generation', value: overview.publication?.generation ?? '–' }
      ]}
    />

    {#if security.highLoad}
      <Panel class="load-mode" title={traffic.loadMode} note={traffic.loadRule}>
        <select
          class="field"
          aria-label={traffic.loadMode}
          value={security.highLoad.mode}
          onchange={(e) => void saveSettings({ highLoad: e.currentTarget.value as LoadMode }, traffic.loadSaved)}
        >
          <option value="off">{traffic.off}</option>
          <option value="on">{traffic.on}</option>
          <option value="automatic">{traffic.automatic}</option>
        </select>
        <p class="note" role="status">
          {security.highLoad.active ? traffic.loadOn : traffic.loadOff}
          {security.highLoad.active ? traffic.loadNote : ''}
        </p>
      </Panel>
    {/if}
    {#if security.signUpPace !== undefined}
      <Panel title={traffic.pace} note={traffic.paceNote} class="pace">
        <form
          class="inline-form cap"
          onsubmit={(e) => {
            e.preventDefault();
            if (paceInput !== undefined) void saveSettings({ signUpPace: paceInput }, traffic.paceSaved);
          }}
        >
          <label class="labelled">
            {traffic.minute}
            <input
              class="field"
              required
              type="number"
              min="0"
              max="100000"
              step="1"
              inputmode="numeric"
              bind:value={paceInput}
            />
          </label>
          <button class="button">{traffic.applyPace}</button>
        </form>
      </Panel>
    {/if}
    {#if security.invitationRules}
      {#key security.invitationRules}<InvitationRules
          value={security.invitationRules}
          save={(invitationRules) => saveSettings({ invitationRules }, text.saved)}
        />{/key}
    {/if}
    <Panel title="Sign-in protection">
      <dl class="facts">
        <div>
          <dt>Codes to new addresses today (UTC)</dt>
          <dd>{formatCount(security.newAddressCodesToday)} of {formatCount(security.dailyCap)}</dd>
        </div>
        <div>
          <dt>Human check <span class="meta">Cloudflare Turnstile</span></dt>
          <dd>{security.humanCheck ? 'On' : 'Off'}</dd>
        </div>
        <div>
          <dt>Google sign-in</dt>
          <dd>{security.google ? 'On' : 'Not set up'}</dd>
        </div>
        <div>
          <dt>
            Email codes
            {#if overview.otpDelivery !== 'email'}<span class="meta">You pass them on under People</span>{/if}
          </dt>
          <dd>{overview.otpDelivery === 'email' ? 'Emailed by Resend' : 'Relayed'}</dd>
        </div>
      </dl>
      <form class="inline-form cap" onsubmit={saveCap}>
        <label class="labelled">
          Daily cap on codes to new addresses
          <input
            class="field"
            type="number"
            min="0"
            max="100000"
            step="1"
            inputmode="numeric"
            bind:value={capInput}
            bind:this={capField}
          />
        </label>
        <button class="button">Save</button>
      </form>
      <p class="note">
        When the cap is reached, new addresses wait until midnight UTC. Existing accounts are not affected.
        {#if !security.humanCheck}
          Add a Turnstile widget and run setup with <code>--turnstile-site-key</code> and
          <code>--turnstile-secret</code>
          to turn the human check on.
        {/if}
        {#if overview.otpDelivery !== 'email'}
          No sending domain is configured yet, so learners’ codes appear under People for you to pass on.
        {:else}
          Resend’s free plan sends 100 emails a day for staging and production together, codes to existing accounts
          included, so keep the cap well under that.
        {/if}
        Learning history never reaches this console.
      </p>
    </Panel>

    <Panel
      title="Sign-in activity"
      note={activity?.days.length
        ? `By UTC day, ${formatDayShort(activity.days[0]!.day)} to ${formatDayShort(activity.days.at(-1)!.day)}.`
        : 'The last 14 days, by UTC day.'}
    >
      {#if activity?.groups.length}
        <ScrollTable label="Sign-in activity by day" class="activity" startAtEnd>
          <thead>
            <tr>
              <th scope="col">Event</th>
              {#each activity.days as d (d.day)}
                <th scope="col" class="day">
                  <time datetime={d.day}>
                    <span class="month" class:visually-hidden={!d.monthStarts}>{d.month}</span>
                    {d.date}
                  </time>
                </th>
              {/each}
              <th scope="col" class="num total">Total</th>
            </tr>
          </thead>
          {#each activity.groups as group (group.title)}
            <tbody>
              <tr class="group-row">
                <th scope="rowgroup" colspan={activity.days.length + 2}><span>{group.title}</span></th>
              </tr>
              {#each group.rows as row (row.event)}
                <tr>
                  <th scope="row">{row.label}</th>
                  {#each row.counts as n, i (i)}<td class="day" class:zero={!n}>{n}</td>{/each}
                  <td class="num total">{formatCount(row.total)}</td>
                </tr>
              {/each}
            </tbody>
          {/each}
        </ScrollTable>
        {#if activity.quiet.length}
          <details class="quiet">
            <summary class="note">{plural(activity.quiet.length, 'other event', 'other events')} had none</summary>
            <p class="note">{activity.quiet.join(', ')}.</p>
          </details>
        {/if}
      {:else}
        <p class="empty">No sign-in activity in the last 14 days.</p>
      {/if}
    </Panel>

    {#if support}
      <Panel title="Support on Ko-fi">
        {#if !support.configured}
          <p class="note">
            Not connected. On Ko-fi, open More › API › Webhooks, set the URL to
            <code>{location.origin}/api/v1/webhooks/ko-fi</code>, copy the verification token, then run
            <code>npm run setup:cloudflare -- --kofi-token &lt;token&gt;</code>.
          </p>
        {:else if !support.allTime.length}
          <p class="empty">Connected. No tips yet.</p>
        {:else}
          <dl class="facts">
            {#each support.allTime as total (total.currency)}
              {@const recent = support.last30Days.find((r) => r.currency === total.currency)}
              <div>
                <dt>
                  All time in {total.currency}
                  <span class="meta">
                    {joinMeta([
                      plural(total.count, 'payment', 'payments'),
                      recent
                        ? `${formatMoney(recent.amount, recent.currency)} in the last 30 days`
                        : 'none in the last 30 days'
                    ])}
                  </span>
                </dt>
                <dd>{formatMoney(total.amount, total.currency)}</dd>
              </div>
            {/each}
          </dl>
          <h3 class="group-title latest">Latest</h3>
          <ul class="rows tips">
            {#each support.recent as p (p.paidAt + p.name)}
              <li>
                <div class="who">
                  <strong>{p.name}</strong>
                  <span class="meta">
                    {joinMeta([formatDate(p.paidAt), p.tier, p.type !== 'Donation' && p.type])}
                  </span>
                  {#if p.message}<span class="message">“{p.message}”</span>{/if}
                </div>
                <span class="amount">{formatMoney(Number(p.amount), p.currency)}</span>
              </li>
            {/each}
          </ul>
        {/if}
      </Panel>
    {/if}
  </div>
{:else if loading}
  <Panel title={text.join}>
    <LoadingRows />
  </Panel>
{/if}

<style>
  /* Sign-ups: the state in large type and what it means on the left, the one button on the right */
  .counts {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
    gap: var(--gutter) var(--pad);
  }
  .totals {
    max-width: none;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    border-top: 1px solid var(--line);
    padding-top: 12px;
  }
  .totals b {
    color: var(--ink);
  }
  .sign-ups .button {
    white-space: normal;
    padding-inline: 12px;
  }
  .sign-ups .state,
  .sign-ups .totals {
    min-width: 0;
  }
  .mode {
    min-width: 0;
  }
  .modes {
    display: grid;
    gap: 10px;
    min-width: 0;
  }
  .sign-ups {
    display: grid;
    gap: 20px;
    align-items: center;
  }
  .state .note + .note {
    margin-top: 4px;
  }
  .sign-ups-state {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0 0 8px;
    font-size: calc(var(--fs-title) * var(--fit, 1));
    font-weight: 700;
    letter-spacing: var(--track-title);
    line-height: 1.1;
  }
  .sign-ups-state:not([data-overfull]) {
    white-space: nowrap;
  }
  .sign-ups-state .dot {
    width: 12px;
    height: 12px;
    color: var(--accent);
  }
  .paused .sign-ups-state,
  .paused .sign-ups-state .dot {
    color: var(--danger);
  }
  @media (min-width: 768px) {
    .sign-ups {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--pad);
    }
  }

  .cap {
    margin: 20px 0 12px;
    max-width: 36rem;
  }

  /* Days are narrow columns of small counts, so the events keep their names on one line */
  :global(.activity) :is(th, td):not(:first-child) {
    padding-left: 3px;
    padding-right: 3px;
  }
  /* A day's counts sit centred under its date, and the month's name over the first day of a month */
  :global(.activity) .day {
    min-width: 2.2em;
    text-align: center;
  }
  .month {
    display: block;
    font-weight: 500;
  }
  :global(.activity) :is(th, td).total {
    padding-left: 16px;
  }
  :global(.activity) tbody th[scope='row'] {
    min-width: min(11rem, 45cqi);
  }
  /* A group's name spans the whole row, and stays in view on the left while the days scroll sideways */
  .group-row th span {
    position: sticky;
    left: 0;
    display: inline-block;
  }
  .group-row th {
    padding-top: 18px;
    font-size: var(--fs-caption);
    font-weight: 650;
    color: var(--ink-2);
  }
  tbody:first-of-type .group-row th {
    padding-top: 12px;
  }
  .total {
    font-weight: 650;
  }
  .quiet {
    margin-top: 12px;
  }
  .quiet summary {
    display: flex;
    align-items: center;
    min-height: var(--tap);
    cursor: pointer;
    color: var(--accent-text);
    font-weight: 600;
    list-style: none;
  }
  .quiet summary::-webkit-details-marker {
    display: none;
  }

  .latest {
    margin-top: 24px;
  }
  .tips li {
    align-items: flex-start;
    flex-wrap: nowrap;
  }
  .who {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    min-width: 0;
  }
  .message {
    margin-top: 4px;
    color: var(--ink-2);
    font-style: italic;
  }
  .amount {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
