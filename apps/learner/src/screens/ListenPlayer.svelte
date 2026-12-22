<script lang="ts">
  /**
   * Listen's player (decisions 0050, 0051, 0071, 0099 and 0533): the expression, a compact countdown while the learner
   * recalls it, then its meaning and English example, with Previous, Play or Pause and Next always in the same place. It
   * opens silent, on the expression the pass stopped on, or on what Listen is the first time; Play starts it there and
   * Start from the beginning starts a new pass. The top bar shows the time of the stretch of listening the learner is in,
   * as Study's shows the plan (decision 0521), Shuffle, which says what it did (decision 0187), the list, and the way to
   * Settings › Listen. The sound plays on with the screen locked, pass after pass; this screen only follows it.
   */
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import ExpressionTitle from '../components/ExpressionTitle.svelte';
  import Icon from '../components/Icon.svelte';
  import ListenMenu from '../components/ListenMenu.svelte';
  import ProgressBar from '../components/ProgressBar.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { card, exampleParts } from '../lib/study/content.ts';
  import { fitText } from '@fluent/shared/fit-text';
  import { app } from '../lib/app.svelte.ts';
  import { formatDuration, formatNumber, formatSpeed, t } from '../lib/i18n/i18n.svelte.ts';
  import { listen, type OrderChange } from '../lib/listen/listen-player.svelte.ts';
  import { stretchOf } from '../lib/listen/listen-time.ts';
  import { problemText } from '../lib/listen/problem-text.ts';
  import { DUR_SLOW_MS } from '../lib/motion.ts';
  import { overflows } from '../lib/overflow.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { meaningOf } from '../lib/i18n/translations.svelte.ts';
  import { joinMeta } from '@fluent/shared/typeset';
  import { untrack } from 'svelte';

  /** `ready`: the pass is on the player; before that its frame shows, so nothing moves when it comes */
  let { ready, leftOut }: { ready: boolean; leftOut: number } = $props();

  let menu = $state<{ anchor: HTMLButtonElement; think: boolean; keyboard: boolean } | null>(null);
  let queueOpen = $state(false);

  const playing = $derived(listen.stage === 'playing');
  /** Before the pass has sounded: Play starts it, and Previous and Next choose where */
  const silent = $derived(listen.stage === 'ready' || listen.stage === 'starting');
  const intro = $derived(listen.track < 0);
  const current = $derived(ready && !intro ? card(listen.list[listen.track]!) : undefined);
  const revealed = $derived(['meaning', 'example', 'repeat', 'closing'].includes(listen.phase));
  const meaning = $derived(current ? meaningOf(current, settings.prefs.explanations) : null);
  const parts = $derived(exampleParts(current));
  const count = $derived(listen.list.length);
  // The pass can run for a day, so the bar covers the hour the learner is in (decision 0521), and the times are those
  // since the pass began: "1 h 12 min" up to "2 h". The minutes change only when an expression begins, so nothing
  // moves as it counts.
  const plan = $derived(listen.plan(ready ? listen.list : []));
  const stretch = $derived(stretchOf(plan.starts, plan.total, listen.track));
  const done = $derived(formatDuration(Math.floor(stretch.now / 60) * 60_000));
  const end = $derived(formatDuration(Math.round(stretch.to / 60) * 60_000));
  const think = $derived(settings.prefs.listenThink);
  const speed = $derived(settings.prefs.listenSpeed);
  const thinkText = $derived(t('thinkChip', { n: think }));
  const speedText = $derived(t('speedValue', { speed: formatSpeed(speed) }));

  /** What the last change of Shuffle did, shown until the next expression starts */
  const orderNote = $derived(listen.orderChange?.track === listen.track ? listen.orderChange.kind : null);
  const ORDER_TEXT = { next: 'orderNext', kept: 'orderKept', nothing: 'orderNothing' } as const satisfies Record<
    OrderChange,
    string
  >;

  /** Said once when the wait starts and once at the reveal; never every second */
  let announcement = $state('');
  $effect(() => {
    const phase = listen.phase;
    if (phase === 'think') announcement = t('listenThinking', { n: listen.wait });
    else if (phase === 'meaning') announcement = t('listenMeaning');
  });

  // Preparing the sound is said only when it takes long enough to notice.
  const preparing = $derived(!ready || listen.stage === 'starting');
  let slow = $state(false);
  $effect(() => {
    if (!preparing) return;
    const timer = setTimeout(() => (slow = true), DUR_SLOW_MS);
    return () => {
      clearTimeout(timer);
      slow = false;
    };
  });

  // Back online, what Play needs is prepared again. The sound still waits for Play (decision 0533).
  $effect(() => {
    if (app.online) untrack(() => listen.problem?.kind === 'offline' && listen.prepareFirst());
  });

  let main: HTMLButtonElement | undefined = $state();
  /** The button that asked goes away: a keyboard goes on from Play. After a tap the focus stays put, or Play would get
      a keyboard's ring on an iPhone (as in R514) */
  function restart() {
    const keyboard = document.activeElement?.matches(':focus-visible');
    listen.restart();
    if (keyboard) main?.focus({ preventScroll: true });
  }

  /** The pass in a few words: how many expressions, and how long they take */
  const summary = $derived.by(() => {
    const minutes = Math.round(plan.total / 60);
    return joinMeta([
      count === 1 ? t('oneExpression') : t('manyExpressions', { n: formatNumber(count) }),
      plan.total < 60
        ? t('underAMinute')
        : minutes < 60
          ? t('aboutMinutes', { n: minutes })
          : minutes % 60 === 0
            ? t('aboutHours', { h: minutes / 60 })
            : t('aboutHoursMinutes', { h: Math.floor(minutes / 60), m: minutes % 60 })
    ]);
  });

  async function toggleShuffle() {
    await settings.set('listenShuffle', !settings.prefs.listenShuffle);
    listen.choicesChanged();
  }

  /**
   * The pass can hold the whole catalog: the sheet lists a window of it around the expression playing, the last few
   * played and the next hundred, so it opens at once on any phone
   */
  const BEFORE = 20;
  const AFTER = 100;
  const shownFrom = $derived(Math.max(0, listen.track - BEFORE));
  const shownTo = $derived(Math.min(count, Math.max(listen.track, 0) + AFTER + 1));
  const shown = $derived(listen.list.slice(shownFrom, shownTo));

  /** The pass can be hundreds long: the sheet opens on the expression playing */
  function showCurrent(list: HTMLElement, open: boolean) {
    const reveal = (now: boolean) => {
      if (now)
        requestAnimationFrame(() => list.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'center' }));
    };
    reveal(open);
    return { update: reveal };
  }
