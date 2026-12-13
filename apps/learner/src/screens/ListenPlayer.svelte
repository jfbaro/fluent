<script lang="ts">
  /**
   * Listen's player (decisions 0050 and 0051): the expression, a compact countdown while the learner recalls it, then
   * its meaning and English example, with Previous, Play or Pause and Next always in the same place. The sound plays on
   * with the screen locked; this screen only follows it.
   */
  import ExpressionTitle from '../components/ExpressionTitle.svelte';
  import Icon from '../components/Icon.svelte';
  import ListenChoices from '../components/ListenChoices.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { card } from '../lib/content.ts';
  import { fitText } from '@fluent/shared/fit-text';
  import { formatSpeed, t } from '../lib/i18n.svelte.ts';
  import { listen } from '../lib/listen-player.svelte.ts';
  import { overflows } from '../lib/overflow.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { highlight, meaningOf } from '../lib/translations.svelte.ts';
  import { joinMeta } from '@fluent/shared/typeset';

  let optionsOpen = $state(false);
  let queueOpen = $state(false);
  /** The expression, meaning and example run past the bottom edge, above the controls: they fade there */
  let cut = $state(false);
  const fade = (more: boolean) => (cut = more);

  // Opened without a list (a reload, a link): the list's own screen.
  $effect(() => {
    if (listen.stage === 'idle' || listen.stage === 'problem')
      router.go('/listen', { replace: true, direction: 'none' });
  });
  // Back, or leaving by any other way, pauses; the list waits on Listen's first screen.
  $effect(() => () => listen.pause());

  const finished = $derived(listen.stage === 'finished');
  const playing = $derived(listen.stage === 'playing');
  const intro = $derived(listen.track < 0);
  const current = $derived(listen.track >= 0 ? card(listen.list[listen.track]!) : undefined);
  const revealed = $derived(['meaning', 'example', 'repeat', 'closing'].includes(listen.phase));
  const meaning = $derived(current ? meaningOf(current, settings.prefs.explanations) : null);
  const parts = $derived(current ? highlight(current.x, current.t) : null);
  const count = $derived(listen.list.length);
  const think = $derived(settings.prefs.listenThink);
  const speed = $derived(settings.prefs.listenSpeed);
  const thinkText = $derived(t('thinkChip', { n: think }));
  const speedText = $derived(t('speedValue', { speed: formatSpeed(speed) }));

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
</script>

