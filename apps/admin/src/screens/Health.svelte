<script lang="ts">
  /**
   * Health (decision 0116): how each release runs on learners' phones, from the faults, launch times and frames phones
   * send with usage statistics. A fault names its kind, the error's one-word name and where it happened: a place in
   * that release's own scripts (file:line:column), the screen a crash happened on, or the kind of file that was
   * missing. docs/operations/health.md says how to read it and what to do.
   */
  import {
    HEALTH_PROBLEMS,
    type FaultExample,
    type HealthFault,
    type HealthProblem,
    type HealthReport,
    type HealthRow,
    type IssueReport,
    type IssueReportsPage
  } from '@fluent/shared/api';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import type { FaultKind } from '@fluent/shared/usage';
  import { FAULT_NOTES } from '@fluent/shared/usage-notes';
  import OwnerAlerts from '../components/OwnerAlerts.svelte';
  import Facts from '../components/Facts.svelte';
  import FaultReports from '../components/FaultReports.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import ScrollTable from '../components/ScrollTable.svelte';
  import { api } from '../lib/api.ts';
  import { clearError, flash } from '../lib/feedback.svelte.ts';
  import { utcDay } from '@fluent/shared/time';
  import { issues } from '../lib/strings.ts';
  import { formatCount, formatShare, formatDateInUtc, wrappingDate } from '../lib/format.ts';
  import { fail } from '../lib/session.svelte.ts';
  import { timingCell } from '../lib/usage/usage-view.ts';

  const PERIODS = [7, 30, 90] as const;
  const PROBLEM_NAMES: Record<HealthProblem, string> = {
    crashes: 'Crashes',
    launches: 'Failed launches',
    errors: 'Errors',
    saves: 'Failed saves',
    audio: 'Audio',
    offline: 'Offline and updates',
    space: 'Storage full'
  };
  const KIND_NAMES: Record<FaultKind, string> = {
    script: 'Script error',
    promise: 'Unhandled rejection',
    boot: 'Failed launch',
    save: 'Failed save',
    audio: 'Audio',
    crash: 'Crash',
    launch: 'Unfinished launch',
    worker: 'Service worker',
    rollback: 'Rolled back',
    integrity: 'Refused download',
    offline: 'Missing offline',
    space: 'Storage full'
  };

  let days = $state<(typeof PERIODS)[number]>(7);
  let report = $state<HealthReport | null>(null);
  let loading = $state(false);
  let notesOpen = $state(false);
  /** Each fault's reports, once asked for (decision 0481) */
  let examples = $state<Record<string, FaultExample[] | 'loading'>>({});
  let cleaning = $state(false);
  /** The private reports read so far, a page at a time, and where the next page starts (decision 0491) */
  let messages = $state<IssueReport[]>([]);
  let nextMessages = $state<string | null>(null);
  let moreMessages = $state(false);

  async function load(period: number) {
    loading = true;
    clearError();
    try {
      const answer = await api<HealthReport>(`/api/v1/admin/health?days=${period}`);
      // A slower answer for a period no longer chosen never replaces the chosen one (R496)
      if (period !== days) return;
      report = answer;
      ({ reports: messages, next: nextMessages } = answer.reports);
    } catch (err) {
      if (period === days) fail(err, () => load(period));
    } finally {
      if (period === days) loading = false;
    }
  }

  $effect(() => {
    void load(days);
  });

  async function olderMessages() {
    if (!nextMessages || moreMessages) return;
    moreMessages = true;
    try {
      const page = await api<IssueReportsPage>(
        `/api/v1/admin/issue-reports?before=${encodeURIComponent(nextMessages)}`
      );
      messages = [...messages, ...page.reports];
      nextMessages = page.next;
    } catch (err) {
      fail(err, olderMessages);
    } finally {
      moreMessages = false;
    }
  }

  /** The switch for fault details, after a confirmation that says what changes */
  async function switchDetails(on: boolean) {
    const question = on
      ? 'Switch fault details on?\n\nPhones record each fault with its name and place in the code again, and send a day with a fault within the hour.'
      : 'Switch fault details off?\n\nThe server drops fault details and reports at once, and phones stop recording them at their next upload. Error counts in usage statistics go on. Reports already kept go after 7 days.';
    if (!confirm(question)) return;
    try {
      await api('/api/v1/admin/settings', { method: 'PATCH', body: { diagnostics: on ? 'on' : 'off' } });
      flash(on ? 'Fault details are on.' : 'Fault details are off.');
      await load(days);
    } catch (err) {
      fail(err, () => load(days));
    }
  }

  const faultKey = (f: HealthFault) => `${f.kind}|${f.name}|${f.where}`;

  /** Shows or hides the newest reports of one fault (decision 0481) */
  async function toggleExamples(f: HealthFault) {
    const key = faultKey(f);
    if (examples[key]) {
      delete examples[key];
      return;
    }
    examples[key] = 'loading';
    try {
      const query = new URLSearchParams({ kind: f.kind, name: f.name, where: f.where });
      examples[key] = (await api<{ examples: FaultExample[] }>(`/api/v1/admin/fault-reports?${query}`)).examples;
    } catch (err) {
      delete examples[key];
      fail(err, () => toggleExamples(f));
    }
  }

  /** Clean up now (decision 0481): the daily cleanup's work at once, a few slices; the daily run does the rest */
  async function cleanUpNow() {
    cleaning = true;
    try {
      const run = await api<{ slices: number; finished: boolean; busy: boolean }>('/api/v1/admin/cleanup', {
        method: 'POST'
      });
      flash(run.busy ? issues.cleanNowBusy : run.finished ? issues.cleanNowDone : issues.cleanNowMore);
      await load(days);
    } catch (err) {
      fail(err, cleanUpNow);
    } finally {
      cleaning = false;
    }
  }

  const releaseLabel = (key: string) => (key === 'unknown' ? 'Unknown' : `Generation ${key}`);
  const smooth = (r: HealthRow) => formatShare(r.frames.total - r.frames.slow, r.frames.total);
  const storage = $derived(report?.storage);
  const diagnostics = $derived(report?.diagnostics ?? true);
