<script module lang="ts">
  /** Read the local list and its verified indexes on a tap. Only an open list needs the audio indexes. */
  import { app } from '../lib/app.svelte.ts';
  import { listenAccess, readListenSource } from '../lib/listen/listen-entry.ts';
  import { listen } from '../lib/listen/listen-player.svelte.ts';
  import type { UserDb } from '../lib/storage/db.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import { tabRead } from '../lib/tab-read.ts';
  import { playerCode } from '../lib/listen/player-code.ts';

  export const listenRead = tabRead(async (db: UserDb) => {
    const source = await readListenSource(db, study.states);
    const access = listenAccess(source.misses);
    const saved =
      access.open && db === app.db ? (await Promise.all([listen.savedPlace(), listen.prepareIndexes()]))[0] : null;
    return { source, access, saved };
  });
</script>

<script lang="ts">
  /**
   * Listen's first screen (decisions 0050, 0051, 0071 and 0099): the learner's pass, how long it lasts and the choices,
   * or why it cannot play yet. The pass plays missed expressions then the chosen topics. It prepares the
   * first expression while it is open, so Play starts at once; Resume picks up the pass where it stopped, and Start
   * from the beginning starts a new pass. The choices (think time, speed, guidance, order) show on the first screen only
   * until a pass has played; after that the top bar's icon opens them in Settings › Listen (decision 0144).
   */
  import ExpressionTitle from '../components/ExpressionTitle.svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Icon from '../components/Icon.svelte';
  import ListenChoices from '../components/ListenChoices.svelte';
  import ProgressBar from '../components/ProgressBar.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { card, currentRelease } from '../lib/study/content.ts';
  import { formatNumber, languageName, t } from '../lib/i18n/i18n.svelte.ts';
  import { ListenProblem, type ProblemKind } from '../lib/listen/listen-media.ts';
  import {
    currentPass,
    missesLeftOut,
    newPlace,
    newSeed,
    passOrder,
    poolOf,
    type PassOrder,
    type PassPlace
  } from '../lib/listen/listen-pass.ts';
  import { UNLOCK_CARDS } from '../lib/listen/listen-selection.ts';
  import type { Opening } from '../lib/listen/listen-script.ts';
  import { overflows } from '../lib/overflow.ts';
  import { router, type Route } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { fitText } from '@fluent/shared/fit-text';
  import { joinMeta } from '@fluent/shared/typeset';
  import { usage } from '../lib/usage/usage.ts';
  import type { ListenLocale } from '@fluent/shared/release';
  import { onDestroy, untrack } from 'svelte';

  interface Ready {
    kind: 'ready';
    order: PassOrder;
    place: PassPlace;
    /** Real seconds of the whole pass at the chosen speed and wait */
    seconds: number;
    /** Missed expressions left out because one of their recordings is not published yet */
    leftOut: number;
  }

  type View =
    | { kind: 'loading' }
    | { kind: 'locked'; have: number }
    | { kind: 'problem'; problem: ProblemKind; language: ListenLocale | null }
    | Ready;

  // Raw: the pass's place goes to the player, which saves it in IndexedDB and updates it as the pass plays
  let view = $state.raw<View>({ kind: 'loading' });
  const visit = untrack(() => router.route);
  let loads = 0;
  // Back can reverse the slide and reuse the setup. Hold the form for the outgoing visit only.
  let start = $state.raw<{ from: Route; firstUse: boolean } | null>(null);
  const openingPlayer = $derived(
    start && (router.route === start.from || router.route.name !== 'listen') ? start : null
  );
  let left = false;
  onDestroy(() => (left = true));
  /** The last start, for Try again */
  let attempt: { order: PassOrder; place: PassPlace; opening: Opening } | null = null;

  function problemOf(err: unknown): View {
    const p = err instanceof ListenProblem ? err : null;
    return { kind: 'problem', problem: p?.kind ?? 'failed', language: p?.language ?? null };
  }

  /** A new pass opens with the welcome; a pass that has played some picks up where it stopped */
  const openingOf = (order: PassOrder): Opening => (order.fresh ? 'welcome' : 'resume.session');

  /** The pass of now for a place: the next pass when one ends, or this one after Shuffle changed */
  async function rank(place: PassPlace): Promise<PassOrder | null> {
    const db = app.db;
    if (!db) return null;
    const source = await readListenSource(db, study.states);
    return passOrder(poolOf(source, place.seed, listen.playable), place, settings.prefs.listenShuffle);
  }

  async function load(): Promise<void> {
    const db = app.db;
    if (!db) return;
    const request = ++loads;
    const current = () => !left && request === loads && app.db === db;
    try {
      const { source, access, saved } = await listenRead.take(
        visit,
        db,
        untrack(() => study.revision)
      );
      if (!current()) return;
      if (!access.open) {
        view = { kind: 'locked', have: access.have };
        usage.listen('locked');
        return;
      }
      await listen.openRecordings();
      if (!current()) return;
      const shuffle = settings.prefs.listenShuffle;
      const { order, place } = currentPass(source, saved, shuffle, listen.playable, Date.now(), newSeed);
      if (!order.cards.length) throw listen.missing();
      const leftOut = missesLeftOut(source, listen.playable);
      view = { kind: 'ready', order, place, seconds: listen.length(order.cards), leftOut };
      listen.preload(order, place, openingOf(order));
    } catch (err) {
      if (current()) view = problemOf(err);
    }
  }

  $effect(() => void load());

  // The length depends on the choices: recount it when they change (and only then, not when the view does). A
  // changed Shuffle orders the missed expressions again.
  let shuffledView = settings.prefs.listenShuffle;
  $effect(() => {
    void settings.prefs.listenThink;
    void settings.prefs.listenSpeed;
    void settings.prefs.listenGuidance;
    const shuffle = settings.prefs.listenShuffle;
    const v = untrack(() => view);
    if (shuffle !== shuffledView) {
      shuffledView = shuffle;
      if (!listen.resumable) return void load();
    }
    if (v.kind !== 'ready') return;
    view = { ...v, seconds: listen.length(v.order.cards) };
  });

  /** Call from the tap: the phone lets the pass play once its first expression is ready */
  async function begin(order: PassOrder, place: PassPlace, opening: Opening) {
    if (openingPlayer) return;
    const from = router.route;
    start = { from, firstUse: !settings.prefs.listenStarted };
    attempt = { order, place, opening };
    try {
      // The sound is asked for first, still inside the tap; the player's code comes while it is prepared (R510)
      listen.unlock();
      void playerCode();
      if (await listen.start(order, place, opening, rank)) {
        await playerCode();
        if (!left && router.route === from) router.go('/listen/player');
        return;
      }
    } catch (err) {
      if (!left && router.route === from) view = problemOf(err);
    }
    if (start?.from === from) start = null;
  }

  function listenInEnglish() {
    listen.useEnglishAudio();
    view = { kind: 'loading' };
    void load();
  }

  function retry() {
    view = { kind: 'loading' };
    if (!attempt) return void load();
    const { order, place, opening } = attempt;
    // A saved place that failed to start says, once ready, that it picks up again.
    void begin(order, place, opening === 'resume.session' ? 'resume.retry' : opening);
  }

  function play(v: Ready) {
    if (openingPlayer) return;
    if (listen.resumable) {
      void listen.play();
      // A pass that played in this session already has the player's code
      router.go('/listen/player');
    } else void begin(v.order, v.place, openingOf(v.order));
  }

  /** Start from the beginning: a new pass, with every missed expression at the front again */
  async function fromBeginning() {
    const from = router.route;
    listen.unlock();
    view = { kind: 'loading' };
    const db = app.db;
    if (!db) return;
    try {
      const source = await readListenSource(db, study.states);
      if (left || router.route !== from || db !== app.db) return;
      const place = newPlace(newSeed(), Date.now());
      const order = passOrder(poolOf(source, place.seed, listen.playable), place, settings.prefs.listenShuffle);
      if (!order) throw listen.missing();
      attempt = { order, place, opening: 'resume.restart' };
      void playerCode();
      const started = await listen.start(order, place, 'resume.restart', rank);
      if (started) await playerCode();
      if (started && !left && router.route === from) router.go('/listen/player');
    } catch (err) {
      view = problemOf(err);
    }
  }

  const length = (count: number, seconds: number) => {
    const minutes = Math.round(seconds / 60);
    return joinMeta([
      count === 1 ? t('oneExpression') : t('manyExpressions', { n: formatNumber(count) }),
      seconds < 60
        ? t('underAMinute')
        : minutes < 60
          ? t('aboutMinutes', { n: minutes })
          : minutes % 60 === 0
            ? t('aboutHours', { h: minutes / 60 })
            : t('aboutHoursMinutes', { h: Math.floor(minutes / 60), m: minutes % 60 })
    ]);
  };

  /** Where the pass stopped: the expression, named, and its place in the list (decision 0187) */
  const resumeAt = $derived.by(() => {
    const at =
      !openingPlayer && listen.resumable
        ? { cards: listen.list, i: Math.max(0, listen.track) }
        : view.kind === 'ready' && !view.order.fresh
          ? { cards: view.order.cards, i: view.order.from }
          : null;
    if (!at) return null;
    const id = at.cards[at.i];
    return {
      term: id ? card(id)?.t : undefined,
      percent: (100 * (at.i + 1)) / Math.max(1, at.cards.length),
      place: t('listenPlace', { i: formatNumber(at.i + 1), n: formatNumber(at.cards.length) })
    };
  });

  /** The missed expressions waiting at the front of the pass */
  const missedText = (n: number) =>
    n === 0
      ? t('listenNoMissedWaiting')
      : n === 1
        ? t('listenMissedFirstOne')
        : t('listenMissedFirstMany', { n: formatNumber(n) });

  const problemText = (kind: ProblemKind, language: ListenLocale | null) =>
    kind === 'missing'
      ? t('audioMissing', { language: languageName(language ?? 'en') })
      : kind === 'offline'
        ? t('audioOffline')
        : kind === 'invalid'
          ? t('audioInvalid')
          : kind === 'storage'
            ? t('audioStorage')
            : t('listFailed');

  // Recordings can start before the player opens. Keep this visit's choices and busy button
  // through the outgoing slide. The next visit reflects listenStarted (0144).
  const firstUse = $derived(openingPlayer?.firstUse ?? !settings.prefs.listenStarted);
  const starting = $derived(!!openingPlayer || listen.stage === 'starting');
  /** Why the list cannot play: found on opening, or when Play tried to start it */
  const problem = $derived(
    listen.stage === 'problem' && listen.problem
      ? listen.problem
      : view.kind === 'problem'
        ? { kind: view.problem, language: view.language }
        : null
  );

  // With no connection, Try again could only fail again: the list waits for the connection and, once back online,
  // gets ready by itself. It plays nothing until the learner taps Play (decision 0187).
  const waitsForConnection = $derived(problem?.kind === 'offline');
  $effect(() => {
    if (!app.online || !waitsForConnection) return;
    untrack(() => {
      if (listen.stage === 'problem') listen.dispose();
      void load();
    });
  });
