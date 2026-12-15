<script lang="ts">
  /**
   * Health (decision 0116): how each release runs on learners' phones, from the faults, launch times and frames phones
   * send with usage statistics. A fault names its kind, the error's one-word name and where it happened: a place in
   * that release's own scripts (file:line:column), the screen a crash happened on, or the kind of file that was
   * missing. docs/operations/health.md says how to read it and what to do.
   */
  import { HEALTH_PROBLEMS, type HealthProblem, type HealthReport, type HealthRow } from '@fluent/shared/api';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import type { FaultKind } from '@fluent/shared/usage';
  import { FAULT_NOTES } from '@fluent/shared/usage-notes';
  import Facts from '../components/Facts.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import ScrollTable from '../components/ScrollTable.svelte';
  import { api, ApiFailure } from '../lib/api.ts';
  import { flash } from '../lib/feedback.svelte.ts';
  import { formatCount, formatShare } from '../lib/format.ts';
  import { fail } from '../lib/session.svelte.ts';
  import { timingCell } from '../lib/usage-view.ts';

  const PERIODS = [7, 30, 90] as const;
  const PROBLEM_NAMES: Record<HealthProblem, string> = {
    crashes: 'Crashes',
    launches: 'Failed launches',
    errors: 'Errors',
    saves: 'Failed saves',
    audio: 'Audio',
    offline: 'Offline and updates',
    space: 'Storage full',
    cloud: 'Failed cloud saves'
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
    space: 'Storage full',
    sync: 'Failed cloud save'
  };

  let days = $state<(typeof PERIODS)[number]>(7);
  let report = $state<HealthReport | null>(null);
  let loading = $state(false);
  let error = $state('');
  let notesOpen = $state(false);

  async function load(period: number) {
    loading = true;
    error = '';
    try {
      report = await api<HealthReport>(`/api/v1/admin/health?days=${period}`);
    } catch (err) {
      error = err instanceof ApiFailure ? err.message : 'Could not load the health of releases.';
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    void load(days);
  });

  /** The switch for fault details, after a confirmation that says what changes */
  async function switchDetails(on: boolean) {
    const question = on
      ? 'Switch fault details on?\n\nPhones record each fault with its name and place in the code again, and send a day with a fault within the hour.'
      : 'Switch fault details off?\n\nThe server drops fault details at once and phones stop recording them at their next upload. Error counts in usage statistics go on.';
    if (!confirm(question)) return;
    try {
      await api('/api/v1/admin/settings', { method: 'PATCH', body: { diagnostics: on ? 'on' : 'off' } });
      flash(on ? 'Fault details are on.' : 'Fault details are off.');
      await load(days);
    } catch (err) {
      fail(err);
    }
  }

  const releaseLabel = (key: string) => (key === 'unknown' ? 'Unknown' : `Generation ${key}`);
  const smooth = (r: HealthRow) => formatShare(r.frames.total - r.frames.slow, r.frames.total);
  const storage = $derived(report?.storage);
  const diagnostics = $derived(report?.diagnostics ?? true);
</script>

<PageHeader
  title="Health"
  lead="How each release runs on learners’ phones: crashes, launches that never finished, errors, saves, audio, offline files, storage and the cloud copy of progress."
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

{#if error}<p class="alert" role="alert">{error}</p>{/if}

{#snippet table(label: string, first: string, rows: HealthRow[], name: (key: string) => string)}
  <ScrollTable {label}>
    <thead>
      <tr>
        <th scope="col">{first}</th>
        <th scope="col" class="num">Phones</th>
        <th scope="col" class="num">Launches</th>
        <th scope="col" class="num">Launch time</th>
        <th scope="col" class="num">Smooth frames</th>
        {#each HEALTH_PROBLEMS as p (p)}<th scope="col" class="num">{PROBLEM_NAMES[p]}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as r (r.key)}
        {@const launch = timingCell(r.launchMs)}
        <tr>
          <th scope="row" class="nowrap">{name(r.key)}</th>
          <td class="num">{formatCount(r.phones)}</td>
          <td class="num">{formatCount(r.launches)}</td>
          <td class="num nowrap">
            {launch.median}{#if launch.most}<span class="sub meta">{launch.most}</span>{/if}
          </td>
          <td class="num">{smooth(r)}</td>
          {#each HEALTH_PROBLEMS as p (p)}
            <td class="num" class:zero={!r.problems[p]}>{formatCount(r.problems[p])}</td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </ScrollTable>
{/snippet}

{#if report}
  <div class="stack" class:refreshing={loading}>
    {#if !report.releases.length}
      <Panel title="No reports yet">
        <p class="note">
          Phones send their days about once a day, and a day with a fault within the hour. Learners who switched usage
          statistics off in Settings › Advanced never appear here.
        </p>
      </Panel>
    {:else}
      <Panel
        title="Releases"
        note="Newest first. A crash or a launch that never finished counts for the release it happened on; launch time is the median, with the time 9 in 10 launches stay under."
      >
        {@render table('Releases', 'Release', report.releases, releaseLabel)}
      </Panel>

      <Panel
        title="Faults"
        note="The most phones first. A place in the code is a file of that release, line and column."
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
                <th scope="col" class="num">Phones</th>
                <th scope="col">Releases</th>
                <th scope="col">Browsers</th>
              </tr>
            </thead>
            <tbody>
              {#each report.faults as f (f.kind + f.name + f.where)}
                <tr>
                  <th scope="row" class="nowrap" title={FAULT_NOTES[f.kind]}>{KIND_NAMES[f.kind]}</th>
                  <td class="nowrap">{f.name || '–'}</td>
                  <td class="nowrap"><code>{f.where || '–'}</code></td>
                  <td class="num">{formatCount(f.count)}</td>
                  <td class="num">{formatCount(f.phones)}</td>
                  <td class="nowrap">{f.generations.map((g) => g || '?').join(', ')}</td>
                  <td class="nowrap">{f.platforms.slice(0, 3).join(', ')}{f.platforms.length > 3 ? ', …' : ''}</td>
                </tr>
              {/each}
            </tbody>
          </ScrollTable>
        {/if}
      </Panel>

      <Panel
        title="Browsers and systems"
        note="The most phones first. Phones from before decision 0116 name only their kind."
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
        ? 'On: phones record each fault with the error’s name and where it happened, never its message, and send a day with a fault within the hour.'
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
  .period {
    width: 18rem;
  }
  .refreshing {
    opacity: 0.55;
    transition: opacity var(--dur-fast);
  }
  .zero {
    color: var(--ink-3);
  }
  .sub {
    display: block;
    font-size: var(--fs-caption);
  }
  code {
    font-size: var(--fs-footnote);
  }
  .notes summary {
    cursor: pointer;
    min-height: var(--tap);
    display: flex;
    align-items: center;
    list-style: none;
  }
  .notes summary::-webkit-details-marker {
    display: none;
  }
  .notes dl {
    display: grid;
    grid-template-columns: minmax(0, auto) 1fr;
    gap: 8px 20px;
    margin: 8px 0 0;
    font-size: var(--fs-footnote);
  }
  .notes dd {
    margin: 0;
    color: var(--ink-2);
  }
  @media (max-width: 767.98px) {
    .period {
      width: 100%;
    }
    .notes dl {
      grid-template-columns: 1fr;
      gap: 2px;
    }
    .notes dd {
      margin-bottom: 10px;
    }
  }
</style>