</script>

<PageHeader
  title="Health"
  lead="How each release runs on learners’ phones: crashes, launches that never finished, errors, saves, audio, offline files and storage."
>
  {#snippet actions()}
    <div class="period">
      <Segmented
        size="sm"
        label="Period"
        value={days}
        onchange={(v) => (days = v)}
        options={PERIODS.map((p) => ({ value: p, label: `${p} days` }))}
      />
    </div>
  {/snippet}
</PageHeader>

{#snippet table(label: string, first: string, rows: HealthRow[], name: (key: string) => string)}
  <ScrollTable {label}>
    <thead>
      <tr>
        <!-- The problems first, so a phone shows them before any scrolling; then how many and how fast (0185) -->
        <th scope="col">{first}</th>
        {#each HEALTH_PROBLEMS as p (p)}<th scope="col" class="num">{PROBLEM_NAMES[p]}</th>{/each}
        <th scope="col" class="num">Phones</th>
        <th scope="col" class="num">Launches</th>
        <th scope="col" class="num">Launch time</th>
        <th scope="col" class="num">Smooth frames</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as r (r.key)}
        {@const launch = timingCell(r.launchMs)}
        <tr>
          <th scope="row" class="nowrap">{name(r.key)}</th>
          {#each HEALTH_PROBLEMS as p (p)}
            <td class="num" class:zero={!r.problems[p]}>{formatCount(r.problems[p])}</td>
          {/each}
          <td class="num">{formatCount(r.phones)}</td>
          <td class="num">{formatCount(r.launches)}</td>
          <td class="num nowrap">
            {launch.median}{#if launch.most}<span class="sub meta">{launch.most}</span>{/if}
          </td>
          <td class="num">{smooth(r)}</td>
        </tr>
      {/each}
    </tbody>
  </ScrollTable>
{/snippet}

{#snippet exampleList(list: FaultExample[] | 'loading')}
  {#if list === 'loading'}
    <p class="meta" role="status">…</p>
  {:else if !list.length}
    <p class="empty">{issues.noExamples}</p>
  {:else}
    <p class="meta">{issues.examplesNote}</p>
    <FaultReports reports={list} />
  {/if}
{/snippet}

{#if report}
  <div class="stack" class:refreshing={loading}>
    {#if report.alerts}<OwnerAlerts alerts={report.alerts} />{/if}
    {#if report.cleanup}
      {@const run = report.cleanup}
      {#if run.finishedAt}
        {@const total = Object.values(run.deleted).reduce((a, b) => a + b, 0)}
        {@const { usage_days = 0, issue_attempts = 0, sessions = 0, fault_reports = 0 } = run.deleted}
        <details class="meta">
          <summary>
            {issues.cleanup} · {wrappingDate(run.finishedAt)} · {issues.removed}
            {formatCount(total)}
            {#if run.overdue}<strong>{issues.late}</strong>{/if}
          </summary>
          {issues.usage}
          {formatCount(usage_days)} · {issues.records}
          {formatCount(issue_attempts)} ·
          {issues.sessions}
          {formatCount(sessions)} · {issues.faultReports}
          {formatCount(fault_reports)} · {issues.other}
          {formatCount(total - usage_days - issue_attempts - sessions - fault_reports)}
        </details>
      {:else}<div class="meta">{issues.pending}</div>{/if}
      <div>
        <button class="button" onclick={cleanUpNow} disabled={cleaning}>{issues.cleanNow}</button>
      </div>
    {/if}
    {#if report.days > 30}<div class="meta">{issues.recent}</div>{/if}
    <Panel title={issues.reports} note={messages.length ? issues.reportsNote : issues.empty}>
      {#each messages as item (item)}
        <details class="message">
          <summary>{wrappingDate(item.at)} · <bdi>{item.email}</bdi></summary>
          <p dir="auto">{item.message}</p>
          {#if item.details}
            <div class="meta">
              {issues.fromDevice}
              {[item.details.platform, item.details.os, item.details.browser].filter(Boolean).join(' · ')} · {item
                .details.standalone
                ? issues.installed
                : issues.tab}{item.details.release ? ` · ${item.details.release}` : ''}
            </div>
          {/if}
          {#if item.picture}
            <!-- Only a signed-in admin's request is answered, and the answer is a plain JPEG (decision 0523) -->
            <img
              class="shot"
              loading="lazy"
              alt={issues.screenshot}
              src={`/api/v1/admin/issue-reports/${encodeURIComponent(item.id)}/picture`}
            />
          {/if}
        </details>
      {/each}
      {#if nextMessages}
        <div class="more">
          <button class="button" disabled={moreMessages} aria-busy={moreMessages} onclick={olderMessages}>
            {issues.olderReports}
          </button>
        </div>
      {/if}
    </Panel>
    {#if report.attempts?.length}
      <Panel title={issues.title} note={issues.note}>
        <ScrollTable label={issues.title} class="records">
          <thead class="head-when-wide">
            <tr>
              <th scope="col">UTC</th>
              {#each [issues.user, issues.release, issues.device, issues.language, issues.faults] as label (label)}
                <th scope="col" class="when-wide">{label}</th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each report.attempts as attempt}
              {@const detail = attempt.details}
              <tr>
                {#if detail}
                  {#snippet device()}
                    {detail.platform} · {detail.os} · {detail.browser}<span class="sub meta">
                      {detail.standalone ? issues.installed : issues.tab}
                    </span>
                  {/snippet}
                  {#snippet faults()}
                    {#each detail.faults ?? [] as fault}
                      <div>{KIND_NAMES[fault.kind]} · {fault.name} <code>{fault.where}</code> × {fault.count}</div>
                    {:else}–{/each}
                  {/snippet}
                  <th scope="row">
                    <span class="when-wide nowrap">{formatDateInUtc(attempt.at)}</span>
                    <div class="when-narrow">
                      <strong>{wrappingDate(attempt.at)}</strong>
                      <div>{attempt.email}</div>
                      <div class="meta">{issues.release} {detail.release} · {detail.interfaceLanguage}</div>
                      {@render device()}
                      {#if detail.faults?.length}{@render faults()}{/if}
                    </div>
                  </th>
                  <td class="when-wide">{attempt.email}</td>
                  <td class="when-wide">{detail.release}</td>
                  <td class="when-wide">{@render device()}</td>
                  <td class="when-wide">{detail.interfaceLanguage}</td>
                  <td class="when-wide">{@render faults()}</td>
                {:else}
                  {@const count = `${issues.anonymous} × ${formatCount(attempt.total)}`}
                  <th scope="row">
                    {utcDay(attempt.at)}
                    <div class="when-narrow">{count}</div>
                  </th>
                  <td class="when-wide" colspan="5">{count}</td>
                {/if}
              </tr>
            {/each}
          </tbody>
        </ScrollTable>
      </Panel>
    {/if}
    {#if !report.releases.length}
      <Panel title="No usage statistics yet">
        <p class="note">
          Phones send their days about once a day, and a day with a fault within the hour. Learners who switched usage
          statistics off in Settings › Account & data never appear here.
        </p>
      </Panel>
    {:else}
      <Panel
        title="Releases"
        note="Newest first, problems first. A crash or a launch that never finished counts for the release it happened on; launch time is the median, with the time 9 in 10 launches stay under. Phones counts each phone once, on the release of its latest day."
      >
        {@render table('Releases', 'Release', report.releases, releaseLabel)}
      </Panel>

      <Panel
        title="Faults"
        note="The most phone-days first: a phone counts once for each day it met the fault. A place in the code is a file of that release, line and column."
      >
        {#if !report.faults.length}
          <p class="empty">No fault reported in this period.</p>
        {:else}
          <ScrollTable label="Faults">
            <thead>
              <tr>
                <th scope="col">Fault</th>
                <th scope="col">Error</th>
                <th scope="col">Where</th>
                <th scope="col" class="num">Times</th>
                <th scope="col" class="num">Phone-days</th>
                <th scope="col">Releases</th>
                <th scope="col">Browsers</th>
                <th scope="col"><span class="visually-hidden">{issues.examples}</span></th>
              </tr>
            </thead>
            <tbody>
              {#each report.faults as f (f.kind + f.name + f.where)}
                {@const shown = examples[faultKey(f)]}
                <tr>
                  <th scope="row" class="nowrap" title={FAULT_NOTES[f.kind]}>{KIND_NAMES[f.kind]}</th>
                  <td class="nowrap">{f.name || '–'}</td>
                  <td class="nowrap"><code>{f.where || '–'}</code></td>
                  <td class="num">{formatCount(f.count)}</td>
                  <td class="num">{formatCount(f.phones)}</td>
                  <td class="nowrap">{f.generations.map((g) => g || '?').join(', ')}</td>
                  <td class="nowrap">{f.platforms.slice(0, 3).join(', ')}{f.platforms.length > 3 ? ', …' : ''}</td>
                  <td>
                    <button class="link" aria-expanded={!!shown} onclick={() => toggleExamples(f)}>
                      {shown ? issues.hideExamples : issues.examples}
                    </button>
                  </td>
                </tr>
                {#if shown}
                  <tr>
                    <td colspan="8">{@render exampleList(shown)}</td>
                  </tr>
                {/if}
              {/each}
            </tbody>
          </ScrollTable>
        {/if}
      </Panel>

      <Panel
        title="Browsers and systems"
        note="The most phones first, each counted once, by its latest day. Phones from before decision 0116 name only their kind."
      >
        {@render table('Browsers and systems', 'Browser', report.platforms, (key) => key)}
      </Panel>

      {#if storage}
        <Panel title="Storage and updates" note="From each phone’s latest day in the period.">
          <Facts
            items={[
              { label: 'Phones', value: formatCount(storage.phones) },
              {
                label: 'Nearly full',
                value: formatCount(storage.nearlyFull),
                note: 'Less than a tenth of what the browser allows Fluent is left'
              },
              {
                label: 'Data not kept for sure',
                value: formatCount(storage.notPersisted),
                note: 'The browser may clear it when the phone runs short of space'
              },
              {
                label: 'iPhones in a browser tab',
                value: formatCount(storage.iphoneTab),
                note: 'Safari may delete a site’s data after 7 days without a visit; on the Home Screen it does not'
              },
              { label: 'Update waiting for its download', value: formatCount(storage.waiting.download) },
              { label: 'Update waiting for a sign-in', value: formatCount(storage.waiting['sign-in']) },
              { label: 'Update waiting for space', value: formatCount(storage.waiting.space) }
            ]}
          />
        </Panel>
      {/if}
    {/if}

    <Panel
      title="Fault details"
      note={diagnostics
        ? 'On: phones record each fault with the error’s name and where it happened, and send a day with a fault within the hour. The first of each fault of a day also comes at once as a report: its message without the learner’s words, the places in Fluent’s code and the last actions, kept 7 days.'
        : 'Off: the server drops fault details and phones stop recording them at their next upload. Error counts go on.'}
    >
      {#snippet action()}
        <button class="button" onclick={() => switchDetails(!diagnostics)}>
          {diagnostics ? 'Switch off' : 'Switch on'}
        </button>
      {/snippet}
      <details class="notes" bind:open={notesOpen}>
        <summary class="link">{notesOpen ? 'Hide' : 'Show'} what each kind of fault means</summary>
        <dl>
          {#each Object.entries(FAULT_NOTES) as [kind, note] (kind)}
            <dt>{KIND_NAMES[kind as FaultKind]}</dt>
            <dd>{note}</dd>
          {/each}
        </dl>
      </details>
    </Panel>
  </div>
{:else if loading}
  <p class="meta" role="status">Loading the health of releases…</p>
{/if}

<style>
  .message {
    overflow-wrap: anywhere;
  }
  .shot {
    display: block;
    max-width: min(100%, 260px);
    height: auto;
    margin-top: 8px;
    border-radius: 10px;
    border: 1px solid var(--line);
  }
  .message summary {
    min-height: var(--tap);
    padding: 12px 0;
    cursor: pointer;
    border-top: 1px solid var(--line);
  }
  .message p {
    margin: 0 0 16px;
    white-space: pre-wrap;
  }
  code {
    font-size: var(--fs-footnote);
  }
</style>