</script>

{#snippet explained()}
  {#if listen.problem}
    <div role="alert">
      <p class="caption body">{problemText(listen.problem)}</p>
      {#if listen.problem.kind === 'offline'}<p class="caption body muted">{t('audioOfflineHint')}</p>{/if}
    </div>
  {/if}
{/snippet}

<div class="screen">
  <TopBar wide>
    {#snippet center()}
      <h1 class="visually-hidden" tabindex="-1">{t('listen')}</h1>
      <div class="time">
        <ProgressBar
          thin
          slim
          percent={stretch.to > stretch.from ? (100 * (stretch.now - stretch.from)) / (stretch.to - stretch.from) : 0}
          label={t('listeningTime')}
          valuetext={t('listeningTimeUpTo', { done, end })}
        />
        <p class="marks" aria-hidden="true"><span>{done}</span><span>{end}</span></p>
      </div>
    {/snippet}
    {#snippet right()}<button
        class="icon-btn shuffle"
        aria-label={t('shuffleMissed')}
        aria-pressed={settings.prefs.listenShuffle}
        onclick={() => void toggleShuffle()}
      >
        <Icon name="shuffle" size={24} />
      </button><button class="icon-btn" aria-label={t('listeningList')} onclick={() => (queueOpen = true)}>
        <Icon name="list" size={26} />
      </button><button class="icon-btn" aria-label={t('listenSettings')} onclick={() => router.go('/settings/listen')}>
        <Icon name="sliders" size={26} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <!-- What it holds comes and goes by itself, buttons included, so the area takes the focus, for a keyboard to scroll
         it at any moment (0256, R382) -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="scroll now" role="region" aria-label={t('yourListeningList')} tabindex="0" use:overflows>
      <!-- Said, not shown: the time above is the picture of the place, and the position stays for a screen reader -->
      {#if ready}<p class="position visually-hidden">
          {!intro
            ? t('listenPlace', { i: formatNumber(listen.track + 1), n: formatNumber(count) })
            : silent
              ? summary
              : t('introduction')}
        </p>{/if}
      {#if ready && intro}
        <h2 class="state-title">{t('yourListeningList')}</h2>
        {#if listen.problem}{@render explained()}{:else}<p class="lead caption">{t('listenHow')}</p>{/if}
        {#if !silent}<button class="btn-text skip" onclick={() => listen.skipIntro()}>{t('skipIntro')}</button>{/if}
      {:else if current}
        <ExpressionTitle text={current.t} />
        <div class="answer explanation">
          {#if listen.problem}
            {@render explained()}
          {:else if listen.resuming}
            <p class="stopped">{t('listenStoppedHere')}</p>
            <button class="btn-text reveal" onclick={restart}>{t('startFromBeginning')}</button>
          {:else if listen.phase === 'think' && listen.countdown !== null}
            <p class="wait">
              <ProgressRing value={(listen.wait - listen.countdown) / listen.wait} size={44} />
              <span>{t('meaningIn', { s: listen.countdown })}</span>
            </p>
            <button class="btn-text reveal" onclick={() => listen.hearMeaningNow()}>{t('hearMeaningNow')}</button>
          {:else if revealed}
            {#if meaning?.text}<p class="meaning" lang={meaning.lang}>{meaning.text}</p>{/if}
            {#if current.x}
              <p class="example" lang="en">
                {#if parts}{parts.before}<strong>{parts.match}</strong>{parts.after}{:else}{current.x}{/if}
              </p>
            {/if}
          {/if}
        </div>
      {/if}
      <p class="visually-hidden" aria-live="polite">{announcement}</p>
    </div>

    <div class="controls">
      <!-- Always on the page, so a screen reader hears each notice as it appears -->
      <div role="status">
        {#if slow}
          <div class="notice"><p>{t('preparingAudio')}</p></div>
        {:else if listen.interrupted || listen.needsTap || listen.waiting}
          <div class="notice">
            <p>
              {listen.needsTap
                ? t('audioNeedsTap')
                : listen.waiting
                  ? t('listenNeedsConnection')
                  : t('audioInterrupted')}
            </p>
            {#if listen.interrupted && !intro}
              <button class="btn-text" onclick={() => listen.restartExpression()}>{t('restartExpression')}</button>
            {/if}
          </div>
        {:else if orderNote}
          <div class="notice"><p>{t(ORDER_TEXT[orderNote])}</p></div>
        {/if}
      </div>
      <div class="transport">
        <button
          class="side"
          aria-label={t('previousExpression')}
          disabled={!ready || intro || (listen.stage === 'ready' && listen.track === 0)}
          onclick={() => listen.previous()}
        >
          <Icon name="skip-back" size={40} />
        </button>
        <button
          class="main"
          bind:this={main}
          disabled={!ready}
          aria-busy={preparing}
          aria-label={playing ? t('pauseList') : listen.interrupted || listen.waiting ? t('resumeList') : t('playList')}
          onclick={() => listen.toggle()}
        >
          <Icon name={playing ? 'pause' : 'play'} size={38} />
        </button>
        <button
          class="side"
          aria-label={t('nextExpression')}
          disabled={!ready || (listen.stage === 'ready' && listen.track === count - 1)}
          onclick={() => listen.next()}
        >
          <Icon name="skip-forward" size={40} />
        </button>
      </div>
      {#if listen.pending && listen.wait !== think}<div class="notice" role="status">
          {t('nextExpressionChange')}
        </div>{/if}
      <div class="options" use:fitText={{ min: 0.85, parts: '.chip-text', text: `${thinkText}\n${speedText}` }}>
        <button
          class="chip"
          aria-label={thinkText}
          aria-haspopup="menu"
          aria-expanded={menu?.think === true}
          onclick={(e) => (menu = { anchor: e.currentTarget, keyboard: e.detail === 0, think: true })}
        >
          <Icon name="clock" size={22} />
          <span class="chip-text">
            <span class="long">{thinkText}</span><span class="short">{t('secondsShort', { n: think })}</span>
          </span><Icon name="chevron" size={16} />
        </button>
        <button
          class="chip"
          aria-label={speedText}
          aria-haspopup="menu"
          aria-expanded={menu?.think === false}
          onclick={(e) => (menu = { anchor: e.currentTarget, keyboard: e.detail === 0, think: false })}
        >
          <span class="chip-text">
            <span class="long">{speedText}</span><span class="short">{formatSpeed(speed)}</span>
          </span><Icon name="chevron" size={16} />
        </button>
      </div>
    </div>
  </div>
</div>

{#if menu}
  <ListenMenu {...menu} close={() => (menu = null)} />
{/if}

<Sheet open={queueOpen} onclose={() => (queueOpen = false)} label={t('listeningList')} close>
  <h2 class="sheet-title">{t('listeningList')}</h2>
  <p class="caption">{summary}</p>
  {#if listen.missed}<p class="caption">
      {listen.missed === 1 ? t('listenMissedFirstOne') : t('listenMissedFirstMany', { n: formatNumber(listen.missed) })}
    </p>{/if}
  {#if leftOut}<p class="caption">
      {leftOut === 1 ? t('listenLeftOutOne') : t('listenLeftOutMany', { n: formatNumber(leftOut) })}
    </p>{/if}
  {#if listen.furthest > 0 || listen.track > 0}<button
      class="btn-secondary again"
      onclick={() => {
        queueOpen = false;
        restart();
      }}
    >
      <ButtonLabel text={t('startFromBeginning')} />
    </button>{/if}
  <ol class="rows queue" style="--digits:{formatNumber(shownTo).length}" use:showCurrent={queueOpen}>
    {#each shown as id, k (id)}
      {@const i = shownFrom + k}
      <li>
        <button
          class="row"
          class:earlier={i < listen.track}
          aria-current={i === listen.track ? 'true' : undefined}
          onclick={() => {
            queueOpen = false;
            void listen.jump(i);
          }}
        >
          <span class="n">{formatNumber(i + 1)}</span><span class="grow" lang="en">{card(id)?.t}</span>
          {#if i === listen.track}<Icon name={playing ? 'play' : 'pause'} size={18} />
          {/if}
        </button>
      </li>
    {/each}
  </ol>
  {#if shownTo < count}<p class="caption">{t('listenMoreAfter', { n: formatNumber(count - shownTo) })}</p>{/if}
</Sheet>

<style>
  .now {
    font-variant-numeric: tabular-nums;
    display: flex;
    flex-direction: column;
  }
  /* On a short screen the area scrolls; no block is squeezed, or the example would run past the answer's box and the
     area's end, with no room left to clear the fade (R44) */
  .now > * {
    flex: none;
  }
  /* Study's header: a slim bar beside the actions, with the time at each end beneath it, so both always fit, down to a
     320 pt phone with large text */
  .time {
    display: grid;
    gap: var(--grid);
    width: 100%;
    padding-inline: var(--grid);
  }
  .marks {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 var(--text-gap);
    margin: 0;
    font-size: var(--fs-footnote);
    font-weight: 600;
    letter-spacing: var(--track-small);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--ink-2);
  }
  /* The answer keeps its place under the expression in every phase, so nothing jumps at the reveal. */
  .answer {
    border-top: var(--hairline) solid var(--line);
    margin-top: var(--section-gap);
    padding-top: var(--section-gap);
  }
  .stopped {
    margin: 0;
    font-size: var(--fs-callout);
    color: var(--ink-2);
  }
  .wait {
    display: flex;
    align-items: center;
    gap: var(--text-gap);
    margin: 0;
    font-size: var(--fs-row);
    font-weight: 600;
  }
  .skip {
    margin-top: var(--text-gap);
    align-self: flex-start;
    padding: 0;
  }
  .reveal {
    display: block;
    width: 100%;
    margin-top: var(--text-gap);
    border-radius: var(--radius-pill);
    background: var(--accent-soft);
    padding-inline: calc(4 * var(--grid));
    font-size: var(--fs-callout);
    font-weight: 600;
  }
  .answer .example {
    margin-top: calc(4 * var(--grid));
  }
  .controls {
    flex: none;
    padding: calc(4 * var(--grid)) var(--pad) calc(5 * var(--grid));
  }
  /* Words run under them: their top edge shows it, as a foot's does (decision 0058) */
  .now:global(.fade-end) + .controls {
    box-shadow: inset 0 1px 0 var(--line);
  }
  .notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 4px 14px;
    margin-bottom: 10px;
    text-align: center;
  }
  .notice p {
    margin: 0;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    color: var(--ink-2);
  }
  /* Previous, Play and Next, 36 pt apart where there is room. On a narrow phone with large text the gaps close up
     first, then Previous and Next narrow down to a finger's width, so all three stay whole with Play in the middle */
  .transport {
    display: grid;
    grid-template-columns: minmax(var(--tap), 52px) 80px minmax(var(--tap), 52px);
    justify-content: space-between;
    align-items: center;
    max-width: 256px;
    margin: auto;
  }
  .side {
    display: grid;
    place-items: center;
    width: 100%;
    aspect-ratio: 1;
    border-radius: 50%;
    color: var(--ink);
  }
  .side:disabled {
    color: var(--ink-3);
  }
  .main {
    display: grid;
    place-items: center;
    width: 80px;
    height: 80px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .main:active,
  .side:active:not(:disabled) {
    transform: scale(0.94);
  }
  .options {
    display: flex;
    gap: calc(2 * var(--grid));
    margin-top: var(--pad);
  }
  /* On a short phone the controls give the card back the room the tabs take */
  @media (max-height: 700px) {
    .controls {
      padding-block: calc(2 * var(--grid)) calc(3 * var(--grid));
    }
    .main {
      width: 64px;
      height: 64px;
    }
    .options {
      margin-top: calc(3 * var(--grid));
    }
  }
  /* Both buttons share one size and stay on one line: when a translation is too long they get smaller together,
     down to 85%, and below that they show only their values, 10 s and 1× (decision 0048) */
  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--grid);
    min-width: 0;
    min-height: var(--tap);
    padding: 0 calc(2 * var(--grid));
    border-radius: var(--radius-pill);
    background: var(--field);
    flex: auto;
    justify-content: center;
    font-size: calc(var(--fs-subhead) * var(--fit, 1));
    font-weight: 600;
    color: var(--accent-text);
  }
  .chip :global(svg) {
    flex: none;
  }
  .chip-text {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
  }
  .short {
    display: none;
  }
  .options:global([data-overfull]) .chip {
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
  }
  .options:global([data-overfull]) .long {
    display: none;
  }
  .options:global([data-overfull]) .short {
    display: inline;
  }
  .chip :global(svg:last-child) {
    transform: rotate(90deg);
  }
  .again {
    margin: var(--text-gap) 0;
  }
  .queue .row {
    gap: 4px 12px;
  }
  /* At reading sizes, keep the position with its playback symbol above a full line of English. */
  :global([data-large-text]) .queue .row {
    flex-wrap: wrap;
  }
  :global([data-large-text]) .queue .grow {
    order: 1;
    flex-basis: 100%;
  }
  /* As wide as the widest number the sheet shows, so the expressions start in one column but no further right */
  .queue .n {
    flex: none;
    min-width: calc(var(--digits, 2) * 1ch);
    font-size: var(--fs-subhead);
    letter-spacing: var(--track-small);
    white-space: nowrap;
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .queue [aria-current='true'] {
    color: var(--accent-text);
    font-weight: 600;
  }
  .queue .earlier {
    color: var(--ink-2);
  }
  /* Shuffle is on: the icon takes the accent, on a soft disc, as music players show it */
  .shuffle[aria-pressed='true'] {
    color: var(--accent-text);
    background: var(--accent-soft);
  }
</style>