<div class="screen">
  <TopBar title={t('listen')}>
    {#snippet left()}<button class="icon-btn" aria-label={t('back')} onclick={leave}>
        <Icon name="back" size={28} />
      </button>{/snippet}
    {#snippet right()}<button class="icon-btn" aria-label={t('listeningList')} onclick={() => (queueOpen = true)}>
        <Icon name="list" size={26} />
      </button>{/snippet}
  </TopBar>
  <div class="surface">
    {#if finished}
      <div class="scroll done" class:fade-end={cut} use:overflows={fade}>
        <span class="state-mark" aria-hidden="true"><Icon name="check" size={34} stroke={2.4} /></span>
        <h2 class="state-title">{t('listComplete')}</h2>
        {#if listen.heardCount === 1}<p class="lead">{t('heardOne')}</p>
        {:else if listen.heardCount}<p class="lead">{t('heardMany', { n: listen.heardCount })}</p>{/if}
      </div>
      <div class="foot">
        <button class="btn-primary" onclick={() => listen.playAgain()}>
          <Icon name="play" size={24} />{t('playAgain')}
        </button>
        <button
          class="btn-secondary"
          onclick={async () => {
            await listen.startOver();
            router.go('/listen', { replace: true, direction: 'back' });
          }}
        >
          {t('newList')}
        </button>
        <button class="btn-plain back" onclick={() => router.go('/', { direction: 'back' })}>{t('backToStudy')}</button>
      </div>
    {:else}
      <div class="scroll now" class:fade-end={cut} use:overflows={fade}>
        <p class="position">
          {intro ? t('introduction') : t('expressionPosition', { i: listen.track + 1, n: count })}
        </p>
        {#if intro}
          <h2 class="state-title">{t('yourListeningList')}</h2>
          <p class="lead">
            {joinMeta([
              count === 1 ? t('oneExpression') : t('manyExpressions', { n: count }),
              count === 1 ? t('listenSingle') : t('listenReady')
            ])}
          </p>
          <button class="btn-text skip" onclick={() => listen.skipIntro()}>{t('skipIntro')}</button>
        {:else if current}
          <ExpressionTitle text={current.t} />
          <div class="answer">
            {#if listen.phase === 'think' && listen.countdown !== null}
              <p class="wait">
                <ProgressRing value={(listen.wait - listen.countdown) / listen.wait} size={44} />
                <span>{t('meaningIn', { s: listen.countdown })}</span>
              </p>
              <button class="btn-text now" onclick={() => listen.hearMeaningNow()}>{t('hearMeaningNow')}</button>
            {:else if revealed}
              <hr class="divider" />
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
        {#if listen.interrupted || listen.needsTap}
          <div class="notice" role="status">
            <p>{listen.needsTap ? t('audioNeedsTap') : t('audioInterrupted')}</p>
            {#if listen.interrupted && !intro}
              <button class="btn-text" onclick={() => listen.restartExpression()}>{t('restartExpression')}</button>
            {/if}
          </div>
        {/if}
        <div class="transport">
          <button class="side" aria-label={t('previousExpression')} disabled={intro} onclick={() => listen.previous()}>
            <Icon name="skip-back" size={40} />
          </button>
          <button
            class="main"
            aria-label={playing ? t('pauseList') : listen.interrupted ? t('resumeList') : t('playList')}
            onclick={() => listen.toggle()}
          >
            <Icon name={playing ? 'pause' : 'play'} size={38} />
          </button>
          <button class="side" aria-label={t('nextExpression')} onclick={() => listen.next()}>
            <Icon name="skip-forward" size={40} />
          </button>
        </div>
        <div class="options" use:fitText={{ min: 0.85, parts: '.chip-text', text: `${thinkText}\n${speedText}` }}>
          <button class="chip" aria-label={thinkText} onclick={() => (optionsOpen = true)}>
            <Icon name="clock" size={22} />
            <span class="chip-text">
              <span class="long">{thinkText}</span><span class="short">{t('secondsShort', { n: think })}</span>
            </span><span class="caret" aria-hidden="true">⌄</span>
          </button>
          <button class="chip" aria-label={speedText} onclick={() => (optionsOpen = true)}>
            <span class="chip-text">
              <span class="long">{speedText}</span><span class="short">{formatSpeed(speed)}</span>
            </span><span class="caret" aria-hidden="true">⌄</span>
          </button>
        </div>
      </div>
    {/if}
  </div>
</div>

<Sheet open={optionsOpen} onclose={() => (optionsOpen = false)} label={t('listenOptions')}>
  <h2 class="sheet-title">{t('listenOptions')}</h2>
  <div class="choices">
    <ListenChoices onchange={() => listen.choicesChanged()} pending={listen.pending} />
  </div>
  <button
    class="btn-secondary replay"
    onclick={() => {
      optionsOpen = false;
      void listen.replayInstructions();
    }}
  >
    {t('replayInstructions')}
  </button>
</Sheet>

<Sheet open={queueOpen} onclose={() => (queueOpen = false)} label={t('listeningList')}>
  <h2 class="sheet-title">{t('listeningList')}</h2>
  <ol class="rows queue">
    {#each listen.list as id, i (id)}
      <li>
        <button
          class="row"
          aria-current={i === listen.track ? 'true' : undefined}
          onclick={() => {
            queueOpen = false;
            void listen.jump(i);
          }}
        >
          <span class="n">{i + 1}</span><span class="grow" lang="en">{card(id)?.t}</span>
          {#if i === listen.track}<Icon name={playing ? 'play' : 'pause'} size={18} />{/if}
        </button>
      </li>
    {/each}
  </ol>
</Sheet>

<style>
  .now {
    display: flex;
    flex-direction: column;
  }
  /* On a short screen the area scrolls; no block is squeezed, or the example would run past the answer's box and the
     area's end, with no room left to clear the fade (R44) */
  .now > * {
    flex: none;
  }
  .position {
    margin: 0 0 18px;
    font-size: var(--fs-callout);
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .lead {
    margin: 12px 0 0;
    font-size: var(--fs-callout);
    line-height: 1.45;
    color: var(--ink-2);
  }
  .skip {
    align-self: flex-start;
    margin-top: 18px;
  }
  /* The answer keeps its place under the expression in every phase, so nothing jumps at the reveal. */
  .answer {
    margin-top: 26px;
    min-height: 120px;
  }
  .answer .divider {
    margin-bottom: 22px;
  }
  .wait {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 0;
    font-size: var(--fs-row);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  /* Text buttons under the expression start at the text's left edge, like the lines above them */
  .now .btn-text {
    padding: 0;
  }
  .now .btn-text.now {
    margin-top: 10px;
  }
  .meaning,
  .example {
    margin: 0 0 16px;
    font-size: var(--fs-reading);
    line-height: 1.4;
    letter-spacing: var(--track-text);
  }
  .example {
    color: var(--ink-2);
  }
  .example strong {
    color: var(--accent-text);
    font-weight: 700;
  }
  .controls {
    flex: none;
    padding: 8px var(--pad) 20px;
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
    color: var(--ink-2);
  }
  .transport {
    display: grid;
    grid-template-columns: 52px 80px 52px;
    justify-content: center;
    align-items: center;
    gap: 36px;
  }
  .side {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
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
    justify-content: space-between;
    gap: 12px;
    margin-top: 18px;
  }
  /* Both buttons share one size and stay on one line: when a translation is too long they get smaller together,
     down to 85%, and below that they show only their values, 10 s and 1× (decision 0048) */
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: var(--tap);
    padding: 0 4px;
    font-size: calc(var(--fs-subhead) * var(--fit, 1));
    font-weight: 600;
    color: var(--accent-text);
  }
  .chip :global(svg),
  .caret {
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
  }
  .options:global([data-overfull]) .long {
    display: none;
  }
  .options:global([data-overfull]) .short {
    display: inline;
  }
  .caret {
    font-size: 0.9em;
    line-height: 1;
    transform: translateY(-0.2em);
  }
  .done {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .done .lead {
    margin: 0;
  }
  .back {
    min-height: 52px;
  }
  .choices :global(.group-title:first-child) {
    margin-top: 0;
  }
  .replay {
    margin-top: 26px;
  }
  .queue .row {
    gap: 14px;
  }
  .queue .n {
    min-width: 1.6em;
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .queue [aria-current='true'] {
    color: var(--accent-text);
    font-weight: 600;
  }
</style>
