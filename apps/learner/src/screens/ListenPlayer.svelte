<script lang="ts">
  /**
   * Listen's player (decisions 0044 and 0045): the expression, a compact countdown while the learner recalls it, then
   * its meaning and English example, with Previous, Play or Pause and Next always in the same place. The sound plays on
   * with the screen locked; this screen only follows it.
   */
  import Icon from '../components/Icon.svelte';
  import ListenChoices from '../components/ListenChoices.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import Sheet from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { card } from '../lib/content.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { listen } from '../lib/listen-player.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { highlight, meaningOf } from '../lib/translations.svelte.ts';

  let optionsOpen = $state(false);
  let queueOpen = $state(false);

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
      <div class="scroll done">
        <span class="badge" aria-hidden="true"><Icon name="check" size={30} stroke={2.4} /></span>
        <h2 class="title">{t('listComplete')}</h2>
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
      <div class="scroll now">
        <p class="position">
          {intro ? t('introduction') : t('expressionPosition', { i: listen.track + 1, n: count })}
        </p>
        {#if intro}
          <h2 class="title">{t('yourListeningList')}</h2>
          <p class="lead">
            {count === 1 ? t('oneExpression') : t('manyExpressions', { n: count })} ·
            {count === 1 ? t('listenSingle') : t('listenReady')}
          </p>
          <button class="btn-text skip" onclick={() => listen.skipIntro()}>{t('skipIntro')}</button>
        {:else if current}
          <h2 class="hero" lang="en">{current.t}</h2>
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
            <Icon name="skip-back" size={30} />
          </button>
          <button
            class="main"
            aria-label={playing ? t('pauseList') : listen.interrupted ? t('resumeList') : t('playList')}
            onclick={() => listen.toggle()}
          >
            <Icon name={playing ? 'pause' : 'play'} size={38} />
          </button>
          <button class="side" aria-label={t('nextExpression')} onclick={() => listen.next()}>
            <Icon name="skip-forward" size={30} />
          </button>
        </div>
        <div class="options">
          <button class="chip" onclick={() => (optionsOpen = true)}>
            <Icon name="clock" size={22} />{t('timeToThink')}<span class="caret" aria-hidden="true">⌄</span>
          </button>
          <button class="chip" onclick={() => (optionsOpen = true)}>
            {t('speedValue', { rate: settings.prefs.listenSpeed })}<span class="caret" aria-hidden="true">⌄</span>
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
  .position {
    margin: 0 0 18px;
    font-size: var(--fs-callout);
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
  }
  .title {
    margin: 0;
    font-size: var(--fs-title);
    font-weight: 800;
    letter-spacing: var(--track-title);
    line-height: 1.1;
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
  .now .btn-text.now {
    margin-top: 10px;
    padding: 0;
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
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: var(--tap);
    padding: 0 4px;
    font-size: var(--fs-subhead);
    font-weight: 600;
    color: var(--accent-text);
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
  .badge {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent);
  }
  .foot {
    flex: none;
    display: grid;
    gap: 10px;
    padding: 12px var(--pad) 24px;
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
