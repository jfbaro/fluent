<script lang="ts">
  /**
   * Usage statistics (decision 0011): what learners do and how fast the app is on their phones; what goes wrong is on
   * Health (decision 0116). Counts and timings only; no card, note or answer is ever uploaded, so none can appear here.
   */
  import { invitations as text } from '../lib/invitation-copy.ts';
  import type { LearnersPage, UsageReport, UsageSummary, UsageTiming } from '@fluent/shared/api';
  import Segmented from '@fluent/shared/components/Segmented.svelte';
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import { joinMeta } from '@fluent/shared/typeset';
  import { FRAME_KINDS, ratingsIn, type FrameKind } from '@fluent/shared/usage';
  import { COUNTER_NOTES } from '@fluent/shared/usage-notes';
  import DailyChart from '../components/DailyChart.svelte';
  import Facts from '../components/Facts.svelte';
  import Figures from '../components/Figures.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import Panel from '../components/Panel.svelte';
  import ScrollTable from '../components/ScrollTable.svelte';
  import Shares from '../components/Shares.svelte';
  import { issues } from '../lib/strings.ts';
  import { api } from '../lib/api.ts';
  import { exportUsage } from '../lib/usage/usage-export.ts';
  import { saveFile } from '@fluent/shared/save-file';
  import { clearError } from '../lib/feedback.svelte.ts';
  import {
    formatCount,
    wrappingDate,
    formatDay,
    formatDayShort,
    formatDuration,
    formatLabel,
    formatLanguage,
    formatShare,
    plural
  } from '../lib/format.ts';
  import {
    PLATFORM_NAMES,
    choicesChanged,
    counter as c,
    hotSpots,
    dailySeries,
    layoutName,
    planShares,
    releaseName,
    shares,
    sharesKeeping,
    timing,
    timingCell
  } from '../lib/usage/usage-view.ts';
  import { fail } from '../lib/session.svelte.ts';

  const PERIODS = [7, 30, 90] as const;
  const FRAME_NAMES: Record<FrameKind, string> = { swipe: 'Swipes', nav: 'Screen changes', scroll: 'Library scroll' };

  let days = $state<(typeof PERIODS)[number]>(30);
  let report = $state<UsageReport | null>(null);
  let loading = $state(false);
  let showTable = $state(false);
  let notesOpen = $state(false);

  async function load(period: number) {
    loading = true;
    clearError();
    try {
      const answer = await api<UsageReport>(`/api/v1/admin/usage?days=${period}`);
      // A slower answer for a period no longer chosen never replaces the chosen one (R496)
      if (period !== days) return;
      report = answer;
      learnersAfter = report.learnersNext;
      learnersDone = report.learners.length ? !report.learnersNext : !report.sharing;
    } catch (err) {
      if (period === days) fail(err, () => load(period));
    } finally {
      if (period === days) loading = false;
    }
  }

  $effect(() => {
    void load(days);
  });

  const reviews = (s: UsageSummary | undefined) => (s ? ratingsIn(s.counters) : 0);
  const onTime = (s: UsageSummary | undefined, kind: FrameKind) => {
    const total = c(s, `frames.${kind}.total`);
    return total ? formatShare(total - c(s, `frames.${kind}.slow`), total) : '–';
  };

  let exported = $state<number | null>(null);
  /** The export comes a page at a time (decision 0400); the file is the same JSON list as before */
  async function download(period: number) {
    exported = 0;
    clearError();
    try {
      const { file, name } = await exportUsage(period, (rows) => (exported = rows));
      saveFile(file, name);
    } catch (err) {
      fail(err, () => download(period));
    } finally {
      exported = null;
    }
  }

  const totals = $derived(report?.totals);
  const reviewCount = $derived(reviews(totals));
  let paging = $state(false);
  /** The learners list comes 100 at a time, the most recent report first (decision 0401) */
  let learnersAfter = $state<string | null>(null);
  let learnersDone = $state(true);
  async function more(current: UsageReport) {
    paging = true;
    clearError();
    try {
      const before = learnersAfter ? `&before=${encodeURIComponent(learnersAfter)}` : '';
      const page = await api<LearnersPage>(`/api/v1/admin/usage/learners?days=${current.days}${before}`);
      if (current !== report) return;
      const byEmail = new Map([...current.learners, ...page.learners].map((row) => [row.email, row]));
      current.learners = [...byEmail.values()];
      learnersAfter = page.next;
      learnersDone = !page.next;
    } catch (err) {
      fail(err, () => more(current));
    } finally {
      paging = false;
    }
  }
  const series = $derived(report ? dailySeries(report) : []);
  const platforms = $derived(Object.entries(report?.platforms ?? {}) as [string, UsageSummary][]);
  const plans = $derived(planShares(report?.plans));
  const choices = $derived(choicesChanged(totals));

  /** Ratings, inputs and swipes the app no longer offers show only while the period still holds some */
  const outcomes = $derived(
    sharesKeeping(3, [
      ['Knew it', c(totals, 'rate.knew')],
      ['Missed it', c(totals, 'rate.missed')],
      ['Mastered', c(totals, 'rate.known')],
      ['Effortless (before two ratings)', c(totals, 'rate.effortless')],
      ['Recalled (before two ratings)', c(totals, 'rate.recalled')],
      ['Really hard (before two ratings)', c(totals, 'rate.reallyHard')]
    ])
  );
  const inputs = $derived(
    sharesKeeping(3, [
      ['Swipe', c(totals, 'via.swipe')],
      ['Buttons on the card', c(totals, 'via.button')],
      ['Keyboard', c(totals, 'via.key')],
      ['Review sheet (before two ratings)', c(totals, 'via.menu')]
    ])
  );
  const reveals = $derived(
    shares([
      ['Tap on the card', c(totals, 'reveal.tap')],
      ['Swipe on the front (until every swipe rated there)', c(totals, 'reveal.swipe')],
      ['Show meaning', c(totals, 'reveal.button')],
      ['Keyboard', c(totals, 'reveal.key')]
    ])
  );
  const dayparts = $derived(
    shares([
      ['Morning (5 to 12)', c(totals, 'daypart.morning')],
      ['Afternoon (12 to 18)', c(totals, 'daypart.afternoon')],
      ['Evening (18 to 23)', c(totals, 'daypart.evening')],
      ['Night (23 to 5)', c(totals, 'daypart.night')]
    ])
  );
  const directions = $derived(
    sharesKeeping(3, [
      ['Left', c(totals, 'swipe.left')],
      ['Right', c(totals, 'swipe.right')],
      ['Up', c(totals, 'swipe.up')],
      ['Down (before two ratings)', c(totals, 'swipe.down')]
    ])
  );
  const audioSources = $derived(
    shares([
      ['Recorded clip', c(totals, 'audio.recorded')],
      ['Device voice', c(totals, 'audio.voice')]
    ])
  );
  const audioSlots = $derived(
    shares([
      ['Expression', c(totals, 'audio.term')],
      ['Meaning', c(totals, 'audio.meaning')],
      ['Example', c(totals, 'audio.example')]
    ])
  );
  const screens = $derived(
    shares(
      Object.entries(totals?.counters ?? {})
        .filter(([k]) => k.startsWith('screen.'))
        .map(([k, v]) => [formatLabel(k.slice(7)), v] as [string, number])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
    )
  );
