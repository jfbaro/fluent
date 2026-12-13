<script lang="ts">
  /**
   * Usage statistics (docs/decisions/0011-usage-statistics.md): what learners do, how fast the app
   * is on their phones and what goes wrong. Counts and timings only; no card, note or answer is ever
   * uploaded, so none can appear here.
   */
  import type { UsageReport, UsageSummary, UsageTiming } from '@fluent/shared/api';
  import { COUNTER_NOTES, FRAME_KINDS, ratingsIn, type FrameKind } from '@fluent/shared/usage';
  import { api, ApiFailure } from './api.ts';
  import { utcDay } from '@fluent/shared/time';
  import { formatDate } from './format.ts';

  const PERIODS = [7, 30, 90] as const;
  const PLATFORM_NAMES: Record<string, string> = { ios: 'iPhone and iPad', android: 'Android', other: 'Other' };
  const FRAME_NAMES: Record<FrameKind, string> = { swipe: 'Swipes', nav: 'Screen changes', scroll: 'Library scroll' };
  /** Names of what a swipe did, today's two ratings and the actions from before decision 0030 */
  const ACTION_NAMES: Record<string, string> = {
    knew: 'Knew it',
    missed: 'Missed it',
    effortless: 'Effortless',
    recalled: 'Recalled',
    reallyHard: 'Really hard',
    hide: 'Hide'
  };

  let days = $state<(typeof PERIODS)[number]>(30);
  let report = $state<UsageReport | null>(null);
  let loading = $state(false);
  let error = $state('');
  let showTable = $state(false);
  let tip = $state<{ x: number; y: number; row: UsageReport['daily'][number] } | null>(null);

  async function load(period: number) {
    loading = true;
    error = '';
    try {
      report = await api<UsageReport>(`/api/v1/admin/usage?days=${period}`);
    } catch (err) {
      error = err instanceof ApiFailure ? err.message : 'Could not load usage statistics.';
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    void load(days);
  });

  const c = (s: UsageSummary | undefined, name: string) => s?.counters[name] ?? 0;
  const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');
  const num = (n: number) => new Intl.NumberFormat().format(Math.round(n));
  const hours = (ms: number) =>
    ms >= 3_600_000
      ? `${(ms / 3_600_000).toFixed(1)} h`
      : ms >= 60_000
        ? `${Math.round(ms / 60_000)} min`
        : ms > 0
          ? `${Math.round(ms / 1000)} s`
          : '0';
  const ms = (v: number | null) =>
    v === null
      ? '–'
      : v === Infinity
        ? 'slower than the last bucket'
        : v >= 60_000
          ? `≤ ${v / 60_000} min`
          : v >= 1000
            ? `≤ ${v / 1000} s`
            : `≤ ${v} ms`;
  const timing = (t: UsageTiming | undefined) =>
    t?.p50 === null || !t ? '–' : `${ms(t.p50)} median, ${ms(t.p90)} for 9 in 10`;
  const reviews = (s: UsageSummary | undefined) => (s ? ratingsIn(s.counters) : 0);
  const onTime = (s: UsageSummary | undefined, kind: FrameKind) => {
    const total = c(s, `frames.${kind}.total`);
    return total ? pct(total - c(s, `frames.${kind}.slow`), total) : '–';
  };
  const layout = (value: string) =>
    value === 'unknown'
      ? 'Not reported yet'
      : value
          .split(',')
          .map((a, i) => `${['Left', 'Right', 'Up', 'Down'][i]}: ${ACTION_NAMES[a] ?? a}`)
          .join(' · ');

  const totals = $derived(report?.totals);
  const reviewCount = $derived(reviews(totals));
  const activeLearners = $derived(report?.learners.filter((l) => l.activeDays > 0).length ?? 0);
  /** Every day of the period, so quiet days show as gaps on an honest time axis */
  const series = $derived.by(() => {
    if (!report) return [];
    const byDay = new Map(report.daily.map((d) => [d.day, d]));
    const start = Date.parse(`${report.from}T00:00:00Z`);
    return Array.from({ length: report.days }, (_, i) => {
      const day = utcDay(start + i * 86_400_000);
      return byDay.get(day) ?? { day, learners: 0, sessions: 0, activeMs: 0, reviews: 0 };
    });
  });
  const maxDaily = $derived(Math.max(1, ...series.map((d) => d.reviews)));
  const platforms = $derived(Object.entries(report?.platforms ?? {}) as [string, UsageSummary][]);

  function bars(entries: [string, number][]): { label: string; value: number; share: number }[] {
    const total = entries.reduce((n, [, v]) => n + v, 0);
    return entries.map(([label, value]) => ({ label, value, share: total ? value / total : 0 }));
  }

  /** Ratings from before decision 0030 show only while the period still holds some */
  const outcomes = $derived(
    bars(
      (
        [
          ['Knew it', c(totals, 'rate.knew')],
          ['Missed it', c(totals, 'rate.missed')],
          ['Know it by heart', c(totals, 'rate.known')],
          ['Effortless (before two ratings)', c(totals, 'rate.effortless')],
          ['Recalled (before two ratings)', c(totals, 'rate.recalled')],
          ['Really hard (before two ratings)', c(totals, 'rate.reallyHard')]
        ] as [string, number][]
      ).filter(([, n], i) => i < 3 || n > 0)
    )
  );
  const inputs = $derived(
    bars(
      (
        [
          ['Swipe', c(totals, 'via.swipe')],
          ['Buttons on the card', c(totals, 'via.button')],
          ['Keyboard', c(totals, 'via.key')],
          ['Review sheet (before two ratings)', c(totals, 'via.menu')]
        ] as [string, number][]
      ).filter(([, n], i) => i < 3 || n > 0)
    )
  );
  const reveals = $derived(
    bars([
      ['Tap on the card', c(totals, 'reveal.tap')],
      ['Swipe on the front (before front swipes rated)', c(totals, 'reveal.swipe')],
      ['Show meaning', c(totals, 'reveal.button')],
      ['Keyboard', c(totals, 'reveal.key')]
    ])
  );
  const dayparts = $derived(
    bars([
      ['Morning (5 to 12)', c(totals, 'daypart.morning')],
      ['Afternoon (12 to 18)', c(totals, 'daypart.afternoon')],
      ['Evening (18 to 23)', c(totals, 'daypart.evening')],
      ['Night (23 to 5)', c(totals, 'daypart.night')]
    ])
  );
  /** Up is Know it by heart since decision 0059; down existed only before 0030 and shows while the period holds some */
  const directions = $derived(
    bars(
      (
        [
          ['Left', c(totals, 'swipe.left')],
          ['Right', c(totals, 'swipe.right')],
          ['Up', c(totals, 'swipe.up')],
          ['Down (before two ratings)', c(totals, 'swipe.down')]
        ] as [string, number][]
      ).filter(([, n], i) => i < 3 || n > 0)
    )
  );
  const audioSources = $derived(
    bars([
      ['Recorded clip', c(totals, 'audio.recorded')],
      ['Device voice', c(totals, 'audio.voice')]
    ])
  );
  const audioSlots = $derived(
    bars([
      ['Expression', c(totals, 'audio.term')],
      ['Meaning', c(totals, 'audio.meaning')],
      ['Example', c(totals, 'audio.example')]
    ])
  );
  const screens = $derived(
    bars(
      Object.entries(totals?.counters ?? {})
        .filter(([k]) => k.startsWith('screen.'))
        .map(([k, v]) => [k.slice(7), v] as [string, number])
        .sort((a, b) => b[1] - a[1])
    )
  );

  function showTip(e: PointerEvent | FocusEvent, row: UsageReport['daily'][number]) {
    const el = e.currentTarget as HTMLElement;
    const box = el.getBoundingClientRect();
    const frame = el.closest('.chart')!.getBoundingClientRect();
    tip = { x: box.left - frame.left + box.width / 2, y: box.top - frame.top, row };
  }
