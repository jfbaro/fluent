<script lang="ts">
  /**
   * The first screen of someone new on this phone (decision 0079): what Fluent does, with a card to try. In Safari on
   * an iPhone it recommends adding Fluent to the Home Screen before signing in, because the Home Screen app keeps its
   * own storage: signing in there once keeps the progress, and nobody signs in twice. Going on in the browser asks
   * once more, in plain words, what the browser can't do (decision 0101). Anywhere else, Get started.
   */
  import { onMount, tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import recordingUrl from '../assets/welcome.mp3';
  import Brand from '../components/Brand.svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Icon from '../components/Icon.svelte';
  import Sheet, { SHEET_CLOSE_MS } from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import Waveform from '../components/Waveform.svelte';
  import { player } from '../lib/audio.svelte.ts';
  import { swapFaces } from '../lib/card-turn.ts';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { prefersReducedMotion, safariTab } from '../lib/platform.ts';
  import { overflows } from '../lib/overflow.ts';
  import { router } from '../lib/router.svelte.ts';

  /** The card to try: one of the first expressions a learner meets, and a meeting sentence that uses it (0136) */
  const EXPRESSION = 'in the same breath';
  const [BEFORE, AFTER] = ['She called the deadline unrealistic and, ', ', asked us to deliver early.'];
  const SAY_KEY = 'welcome:term';

  let turned = $state(false);
  const playing = $derived(player.playing === SAY_KEY);

  let front: HTMLElement;
  let back: HTMLElement;
  let turning: Animation[] = [];

  /** Turns the card to try as the study card turns (decision 0100): the words fly up and the other face rises in */
  async function turnOver(): Promise<void> {
    for (const motion of turning) motion.cancel();
    turned = !turned;
    await tick();
    turning = turned ? swapFaces(front, back) : swapFaces(back, front);
  }

  /**
   * Its recording, which ships with the app: the first English someone hears is never the phone's voice (decision
   * 0092). Held whole before the tap, because Safari plays a file from a server only in byte ranges, which Fluent
   * serves for the catalog's recordings alone.
   */
  let recording = recordingUrl;
  onMount(() => {
    void fetch(recordingUrl)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (blob) recording = URL.createObjectURL(blob);
      })
      .catch(() => undefined);
    return () => {
      if (recording !== recordingUrl) URL.revokeObjectURL(recording);
    };
  });
  /** In a browser tab on an iPhone: add to the Home Screen first */
  const installFirst = $derived(homeScreen.way === 'ios');
  /** A very short screen: the reason to add Fluent moves from the foot into the reading (decision 0138) */
  const short = new MediaQuery('max-height: 600px');
  const inSafari = safariTab();

  /** The reading runs under the buttons on a short screen: it fades there */
  let cut = $state(false);
  const fade = (more: boolean) => (cut = more);

  function signIn() {
    player.stop();
    router.go('/sign-in');
  }

  /** Continue in Safari first says what the browser can't do, with Add to Home Screen beside it (decision 0101) */
  let warned = $state(false);

  /** Either way on starts once the sheet has gone, so it never stacks on the steps or slides off with the welcome */
  function leaveWarning(then: () => void) {
    warned = false;
    setTimeout(then, prefersReducedMotion() ? 0 : SHEET_CLOSE_MS);
  }
</script>