</script>

{#snippet savedPosition()}
  {#if resumeAt}
    <div class="resume">
      {#if resumeAt.term}
        <p class="paused caption">{t('listenPausedOn')}</p>
        <ExpressionTitle text={resumeAt.term} />
      {/if}
      <ProgressBar thin percent={resumeAt.percent} label={resumeAt.place} />
      <p class="fact">{resumeAt.place}</p>
    </div>
  {/if}
{/snippet}

{#snippet goToStudy()}
  <button class={problem ? 'btn-secondary' : 'btn-primary'} onclick={() => router.toTab('/')}>
    <ButtonLabel text={t('goToStudy')} />
  </button>
{/snippet}

<div class="screen">
  <TopBar title={t('listen')}>
    {#snippet right()}
      <button class="icon-btn" aria-label={t('listenSettings')} onclick={() => router.go('/settings/listen')}>
        <Icon name="sliders" size={28} />
      </button>
    {/snippet}
  </TopBar>
  <div class="surface">
    {#if problem}
      {@const p = { problem: problem.kind, language: problem.language }}
      {@const message = problemText(p.problem, p.language)}
      {@const offerEnglish =
        p.problem === 'missing' && p.language === 'fr' && currentRelease()?.manifest.content.listen?.locales.en}
      <div class="scroll state" use:overflows>
        {#if offerEnglish}
          <p class="missing whole-words" role="alert" use:fitText={{ min: 0.65, text: message }}>
            {message}
          </p>
        {:else}
          <h2 class="state-title">{t('yourListeningList')}</h2>
          <p class="caption body" role="alert">{message}</p>
        {/if}
        {#if p.problem === 'missing'}<p class="caption body muted">
            {offerEnglish ? t('englishAudioHint') : t('audioMissingHint')}
          </p>{:else if p.problem === 'offline'}<p class="caption body muted">{t('audioOfflineHint')}</p>{/if}
      </div>
      <div class="foot">
        {#if offerEnglish}
          <button class="btn-primary" onclick={listenInEnglish}><ButtonLabel text={t('listenInEnglish')} /></button>
        {:else if p.problem !== 'missing' && p.problem !== 'offline'}
          <button class="btn-primary" onclick={retry}>{t('tryAgain')}</button>
        {/if}
        {@render goToStudy()}
      </div>
    {:else if view.kind === 'loading'}
      <div class="scroll" class:state={!resumeAt} class:setup={!!resumeAt}>
        <h2 class="state-title">{t('yourListeningList')}</h2>
        {#if resumeAt}
          <p class="meta">
            <Icon name="headphones" size={24} />{length(listen.list.length, listen.length(listen.list))}
          </p>
          <p class="fact" role="status">{t('preparingAudio')}</p>
          {@render savedPosition()}
        {:else}
          <p class="caption body" role="status">{t('preparingAudio')}</p>
        {/if}
      </div>
    {:else if view.kind === 'locked'}
      <div class="scroll state" use:overflows>
        <span class="state-mark" aria-hidden="true">
          <ProgressRing value={view.have / UNLOCK_CARDS} size={80} />
          <Icon name="headphones" size={32} />
        </span>
        <h2 class="state-title">{t('yourListeningList')}</h2>
        <p class="count">{t('listenLockedProgress', { n: view.have })}</p>
        <p class="caption body">{t('listenLockedBody', { label: t('missedIt') })}</p>
      </div>
      <div class="foot">{@render goToStudy()}</div>
    {:else if view.kind === 'ready'}
      {@const v = view}
      <!-- Past the first use nothing inside can take focus, so the area takes it, for a keyboard to scroll (0256, R382) -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        class="scroll setup"
        role="region"
        aria-label={t('yourListeningList')}
        tabindex={firstUse ? undefined : 0}
        use:overflows
      >
        <h2 class="state-title">{t('yourListeningList')}</h2>
        <p class="meta"><Icon name="headphones" size={24} />{length(v.order.cards.length, v.seconds)}</p>
        {#if firstUse}<p class="lead">{v.order.cards.length === 1 ? t('listenSingle') : t('listenReady')}</p>{/if}
        <p class="fact">{missedText(v.order.missed)}</p>
        {#if v.leftOut === 1}<p class="fact">{t('listenLeftOutOne')}</p>
        {:else if v.leftOut > 1}<p class="fact">{t('listenLeftOutMany', { n: v.leftOut })}</p>{/if}
        {@render savedPosition()}
        {#if firstUse}
          <ListenChoices compact onchange={() => listen.choicesChanged()} />
          <p class="fact">{t('noStudyChange')} {t('listenChoicesLater')}</p>
        {/if}
      </div>
      <div class="foot">
        <button class="btn-primary" disabled={starting} aria-busy={starting} onclick={() => play(v)}>
          <Icon name="play" size={24} /><ButtonLabel
            text={starting ? t('preparingAudio') : resumeAt ? t('resumeList') : t('playMyList')}
          />
        </button>
        {#if resumeAt}
          <button class="btn-secondary" disabled={starting} onclick={() => void fromBeginning()}>
            <ButtonLabel text={t('startFromBeginning')} />
          </button>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .setup {
    padding-top: calc(4 * var(--grid));
  }
  .missing {
    margin: 0;
    font-weight: 600;
    line-height: 1.2;
    font-size: calc(var(--fs-row) * var(--fit, 1));
  }
  .state,
  .resume {
    display: flex;
    flex-direction: column;
    gap: calc(4 * var(--grid));
  }
  .resume {
    margin-top: var(--section-gap);
    padding-top: var(--section-gap);
    border-top: var(--hairline) solid var(--line);
  }
  .state-mark {
    background: none;
    grid-template: 100% / 100%;
  }
  .state-mark :global(svg) {
    grid-area: 1 / 1;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: calc(2 * var(--grid));
    margin: var(--text-gap) 0 0;
    font-size: var(--fs-callout);
    font-weight: 600;
    letter-spacing: var(--track-small);
    font-variant-numeric: tabular-nums;
  }
  .meta :global(svg) {
    color: var(--accent);
    flex: none;
  }
  .state .body,
  .resume .fact {
    margin: 0;
  }
  .body:first-of-type {
    color: var(--ink);
  }
  .count {
    color: var(--accent-text);
    margin: 0;
    font-size: var(--fs-row);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .lead + .fact {
    margin-top: 0;
  }
  .setup > .fact:last-child {
    margin-top: calc(4 * var(--grid));
  }
  .lead,
  .fact {
    margin: calc(2 * var(--grid)) 0 0;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    line-height: 1.35;
    color: var(--ink-2);
  }
</style>