</script>

{#snippet distribution(title: string, rows: { label: string; value: number; share: number }[])}
  <div class="dist">
    <h3>{title}</h3>
    {#if rows.every((r) => r.value === 0)}
      <p class="muted">No data yet.</p>
    {:else}
      <ul>
        {#each rows as r (r.label)}
          <li>
            <span class="dist-label">{r.label}</span>
            <span class="dist-track" aria-hidden="true">
              <span class="dist-bar" style:width="{Math.max(r.share * 100, r.value ? 1.5 : 0)}%"></span>
            </span>
            <span class="dist-value">
              <strong>{Math.round(r.share * 100)}%</strong> <span class="muted">{num(r.value)}</span>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/snippet}

<div class="filters" role="group" aria-label="Period">
  {#each PERIODS as p (p)}
    <button class="chip" class:active={days === p} aria-pressed={days === p} onclick={() => (days = p)}>
      Last {p} days
    </button>
  {/each}
  <a class="chip" href="/api/v1/admin/usage/export?days={days}" download>Export JSON</a>
</div>

{#if error}<p class="error" role="alert">{error}</p>{/if}

{#if report}
  <div class="usage" class:refreshing={loading}>
    <section class="grid">
      <div class="card stat"><span class="muted">Active learners</span><strong>{activeLearners}</strong></div>
      <div class="card stat"><span class="muted">Sessions</span><strong>{num(c(totals, 'session.count'))}</strong></div>
      <div class="card stat">
        <span class="muted">Time in use</span><strong>{hours(c(totals, 'session.activeMs'))}</strong>
      </div>
      <div class="card stat"><span class="muted">Reviews</span><strong>{num(reviewCount)}</strong></div>
    </section>

    {#if !report.daily.length}
      <div class="card">
        <h2>No statistics yet</h2>
        <p class="muted">
          Phones upload about once a day, the first time at launch. Learners who switched statistics off in Settings ›
          Advanced never appear here.
        </p>
      </div>
    {:else}
      <div class="card">
        <div class="head-row">
          <h2>Reviews per day</h2>
          <button class="link" onclick={() => (showTable = !showTable)} aria-expanded={showTable}>
            {showTable ? 'Show chart' : 'Show as table'}
          </button>
        </div>
        {#if showTable}
          <table class="table">
            <thead><tr><th>Day</th><th>Learners</th><th>Sessions</th><th>Time in use</th><th>Reviews</th></tr></thead>
            <tbody>
              {#each report.daily as d (d.day)}
                <tr>
                  <td>{d.day}</td><td>{d.learners}</td><td>{d.sessions}</td><td>{hours(d.activeMs)}</td><td>
                    {d.reviews}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <div class="chart" role="group" aria-label="Reviews per day" onpointerleave={() => (tip = null)}>
            {#each series as d (d.day)}
              <button
                class="col"
                aria-label="{d.day}: {d.reviews} reviews, {d.learners} learners"
                onpointerenter={(e) => showTip(e, d)}
                onfocus={(e) => showTip(e, d)}
                onblur={() => (tip = null)}
              >
                <span class="col-bar" style:height="{(d.reviews / maxDaily) * 100}%"></span>
              </button>
            {/each}
            {#if tip}
              <div class="tip" style:left="{tip.x}px" style:top="{tip.y}px" role="status">
                <strong>{tip.row.reviews} reviews</strong>
                <span>{tip.row.day}</span>
                <span>{tip.row.learners} learners · {tip.row.sessions} sessions · {hours(tip.row.activeMs)}</span>
              </div>
            {/if}
          </div>
          <div class="axis muted"><span>{series[0]?.day}</span><span>{series.at(-1)?.day}</span></div>
        {/if}
      </div>

      <div class="card">
        <h2>Study</h2>
        <div class="dists">
          {@render distribution('Ratings', outcomes)}
          {@render distribution('How ratings and hides were given', inputs)}
          {@render distribution('Swipes by direction', directions)}
          {@render distribution('How cards were turned over', reveals)}
          {@render distribution('When sessions start (local time)', dayparts)}
        </div>
        <ul class="facts">
          <li><strong>{pct(c(totals, 'rate.new'), reviewCount)}</strong> of ratings were for new cards</li>
          <li>
            <strong>{num(c(totals, 'undo.count'))}</strong> undos ({pct(
              c(totals, 'undo.count'),
              reviewCount + c(totals, 'hide.count')
            )} of ratings and hides)
          </li>
          <li><strong>{num(c(totals, 'hide.count'))}</strong> cards hidden</li>
          <li><strong>{num(c(totals, 'swipe.cancelled'))}</strong> swipes released short and returned to rest</li>
          <li><strong>{num(c(totals, 'study.done'))}</strong> days with the plan finished</li>
          <li><strong>{num(c(totals, 'study.translate'))}</strong> translations opened</li>
          <li>
            <strong>
              {pct(c(totals, 'recall.reviewed') - c(totals, 'recall.forgotten'), c(totals, 'recall.reviewed'))}
            </strong>
            actual recall on due learned cards ({num(c(totals, 'recall.reviewed'))} ratings), to compare with the retention
            target
          </li>
          <li>Time to recall before Show meaning: <strong>{timing(totals?.timings.thinkMs)}</strong></li>
          <li>Session length: <strong>{timing(totals?.timings.sessionMs)}</strong></li>
        </ul>
      </div>

      <div class="card">
        <h2>Gestures</h2>
        <ul class="facts">
          <li>
            Tips shown again <strong>{num(c(totals, 'tips.replayed'))}</strong> times; the note about two ratings shown
            <strong>{num(c(totals, 'note.twoRatings'))}</strong> times
          </li>
          {#if c(totals, 'guide.shown') + c(totals, 'guide.replayed') > 0}
            <li>
              Before two ratings: the arrow guide shown on first use <strong>{num(c(totals, 'guide.shown'))}</strong>
              times, replayed <strong>{num(c(totals, 'guide.replayed'))}</strong> times
            </li>
          {/if}
          <li>
            <strong>{num(c(totals, 'gestures.changed'))}</strong> layout changes,
            <strong>{num(c(totals, 'gestures.reset'))}</strong> resets
          </li>
        </ul>
        <h3>Layouts in use</h3>
        <ul class="list">
          {#each report.gestures as g (g.value)}
            <li>
              <span class="grow">{layout(g.value)}</span><span class="pill">
                {g.installs}
                {g.installs === 1 ? 'phone' : 'phones'}
              </span>
            </li>
          {/each}
        </ul>
      </div>

      <div class="card">
        <h2>Audio</h2>
        <div class="dists">
          {@render distribution('Source', audioSources)}
          {@render distribution('What was played', audioSlots)}
        </div>
        <ul class="facts">
          <li>Start time: <strong>{timing(totals?.timings.audioStartMs)}</strong></li>
          <li><strong>{num(c(totals, 'audio.failed'))}</strong> plays failed to start</li>
        </ul>
      </div>

      <div class="card">
        <h2>Speed on learners’ phones</h2>
        <p class="muted">
          “On time” is the share of frames drawn within one and a half refresh intervals while the motion runs. Above
          99% feels smooth.
        </p>
        <!-- A table that scrolls sideways must be reachable by keyboard (WCAG 2.1.1) -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="table-wrap" tabindex="0" role="region" aria-label="Speed on learners’ phones">
          <table class="table">
            <thead>
              <tr>
                <th>Platform</th>
                <th>Launch to first card</th>
                {#each FRAME_KINDS as k (k)}<th>{FRAME_NAMES[k]} on time</th>{/each}
                <th>Frames over 50 ms</th>
                <th>Saving a rating</th>
                <th>Displays</th>
              </tr>
            </thead>
            <tbody>
              {#each platforms as [name, s] (name)}
                <tr>
                  <td>{PLATFORM_NAMES[name] ?? name}</td>
                  <td>{timing(s.timings.launchMs)}</td>
                  {#each FRAME_KINDS as k (k)}<td>{onTime(s, k)}</td>{/each}
                  <td>{num(FRAME_KINDS.reduce((n, k) => n + c(s, `frames.${k}.severe`), 0))}</td>
                  <td>{timing(s.timings.saveMs)}</td>
                  <td>
                    {[60, 90, 120]
                      .filter((hz) => c(s, `display.hz${hz}`))
                      .map((hz) => `${hz} Hz`)
                      .join(', ') || '–'}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <ul class="facts">
          <li>
            <strong>{num(c(totals, 'launch.offline'))}</strong> of {num(c(totals, 'launch.count'))} launches had no connection
          </li>
          <li><strong>{num(c(totals, 'update.adopted'))}</strong> launches moved to a newer release</li>
          {#if c(totals, 'loaf.count')}<li>
              <strong>{num(c(totals, 'loaf.count'))}</strong> long animation frames on Android ({hours(
                c(totals, 'loaf.ms')
              )} in total)
            </li>{/if}
          {#if c(totals, 'usage.droppedDays')}<li>
              <strong>{num(c(totals, 'usage.droppedDays'))}</strong> days of statistics were dropped after 45 days without
              a connection
            </li>{/if}
        </ul>
      </div>

      <div class="card">
        <h2>Learners</h2>
        <!-- A table that scrolls sideways must be reachable by keyboard (WCAG 2.1.1) -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="table-wrap" tabindex="0" role="region" aria-label="Learners">
          <table class="table">
            <thead>
              <tr>
                <th>Learner</th><th>Active days</th><th>Sessions</th><th>Time in use</th><th>Reviews</th><th>
                  Phone
                </th><th>Release</th><th>Last upload</th>
              </tr>
            </thead>
            <tbody>
              {#each report.learners as l (l.email)}
                <tr>
                  <td>
                    {l.email}{#if l.installs > 1}
                      <span class="pill">{l.installs} phones</span>{/if}
                  </td>
                  <td>{l.activeDays}</td>
                  <td>{l.sessions}</td>
                  <td>{hours(l.activeMs)}</td>
                  <td>{l.reviews}</td>
                  <td>{PLATFORM_NAMES[l.platform ?? ''] ?? '–'}</td>
                  <td>{l.release ?? '–'}</td>
                  <td>{formatDate(l.lastUploadAt)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h2>Phones and settings</h2>
        <div class="dists">
          {@render distribution(
            'Installed or in a browser tab',
            bars(report.standalone.map((r) => [r.value, r.installs]))
          )}
          {@render distribution('Meaning language', bars(report.explanations.map((r) => [r.value, r.installs])))}
          {@render distribution('Release in use', bars(report.releases.map((r) => [r.value, r.installs])))}
          {@render distribution('Screens opened', screens.slice(0, 8))}
        </div>
      </div>

      <div class="card">
        <h2>Errors</h2>
        {#if !report.errors.length}
          <p class="muted">No errors reported in this period.</p>
        {:else}
          <ul class="list">
            {#each report.errors as e (e.message + e.source)}
              <li>
                <span class="grow">
                  <strong>{e.message}</strong><br /><span class="muted">
                    {e.source || 'unknown source'} · {e.learners}
                    {e.learners === 1 ? 'learner' : 'learners'}
                  </span>
                </span><span class="pill">{num(e.count)}×</span>
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <details class="card notes">
        <summary>What each number means</summary>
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
  <p class="muted">Loading usage statistics…</p>
{/if}

<style>
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 14px;
  }
  .usage.refreshing {
    opacity: 0.55;
    transition: opacity var(--dur-fast);
  }
  h3 {
    margin: 14px 0 8px;
    font-size: 16px;
  }
  .chart {
    position: relative;
    height: 180px;
    display: flex;
    align-items: flex-end;
    gap: 2px;
    border-bottom: 1px solid var(--line);
  }
  .col {
    flex: 1;
    height: 100%;
    display: flex;
    align-items: flex-end;
    padding: 0;
    border: 0;
    background: none;
    min-width: 0;
  }
  .col-bar {
    display: block;
    width: 100%;
    max-width: 28px;
    margin: 0 auto;
    min-height: 2px;
    border-radius: 4px 4px 0 0;
    background: var(--chart-bar);
  }
  .col:hover .col-bar,
  .col:focus-visible .col-bar {
    filter: brightness(1.15);
  }
  .tip {
    position: absolute;
    transform: translate(-50%, calc(-100% - 8px));
    display: grid;
    gap: 2px;
    padding: 8px 12px;
    border-radius: 10px;
    background: var(--surface);
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.16);
    font-size: 13px;
    color: var(--ink-2);
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }
  .tip strong {
    color: var(--ink);
    font-size: 15px;
  }
  .axis {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    margin-top: 6px;
  }
  .dists {
    display: grid;
    gap: 8px 24px;
  }
  .dist ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .dist li {
    display: grid;
    grid-template-columns: minmax(90px, 1fr) 2fr auto;
    align-items: center;
    gap: 10px;
    font-size: 15px;
  }
  .dist-track {
    height: 10px;
    border-radius: 4px;
    background: var(--chip);
    overflow: hidden;
  }
  .dist-bar {
    display: block;
    height: 100%;
    border-radius: 4px;
    background: var(--chart-bar);
  }
  .dist-value {
    text-align: right;
    white-space: nowrap;
  }
  .facts {
    margin: 14px 0 0;
    padding-left: 18px;
    display: grid;
    gap: 6px;
    color: var(--ink-2);
  }
  .facts strong {
    color: var(--ink);
  }
  .notes summary {
    cursor: pointer;
    font-weight: 600;
  }
  .notes dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 6px 14px;
    font-size: 14px;
  }
  .notes dd {
    margin: 0;
    color: var(--ink-2);
  }
  @media (min-width: 900px) {
    .dists {
      grid-template-columns: repeat(2, 1fr);
    }
  }
</style>