</script>

{#snippet time(t: UsageTiming | undefined)}
  {@const cell = timingCell(t)}
  <td class="num">
    {cell.median}{#if cell.most}<span class="meta sub">{cell.most}</span>{/if}
  </td>
{/snippet}

<PageHeader title="Usage" lead="What learners do, and how fast Fluent runs on their phones. Counts and timings only.">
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
    <button class="button" disabled={exported !== null} onclick={() => download(days)}>
      {exported === null ? 'Export JSON' : `Exporting ${formatCount(exported)} days…`}
    </button>
  {/snippet}
</PageHeader>

{#if report}
  <div class="stack usage" class:refreshing={loading}>
    {#if report.days > 30}<div class="meta">{issues.recent}</div>{/if}
    <Figures
      label="This period"
      items={[
        {
          label: 'Active learners',
          value: formatCount(report.activeLearners ?? report.learners.filter((l) => l.activeDays > 0).length)
        },
        { label: 'Sessions', value: formatCount(c(totals, 'session.count')) },
        { label: 'Time in use', value: formatDuration(c(totals, 'session.activeMs')) },
        { label: 'Reviews', value: formatCount(reviewCount) }
      ]}
    />

    {#if report.invitationDays?.length}
      <Panel title={text.title}>
        <ScrollTable label={text.title}>
          <thead>
            <tr>
              <th scope="col">{text.day}</th>{#each [text.created, text.used, text.expired, text.earned] as heading}<th
                  class="num"
                  scope="col"
                >
                  {heading}
                </th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each report.invitationDays as day (day.day)}
              <tr>
                <th scope="row">
                  {formatDayShort(day.day)}
                </th>{#each [day.created, day.used, day.expired, day.earned] as count}<td class="num">
                    {count}
                  </td>{/each}
              </tr>
            {/each}
          </tbody>
        </ScrollTable>
      </Panel>
    {/if}
    {#if !report.daily.length}
      <Panel title="No statistics yet">
        <p class="note">
          Phones upload about once a day, the first time at launch. Learners who switched statistics off in Settings ›
          Account & data never appear here.
        </p>
      </Panel>
    {:else}
      <Panel title="Reviews per day">
        {#snippet action()}
          <button class="link" onclick={() => (showTable = !showTable)} aria-expanded={showTable}>
            {showTable ? 'Show chart' : 'Show as table'}
          </button>
        {/snippet}
        {#if showTable}
          <ScrollTable label="Reviews per day">
            <thead>
              <tr>
                <th scope="col">Day (UTC)</th>
                <th scope="col" class="num">Learners</th>
                <th scope="col" class="num">Sessions</th>
                <th scope="col" class="num">Time in use</th>
                <th scope="col" class="num">Reviews</th>
              </tr>
            </thead>
            <tbody>
              {#each report.daily as d (d.day)}
                <tr>
                  <th scope="row"><time datetime={d.day}>{formatDayShort(d.day)}</time></th>
                  <td class="num">{d.learners}</td>
                  <td class="num">{d.sessions}</td>
                  <td class="num">{formatDuration(d.activeMs)}</td>
                  <td class="num">{formatCount(d.reviews)}</td>
                </tr>
              {/each}
            </tbody>
          </ScrollTable>
        {:else}
          {#key report.days}<DailyChart {series} />{/key}
        {/if}
      </Panel>

      <Panel
        title="Coming back"
        note="Learners by the week they signed up (UTC), all time. Of those whose phones share statistics: who studied again on a later day, a week or more after signing up, and a month or more after. A dash means too soon to tell."
      >
        {#if !report.cohorts.length}
          <p class="empty">No one has signed up yet.</p>
        {:else}
          <ScrollTable label="Coming back">
            <thead>
              <tr>
                <th scope="col" class="nowrap">Week of</th>
                <th scope="col" class="num when-wide">Signed up</th>
                <th scope="col" class="num when-wide">Sharing statistics</th>
                <th scope="col" class="num">Came back</th>
                <th scope="col" class="num">After a week</th>
                <th scope="col" class="num">After a month</th>
              </tr>
            </thead>
            <tbody>
              {#each report.cohorts as w (w.week)}
                <tr>
                  <th scope="row">
                    <time datetime={w.week}>{formatDayShort(w.week)}</time>
                    <div class="meta when-narrow">{w.signedUp} signed up</div>
                    <div class="meta when-narrow">{w.reporting} sharing</div>
                  </th>
                  <td class="num when-wide">{w.signedUp}</td>
                  <td class="num when-wide">{w.reporting}</td>
                  {#each w.returned as r (r.afterDays)}
                    <td class="num">
                      {formatShare(r.learners, r.of)}{#if r.of}<span class="meta sub">{r.learners} of {r.of}</span>{/if}
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </ScrollTable>
        {/if}
      </Panel>

      <Panel title="Who stopped" note="Learners neither seen nor studying for 7 days or more, the most recent first.">
        {#if !report.stopped.length}
          <p class="empty">Every learner was seen in the last 7 days.</p>
        {:else}
          <ScrollTable label="Who stopped" class="records">
            <thead>
              <tr>
                <th scope="col">Learner</th>
                <th scope="col" class="when-wide">Signed up</th>
                <th scope="col" class="when-wide">Last active</th>
                <th scope="col" class="num when-wide">Days studied</th>
              </tr>
            </thead>
            <tbody>
              {#each report.stopped as l (l.email)}
                <tr>
                  <td class="learner">
                    <EmailAddress address={l.email} />
                    <div class="meta when-narrow">
                      {joinMeta([
                        `Last active ${formatDayShort(l.lastActive)}`,
                        plural(l.studyDays, 'day studied', 'days studied')
                      ])}
                    </div>
                  </td>
                  <td class="when-wide nowrap">{formatDay(l.signedUpAt)}</td>
                  <td class="when-wide nowrap"><time datetime={l.lastActive}>{formatDayShort(l.lastActive)}</time></td>
                  <td class="num when-wide">{l.studyDays}</td>
                </tr>
              {/each}
            </tbody>
          </ScrollTable>
        {/if}
      </Panel>

      <Panel title="Study">
        <div class="share-grid">
          <Shares title="Ratings" rows={outcomes} />
          <Shares title="How ratings and hides were given" rows={inputs} />
          <Shares title="Swipes by direction" rows={directions} />
          <Shares title="How cards were turned over" rows={reveals} />
          <Shares title="When sessions start (local time)" rows={dayparts} />
          <Shares title="How far the day’s plan got (days, per phone)" rows={plans} />
        </div>
        <div class="group">
          <Facts
            items={[
              { label: 'Ratings for new cards', value: formatShare(c(totals, 'rate.new'), reviewCount) },
              {
                label: 'Undos',
                value: formatCount(c(totals, 'undo.count')),
                note: `${formatShare(c(totals, 'undo.count'), reviewCount + c(totals, 'hide.count'))} of ratings and hides`
              },
              { label: 'Cards hidden', value: formatCount(c(totals, 'hide.count')) },
              {
                label: 'Swipes released short',
                value: formatCount(c(totals, 'swipe.cancelled')),
                note: 'The card returned to rest'
              },
              { label: 'Days with the plan finished', value: formatCount(c(totals, 'study.done')) },
              {
                label: 'New-cards suggestion shown on Progress',
                value: formatCount(c(totals, 'suggestion.shown')),
                note: joinMeta([
                  `${formatCount(c(totals, 'suggestion.accepted'))} taken`,
                  `${formatCount(c(totals, 'suggestion.dismissed'))} put off`
                ])
              },
              { label: 'Translations opened', value: formatCount(c(totals, 'study.translate')) },
              {
                label: 'Actual recall on due learned cards',
                value: formatShare(
                  c(totals, 'recall.reviewed') - c(totals, 'recall.forgotten'),
                  c(totals, 'recall.reviewed')
                ),
                note: `${plural(c(totals, 'recall.reviewed'), 'rating', 'ratings')}, to compare with the retention target`
              },
              { label: 'Time to recall before Show meaning', value: timing(totals?.timings.thinkMs) },
              { label: 'Session length', value: timing(totals?.timings.sessionMs) }
            ]}
          />
        </div>
      </Panel>

      <div class="pair">
        <Panel title="Gestures">
          <Facts
            items={[
              {
                label: 'Gesture demo: watched, stopped, shown again',
                value: ['Watched', 'Stopped', 'Replayed']
                  .map((k) => formatCount(c(totals, `gestures.demo${k}`)))
                  .join(' · ')
              },
              { label: 'Note about two ratings shown', value: formatCount(c(totals, 'note.twoRatings')) },
              ...(c(totals, 'guide.shown') + c(totals, 'guide.replayed') > 0
                ? [
                    {
                      label: 'Arrow guide, before two ratings',
                      value: formatCount(c(totals, 'guide.shown')),
                      note: `Replayed ${plural(c(totals, 'guide.replayed'), 'time', 'times')}`
                    }
                  ]
                : []),
              {
                label: 'Layout changes',
                value: formatCount(c(totals, 'gestures.changed')),
                note: `${plural(c(totals, 'gestures.reset'), 'reset', 'resets')}`
              }
            ]}
          />
          <div class="group">
            <h3 class="group-title">Layouts in use</h3>
            <ul class="rows">
              {#each report.gestures as g (g.value)}
                <li>
                  <span class="layout">{layoutName(g.value)}</span>
                  <span class="value">{plural(g.installs, 'phone', 'phones')}</span>
                </li>
              {/each}
            </ul>
          </div>
        </Panel>

        <Panel title="Audio">
          <Shares title="Source" rows={audioSources} />
          <Shares title="What was played" rows={audioSlots} />
          <div class="group">
            <Facts
              items={[
                { label: 'Start time', value: timing(totals?.timings.audioStartMs) },
                { label: 'Plays that failed to start', value: formatCount(c(totals, 'audio.failed')) }
              ]}
            />
          </div>
        </Panel>
      </div>

      <Panel title="Listen" note="Listen counts only these while it is open (decisions 0050, 0064 and 0071).">
        <Facts
          items={[
            {
              label: 'Opened',
              value: formatCount(c(totals, 'listen.opened')),
              note: `${plural(c(totals, 'listen.locked'), 'time', 'times')} while still locked`
            },
            {
              label: 'Passes started',
              value: formatCount(c(totals, 'listen.started')),
              note: `${formatCount(c(totals, 'listen.resumed'))} resumed from a saved place`
            },
            { label: 'Passes played to the end', value: formatCount(c(totals, 'listen.finished')) },
            { label: 'Time playing', value: formatDuration(c(totals, 'listen.playMs')) },
            { label: 'Start time', value: timing(totals?.timings.listenStartMs) }
          ]}
        />
      </Panel>

      <Panel
        title="Speed on learners’ phones"
        note="Times are medians, with the time 9 in 10 stay under beneath. “On time” is the share of frames drawn within one and a half refresh intervals while the motion runs; above 99% feels smooth."
      >
        <div class="split">
          {#if !platforms.length}
            <p class="empty">No phone has reported its speed yet.</p>
          {:else}
            <ScrollTable label="Speed on learners’ phones" class="speed">
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  {#each platforms as [name] (name)}<th scope="col" class="num">
                      {PLATFORM_NAMES[name] ?? name}
                    </th>{/each}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Launch to first card</th>
                  {#each platforms as [name, s] (name)}{@render time(s.timings.launchMs)}{/each}
                </tr>
                {#each FRAME_KINDS as k (k)}
                  <tr>
                    <th scope="row">{FRAME_NAMES[k]} on time</th>
                    {#each platforms as [name, s] (name)}<td class="num">{onTime(s, k)}</td>{/each}
                  </tr>
                {/each}
                <tr>
                  <th scope="row">Frames over 50&nbsp;ms</th>
                  {#each platforms as [name, s] (name)}
                    <td class="num">{formatCount(FRAME_KINDS.reduce((n, k) => n + c(s, `frames.${k}.severe`), 0))}</td>
                  {/each}
                </tr>
                <tr>
                  <th scope="row">Saving a rating</th>
                  {#each platforms as [name, s] (name)}{@render time(s.timings.saveMs)}{/each}
                </tr>
                <tr>
                  <th scope="row">Tap to next frame</th>
                  {#each platforms as [name, s] (name)}{@render time(s.timings.tapMs)}{/each}
                </tr>
                <tr>
                  <th scope="row">Displays</th>
                  {#each platforms as [name, s] (name)}
                    <td class="num">
                      {[60, 90, 120]
                        .filter((hz) => c(s, `display.hz${hz}`))
                        .map((hz) => `${hz}\u00a0Hz`)
                        .join(', ') || '–'}
                    </td>
                  {/each}
                </tr>
              </tbody>
            </ScrollTable>
          {/if}
          <div class="group">
            <Facts
              items={[
                {
                  label: 'Launches without a connection',
                  value: `${formatCount(c(totals, 'launch.offline'))} of ${formatCount(c(totals, 'launch.count'))}`
                },
                { label: 'Launches that moved to a newer release', value: formatCount(c(totals, 'update.adopted')) },
                ...(c(totals, 'loaf.count')
                  ? [
                      {
                        label: 'Long animation frames on Android',
                        value: formatCount(c(totals, 'loaf.count')),
                        note: `${formatDuration(c(totals, 'loaf.ms'))} in total`
                      }
                    ]
                  : []),
                ...(c(totals, 'usage.droppedDays')
                  ? [
                      {
                        label: 'Days of statistics dropped',
                        value: formatCount(c(totals, 'usage.droppedDays')),
                        note: 'After 45 days without a connection'
                      }
                    ]
                  : [])
              ]}
            />
          </div>
        </div>
      </Panel>

      <Panel title="Learners" note="Learners who share usage statistics, the most recent report first.">
        {#if report.learners.length || !report.sharing}
          <ScrollTable label="Learners">
            <thead>
              <tr>
                <th scope="col">Learner</th>
                <th scope="col" class="num">Active days</th>
                <th scope="col" class="num">Sessions</th>
                <th scope="col" class="num">Time in use</th>
                <th scope="col" class="num">Reviews</th>
                <th scope="col">Phone</th>
                <th scope="col">Release</th>
                <th scope="col">Last upload</th>
              </tr>
            </thead>
            <tbody>
              {#each report.learners as l (l.email)}
                <tr>
                  <td class="learner">
                    <EmailAddress address={l.email} />{#if l.installs > 1}
                      <span class="badge">{l.installs} phones</span>{/if}
                  </td>
                  <td class="num">{l.activeDays}</td>
                  <td class="num">{formatCount(l.sessions)}</td>
                  <td class="num">{formatDuration(l.activeMs)}</td>
                  <td class="num">{formatCount(l.reviews)}</td>
                  <td class="nowrap">{PLATFORM_NAMES[l.platform ?? ''] ?? '–'}</td>
                  <td class="nowrap">{l.release ? releaseName(l.release) : '–'}</td>
                  <td class="nowrap">{wrappingDate(l.lastUploadAt)}</td>
                </tr>
              {/each}
            </tbody>
          </ScrollTable>
        {/if}
        {#if !learnersDone}
          <button class="button" disabled={paging || loading} onclick={() => more(report!)}>
            {report.learners.length ? text.more : issues.showLearners}
          </button>
        {/if}
      </Panel>

      <Panel title={issues.hotSpots} note={issues.hotSpotsNote}>
        <div class="share-grid">
          <Shares title={issues.paths} rows={hotSpots(totals, 'path', 10)} />
          <Shares title={issues.taps} rows={hotSpots(totals, 'tap', 10)} />
          <Shares title={issues.exits} rows={hotSpots(totals, 'exit', 8)} />
        </div>
      </Panel>

      <Panel title="Phones and settings">
        <div class="share-grid">
          <Shares
            title="Installed or in a browser tab"
            rows={shares(report.standalone.map((r) => [formatLabel(r.value), r.installs]))}
          />
          <Shares
            title="Meaning language"
            rows={shares(report.explanations.map((r) => [formatLanguage(r.value), r.installs]))}
          />
          <Shares
            title="Release in use"
            rows={shares(report.releases.map((r) => [releaseName(r.value), r.installs]))}
          />
          <Shares title="Screens opened" rows={screens} />
          <Shares title="Choices changed" rows={choices} />
        </div>
      </Panel>

      <details class="panel notes" bind:open={notesOpen}>
        <summary>
          <span class="panel-title">What each number means</span>
          <span class="link" aria-hidden="true">{notesOpen ? 'Hide' : 'Show'}</span>
        </summary>
        <dl>
          {#each Object.entries(COUNTER_NOTES) as [name, note] (name)}
            <dt><code>{name}</code></dt>
            <dd>{note}</dd>
          {/each}
        </dl>
      </details>
    {/if}
  </div>
{:else if loading}
  <p class="meta" role="status">Loading usage statistics…</p>
{/if}

<style>
  /* Bar groups flow down two columns in a wide panel, each group whole, so a short group leaves no hole beside a
     long one */
  .share-grid {
    column-gap: 48px;
  }
  .share-grid :global(.group) {
    break-inside: avoid;
    margin: 0 0 28px;
  }
  @container (min-width: 50rem) {
    .share-grid {
      columns: 2;
    }
  }
  .share-grid + :global(.group) {
    margin-top: 0;
  }
  /* Speed: the table and the facts side by side in a wide panel, so the two platform columns stay near their rows */
  .split > :global(*) {
    min-width: 0;
    container-type: inline-size;
  }
  .split > :global(.group) {
    margin-top: 24px;
  }
  @container (min-width: 56rem) {
    .split {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 48px;
      align-items: start;
    }
    .split > :global(.group) {
      margin-top: 0;
    }
  }
  .pair {
    align-items: stretch;
  }
  .rows .value {
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  /* The row's words wrap, so its count stays on the right */
  .layout {
    flex: 1 1 0;
  }
  .learner .badge {
    margin-left: 8px;
  }
</style>
