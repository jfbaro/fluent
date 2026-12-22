<script lang="ts">
  /**
   * Listen's player (decisions 0050, 0051, 0071 and 0099): the expression, a compact countdown while the learner recalls
   * it, then its meaning and English example, with Previous, Play or Pause and Next always in the same place. The top
   * bar shows the time of the stretch of listening the learner is in, as Study's shows the plan (decision 0521). Shuffle in
   * the top bar plays the missed expressions in a shuffled order from the next expression, and says so, or why the order
   * stays (decision 0187). The sound plays on with the screen locked, pass after pass; this screen only follows it.
   */
  import ExpressionTitle from '../components/ExpressionTitle.svelte';
  import Icon from '../components/Icon.svelte';
  import ListenMenu from '../components/ListenMenu.svelte';
  import ProgressBar from '../components/ProgressBar.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { card, exampleParts } from '../lib/study/content.ts';
  import { fitText } from '@fluent/shared/fit-text';
  import { formatDuration, formatNumber, formatSpeed, t } from '../lib/i18n/i18n.svelte.ts';
  import { listen, type OrderChange } from '../lib/listen/listen-player.svelte.ts';
  import { stretchOf } from '../lib/listen/listen-time.ts';
  import { overflows } from '../lib/overflow.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { meaningOf } from '../lib/i18n/translations.svelte.ts';

  let menu = $state<{ anchor: HTMLButtonElement; think: boolean; keyboard: boolean } | null>(null);
  let queueOpen = $state(false);

  // Opened without a pass playing (a reload, a link): Listen's first screen.
  $effect(() => {
    if (listen.stage === 'idle' || listen.stage === 'problem')
      router.go('/listen', { replace: true, direction: 'none' });
  });
  // Back, or leaving by any other way, pauses; the list waits on Listen's first screen.
  $effect(() => () => listen.pause());

  const playing = $derived(listen.stage === 'playing');
  const intro = $derived(listen.track < 0);
  const current = $derived(listen.track >= 0 ? card(listen.list[listen.track]!) : undefined);
  const revealed = $derived(['meaning', 'example', 'repeat', 'closing'].includes(listen.phase));
  const meaning = $derived(current ? meaningOf(current, settings.prefs.explanations) : null);
  const parts = $derived(exampleParts(current));
  const count = $derived(listen.list.length);
  // The pass can run for a day, so the bar covers the hour the learner is in (decision 0521), and the times are those
  // since the pass began: "1 h 12 min" up to "2 h". The minutes change only when an expression begins, so nothing
  // moves as it counts.
  const plan = $derived(listen.plan(listen.list));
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

  function leave() {
    listen.pause();
    router.back();
  }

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

<div class="screen listen">
  <TopBar>
    {#snippet left()}<button class="icon-btn" aria-label={playing ? t('pauseAndGoBack') : t('back')} onclick={leave}>
        <Icon name="back" size={28} />
      </button>{/snippet}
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
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll now" use:overflows>
      <!-- Said, not shown: the time above is the picture of the place, and the position stays for a screen reader -->
      <p class="position visually-hidden">
        {intro ? t('introduction') : t('listenPlace', { i: formatNumber(listen.track + 1), n: formatNumber(count) })}
      </p>
      {#if intro}
        <h2 class="state-title">{t('yourListeningList')}</h2>
        <p class="lead caption">{count === 1 ? t('listenSingle') : t('listenReady')}</p>
        <button class="btn-text skip" onclick={() => listen.skipIntro()}>{t('skipIntro')}</button>
      {:else if current}
        <ExpressionTitle text={current.t} />
        <div class="answer explanation">
          {#if listen.phase === 'think' && listen.countdown !== null}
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
        {#if listen.interrupted || listen.needsTap || listen.waiting}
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
        <button class="side" aria-label={t('previousExpression')} disabled={intro} onclick={() => listen.previous()}>
          <Icon name="skip-back" size={40} />
        </button>
        <button
          class="main"
          aria-label={playing ? t('pauseList') : listen.interrupted || listen.waiting ? t('resumeList') : t('playList')}
          onclick={() => listen.toggle()}
        >
          <Icon name={playing ? 'pause' : 'play'} size={38} />
        </button>
        <button class="side" aria-label={t('nextExpression')} onclick={() => listen.next()}>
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
  /* Study's header: a slim bar between the way back and the actions, with the time at each end beneath it, so both
     always fit, down to a 320 pt phone with large text. The top bar gives it the room the title had. */
  .listen :global(header.bar) {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }
  .time {
    display: flex;
    flex-direction: column;
    gap: var(--grid);
    width: 100%;
    min-width: 0;
    padding-inline: var(--grid);
  }
  .time :global(.bar) {
    flex: none;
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
