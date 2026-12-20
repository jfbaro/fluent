<script lang="ts">
  /**
   * The first screen of someone new on this phone (decision 0079): what Fluent does, with a card to try. In Safari on
   * an iPhone it recommends adding Fluent to the Home Screen before signing in, because the Home Screen app keeps its
   * own storage: signing in there once keeps the progress, and nobody signs in twice. Going on in the browser asks
   * once more, in plain words, what the browser can't do (decision 0101). Android offers installation below Get started (0292).
   */
  import { onMount, tick } from 'svelte';
  import recordingUrl from '../assets/welcome.mp3';
  import Brand from '../components/Brand.svelte';
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Icon from '../components/Icon.svelte';
  import ConfirmSheet from '../components/ConfirmSheet.svelte';
  import { SHEET_CLOSE_MS } from '../components/Sheet.svelte';
  import TopBar from '../components/TopBar.svelte';
  import AudioRow from '../components/AudioRow.svelte';
  import { app } from '../lib/app.svelte.ts';
  import { player } from '../lib/audio.svelte.ts';
  import { turnInPlace } from '../lib/study/card-turn.ts';
  import { homeScreen } from '../lib/platform/home-screen.svelte.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { prefersReducedMotion, safariTab } from '../lib/platform/platform.ts';
  import { overflows } from '../lib/overflow.ts';
  import { router } from '../lib/router.svelte.ts';

  /** The card to try: one of the first expressions a learner meets, and a meeting sentence that uses it (0188) */
  const EXPRESSION = 'in the same breath';
  const [BEFORE, AFTER] = ['She called the deadline unrealistic and, ', ', asked us to deliver early.'];

  let turned = $state(false);

  let card: HTMLElement;
  let turning = false;

  /**
   * Turns the card to try over like the study card does (decision 0127): to the meaning toward the right, back to the
   * expression toward the left. A tap while it is turning is ignored. The face changes while the card is edge-on.
   */
  async function turnOver(): Promise<void> {
    if (turning) return;
    turning = true;
    try {
      await turnInPlace(card, turned ? 'left' : 'right', async () => {
        turned = !turned;
        await tick();
      });
    } finally {
      turning = false;
    }
  }

  /**
   * Its recording, which ships with the app: the first English someone hears is never the phone's voice (decision
   * 0092). Held whole before the tap, because Safari plays a file from a server only in byte ranges, which Fluent
   * serves for the catalog's recordings alone.
   */
  let recording = $state(recordingUrl);
  onMount(() => {
    void app.loadSignInOptions();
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
      <div>
        <h1 class="screen-title">{t('welcomeTitle')}</h1>
        <p class="screen-lead">{app.signInOptions?.signUp === 'invitations' ? t('byInvitation') : t('welcomeBody')}</p>
      </div>
      <!-- A card to try: a tap turns it to the meaning and back; the play button says it without turning it -->
      <div class="deck">
        <div class="card" class:turned bind:this={card}>
          <button
            class="turn"
            type="button"
            aria-label={turned ? t('showExpression') : t('showMeaning')}
            onclick={turnOver}
          ></button>
          <div class="face front" inert={turned}>
            <p class="expression" lang="en">{EXPRESSION}</p>
            <AudioRow cardId="welcome" {recording} />
            <p class="hint" aria-hidden="true"><Icon name="cards" size={20} />{t('welcomeTapHint')}</p>
          </div>
          <div class="face back" inert={!turned}>
            <p class="meaning">{t('welcomeMeaning')}</p>
            <p class="example" lang="en">{BEFORE}<strong>{EXPRESSION}</strong>{AFTER}</p>
          </div>
        </div>
      </div>
    </div>
    <!-- The ways on stay at the foot, in sight on every phone; what is above them scrolls if it must (R83) -->
    <div class="foot actions">
      {#if installFirst}
        <button class="btn-primary" type="button" onclick={() => homeScreen.add()}>
          <Icon name="phone" size={24} /><ButtonLabel text={t('addToHomeScreen')} />
        </button>
        <p class="note">{t('welcomeInstallNote')}</p>
        <button class="btn-text quiet" type="button" onclick={() => (warned = true)}>
          {inSafari ? t('continueInSafari') : t('continueInBrowser')}
        </button>
      {:else}
        <button class="btn-primary" type="button" onclick={signIn}>
          <ButtonLabel text={t('getStarted')} />
        </button>
        {#if homeScreen.androidWelcome}
          <button class="btn-text" type="button" onclick={() => homeScreen.add()}>
            {t('addToHomeScreen')}
          </button>
        {/if}
        <p class="note">
          {homeScreen.androidWelcome ? t('welcomeFreeNote') : `${t('welcomeFreeNote')} ${t('welcomeSaveNote')}`}
        </p>
      {/if}
    </div>
  </div>
</div>

{#if installFirst}
  <ConfirmSheet
    open={warned}
    onclose={() => (warned = false)}
    title={t('browserWarningTitle')}
    body={inSafari ? t('browserWarningSafari') : t('browserWarningBrowser')}
    confirm={{ label: t('addToHomeScreen'), onclick: () => leaveWarning(() => void homeScreen.add()) }}
    cancel={{
      label: inSafari ? t('continueInSafariAnyway') : t('continueInBrowserAnyway'),
      onclick: () => leaveWarning(signIn)
    }}
  />
{/if}

<style>
  /* One raised surface on Welcome. The two edges stay still while the sample turns (0323). */
  .surface {
    background: none;
    box-shadow: none;
    border-radius: 0;
  }
  .scroll {
    display: flex;
    flex-direction: column;
    gap: var(--section-gap);
    padding-block: var(--section-gap) calc(var(--section-gap) + 4 * var(--grid));
  }
  .screen-lead {
    margin: 0;
  }
  .deck {
    margin-block: auto;
    border-radius: var(--radius-surface);
    background: var(--accent);
    box-shadow:
      0 calc(4 * var(--grid)) 0 calc(-2 * var(--grid)) var(--accent),
      0 calc(8 * var(--grid)) 0 calc(-4 * var(--grid)) var(--track);
  }
  .card {
    position: relative;
    display: grid;
    border-radius: inherit;
    background: var(--surface);
    box-shadow: var(--surface-shadow);
  }
  .turn {
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }
  /* Over the turn button, which takes every tap but the play button's: the faces let taps through */
  .face {
    position: relative;
    grid-area: 1 / 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: calc(5 * var(--grid));
    padding: var(--pad);
    pointer-events: none;
  }
  .front {
    justify-content: flex-start;
  }
  .card.turned .front,
  .card:not(.turned) .back {
    opacity: 0;
  }
  /* With large text the hidden example can push the actions a full screen below the expression. */
  :global(:root[data-large-text]) .face[inert] {
    display: none;
  }
  .expression {
    margin: 0;
    font-size: var(--fs-screen);
    font-weight: 700;
    letter-spacing: var(--track-display);
    line-height: 1.06;
    text-wrap: balance;
  }
  .hint {
    display: flex;
    align-items: center;
    gap: calc(2 * var(--grid));
    margin: auto 0 0;
    font-size: var(--fs-footnote);
    font-weight: 600;
    letter-spacing: var(--track-small);
    color: var(--accent-text);
  }
  .meaning,
  .example {
    margin: 0;
    font-size: var(--fs-reading);
  }
  .meaning {
    font-weight: 600;
  }
  /* As on the study card: the sentence under the meaning, the expression in it marked */
  .example {
    color: var(--ink-2);
  }
  .example strong {
    color: var(--accent-text);
    font-weight: 700;
  }
  .actions {
    gap: var(--text-gap);
    padding-top: var(--pad);
  }
  /* The way on in the browser stays in sight, a step quieter than the recommended one (decision 0101) */
  .quiet {
    color: var(--ink-2);
    font-size: var(--fs-callout);
    letter-spacing: var(--track-small);
  }
  @media (max-height: 49em) {
    .scroll {
      padding-block: var(--text-gap) calc(8 * var(--grid));
      gap: calc(4 * var(--grid));
    }
    .face {
      gap: calc(2 * var(--grid));
      padding-block: calc(4 * var(--grid));
    }
    .actions {
      gap: calc(2 * var(--grid));
      padding-block: var(--text-gap);
    }
  }
  .note {
    margin: 0;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    line-height: 1.45;
    color: var(--ink-2);
    text-align: center;
    text-wrap: balance;
  }
</style>