<div class="screen welcome">
  <TopBar>
    {#snippet center()}<Brand />{/snippet}
  </TopBar>
  <div class="surface">
    <div class="scroll" class:fade-end={cut} use:overflows={fade}>
      <!-- A card to try: a tap turns it to the meaning and back; the play button says it without turning it -->
      <div class="deck">
        <div class="card" class:turned>
          <button
            class="turn"
            type="button"
            aria-label={turned ? t('showExpression') : t('showMeaning')}
            onclick={turnOver}
          ></button>
          <div class="face front" inert={turned} bind:this={front}>
            <p class="expression" lang="en">{EXPRESSION}</p>
            <div class="audio">
              <button
                class="play"
                type="button"
                aria-label={t('playPronunciation')}
                aria-pressed={playing}
                onclick={() => player.playShipped(recording, SAY_KEY)}
              >
                <Icon name={playing ? 'pause' : 'play'} size={20} />
              </button>
              <Waveform seed={EXPRESSION} active={playing} bars={18} />
            </div>
            <p class="hint" aria-hidden="true">{t('welcomeTapHint')}</p>
          </div>
          <div class="face back" inert={!turned} bind:this={back}>
            <p class="meaning">{t('welcomeMeaning')}</p>
            <p class="example" lang="en">{BEFORE}<strong>{EXPRESSION}</strong>{AFTER}</p>
          </div>
        </div>
      </div>
      <h1 class="title">{t('welcomeTitle')}</h1>
      <p class="lead">{t('welcomeBody')}</p>
      <!-- On a short screen the reason to add Fluent is read here, after the card, and the foot keeps only the two
           ways on, so the card stays in sight above them (decision 0138) -->
      {#if installFirst && short.current}<p class="note in-body">{t('welcomeInstallNote')}</p>{/if}
    </div>
    <!-- The ways on stay at the foot, in sight on every phone; what is above them scrolls if it must (R83) -->
    <div class="foot actions">
      {#if installFirst}
        <button class="btn-primary" type="button" onclick={() => homeScreen.add()}>
          <Icon name="phone" size={24} /><ButtonLabel text={t('addToHomeScreen')} />
        </button>
        {#if !short.current}<p class="note">{t('welcomeInstallNote')}</p>{/if}
        <button class="btn-text quiet" type="button" onclick={() => (warned = true)}>
          {inSafari ? t('continueInSafari') : t('continueInBrowser')}
        </button>
      {:else}
        <button class="btn-primary" type="button" onclick={signIn}>
          <ButtonLabel text={t('getStarted')} />
        </button>
        <p class="note">{t('welcomeFreeNote')}</p>
      {/if}
    </div>
  </div>
</div>

{#if installFirst}
  <Sheet open={warned} onclose={() => (warned = false)} label={t('browserWarningTitle')}>
    <h2 class="sheet-title">{t('browserWarningTitle')}</h2>
    <p class="sheet-body">{inSafari ? t('browserWarningSafari') : t('browserWarningBrowser')}</p>
    <button class="btn-primary sheet-cta" type="button" onclick={() => leaveWarning(() => void homeScreen.add())}>
      {t('addToHomeScreen')}
    </button>
    <button class="btn-plain sheet-cancel" type="button" onclick={() => leaveWarning(signIn)}>
      {inSafari ? t('continueInSafariAnyway') : t('continueInBrowserAnyway')}
    </button>
  </Sheet>
{/if}

<style>
  /* The card to try, on two more cards fanned out behind it, as on the app icon */
  .deck {
    position: relative;
    align-self: center;
    width: min(100%, 300px);
    margin: 8px 0 30px;
  }
  .deck::before,
  .deck::after {
    content: '';
    position: absolute;
    inset: 10px 0 -12px;
    border-radius: 24px;
  }
  .deck::before {
    background: var(--accent);
    transform: translateX(14px) rotate(4deg);
  }
  .deck::after {
    background: var(--accent-soft);
    transform: translateX(-10px) rotate(-3deg);
  }
  .card {
    position: relative;
    z-index: 1;
    display: grid;
    min-height: 210px;
    border-radius: 24px;
    background: var(--surface);
    box-shadow: var(--surface-shadow);
    /* The words flying up as the card turns leave through its top edge (decision 0100) */
    overflow: hidden;
  }
  .turn {
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }
  /* Inside the card, which clips what goes past its edge */
  .turn:focus-visible {
    outline-offset: -4px;
  }
  /* Over the turn button, which takes every tap but the play button's: the faces let taps through */
  .face {
    position: relative;
    grid-area: 1 / 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 16px;
    padding: 24px 24px 20px;
    pointer-events: none;
  }
  .front {
    justify-content: flex-start;
  }
  .card.turned .front,
  .card:not(.turned) .back {
    opacity: 0;
  }
  .expression {
    margin: 0;
    font-size: 38px;
    font-weight: 800;
    letter-spacing: var(--track-display);
    line-height: 1.04;
  }
  .audio {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .play {
    pointer-events: auto;
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
  }
  .hint {
    margin: auto 0 0;
    font-size: var(--fs-footnote);
    color: var(--ink-2);
    text-align: center;
  }
  .meaning,
  .example {
    margin: 0;
    font-size: var(--fs-reading);
    line-height: 1.35;
  }
  /* As on the study card: the sentence under the meaning, the expression in it marked */
  .example {
    color: var(--ink-2);
  }
  .example strong {
    color: var(--accent-text);
    font-weight: 700;
  }
  .title {
    margin: 0 0 14px;
    font-size: var(--fs-title);
    font-weight: 800;
    letter-spacing: var(--track-display);
    line-height: 1.08;
    text-wrap: balance;
  }
  .lead {
    margin: 0;
    font-size: var(--fs-callout);
    line-height: 1.45;
    color: var(--ink-2);
  }
  /* The way on sits at the foot of the screen, under the reading, always in sight */
  .actions {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 12px;
    padding-top: 16px;
  }
  .actions .btn-primary {
    justify-self: stretch;
  }
  /* The way on in the browser stays in sight, a step quieter than the recommended one (decision 0101) */
  .quiet {
    color: var(--ink-2);
    font-size: var(--fs-callout);
  }
  /* Short screens (Safari's bars on a 15 Pro or an SE, and 320 pt phones): a smaller card, so the title and the
     line under it fit above the buttons too */
  @media (max-height: 720px) {
    .scroll {
      padding-top: 16px;
      padding-bottom: 12px;
    }
    .deck {
      margin: 0 0 22px;
    }
    .card {
      min-height: 0;
    }
    .face {
      gap: 10px;
      padding: 16px 20px 12px;
    }
    .expression {
      font-size: 30px;
    }
    /* The back's two lines make the card as tall as they are: on a short screen they keep it near the front's size */
    .meaning,
    .example {
      font-size: var(--fs-callout);
    }
    .title {
      margin-bottom: 8px;
      font-size: 30px;
    }
    .actions {
      gap: 8px;
      padding-top: 12px;
      padding-bottom: 16px;
    }
  }
  @media (max-height: 600px) {
    .face {
      gap: 8px;
    }
    .expression,
    .title {
      font-size: 28px;
    }
  }
  .note {
    margin: 0;
    font-size: var(--fs-footnote);
    line-height: 1.4;
    color: var(--ink-2);
    text-align: center;
    text-wrap: balance;
  }
  /* Very short screens (a 320 pt phone with larger text, Safari's bars showing): the bar with the brand gets lower
     and the note moves into the reading, so the card, its sound and the tap hint stay together above the buttons */
  @media (max-height: 600px) {
    .welcome :global(.bar) {
      grid-template-rows: 52px;
      min-height: 52px;
    }
    /* The back's lines make the card tall: the hint stays under the sound instead of at the card's foot */
    .hint {
      margin-top: 0;
    }
  }
  .note.in-body {
    margin-top: 12px;
    text-align: start;
  }
</style>
