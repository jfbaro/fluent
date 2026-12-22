<script module lang="ts">
  /** Read the local list and its verified indexes on a tap. Only an open list needs the audio indexes. */
  import { app } from '../lib/app.svelte.ts';
  import { listenAccess, readListenSource, soundAsked } from '../lib/listen/listen-entry.ts';
  import { listen } from '../lib/listen/listen-player.svelte.ts';
  import type { UserDb } from '../lib/storage/db.ts';
  import { study } from '../lib/study/study.svelte.ts';
  import { tabRead } from '../lib/tab-read.ts';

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
   * Listen (decisions 0050, 0099 and 0533): the player itself, silent, with the learner's pass where it stopped, or why
   * it cannot play yet. The pass plays missed expressions, then the chosen topics. Only Play starts the sound, or the
   * tap on Listen's own tab with "Play when opened" on; opening the app here, coming back or getting the network back
   * never does.
   */
  import ButtonLabel from '../components/ButtonLabel.svelte';
  import Icon from '../components/Icon.svelte';
  import ProgressRing from '../components/ProgressRing.svelte';
  import TopBar from '../components/TopBar.svelte';
  import { currentRelease } from '../lib/study/content.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { ListenProblem } from '../lib/listen/listen-media.ts';
  import {
    currentPass,
    missesLeftOut,
    newSeed,
    passOrder,
    poolOf,
    type PassOrder,
    type PassPlace
  } from '../lib/listen/listen-pass.ts';
  import { UNLOCK_CARDS } from '../lib/listen/listen-selection.ts';
  import { problemText, type Problem } from '../lib/listen/problem-text.ts';
  import { overflows } from '../lib/overflow.ts';
  import { router } from '../lib/router.svelte.ts';
  import { settings } from '../lib/settings.svelte.ts';
  import { fitText } from '@fluent/shared/fit-text';
  import { usage } from '../lib/usage/usage.ts';
  import { onDestroy, untrack } from 'svelte';
  import ListenPlayer from './ListenPlayer.svelte';

  type View =
    | { kind: 'loading' }
    | { kind: 'locked'; have: number }
    | { kind: 'problem'; problem: Problem }
    /** The pass is on the player. `leftOut`: missed expressions one of whose recordings is not published yet */
    | { kind: 'ready'; leftOut: number };

  let view = $state.raw<View>({ kind: 'loading' });
  const visit = untrack(() => router.route);
  let loads = 0;
  let left = false;
  onDestroy(() => (left = true));
  /** The tap that opened this screen asked for sound: only the first read answers it, never a later one */
  let asked = soundAsked();

  function problemOf(err: unknown): View {
    const p = err instanceof ListenProblem ? err : null;
    return { kind: 'problem', problem: { kind: p?.kind ?? 'failed', language: p?.language ?? null } };
  }

  /** The pass of now for a place: a new one, the next one when one ends, or this one after Shuffle changed */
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
    const current = () => !left && request === loads && app.db === db && router.route === visit;
    const play = asked;
    asked = false;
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
      const shuffle = untrack(() => settings.prefs.listenShuffle);
      const { order, place } = currentPass(source, saved, shuffle, listen.playable, Date.now(), newSeed);
      if (!order.cards.length) throw listen.missing();
      listen.show(order, place, rank);
      view = { kind: 'ready', leftOut: missesLeftOut(source, listen.playable) };
      if (play) void listen.play();
    } catch (err) {
      if (current()) view = problemOf(err);
    }
  }

  function reload() {
    view = { kind: 'loading' };
    void load();
  }

  $effect(() => void load());

  function listenInEnglish() {
    listen.useEnglishAudio();
    reload();
  }

  // With no connection, Try again could only fail again: the list waits for the connection and, once back online,
  // gets ready by itself. It plays nothing until the learner taps Play (decision 0187).
  const waitsForConnection = $derived(view.kind === 'problem' && view.problem.kind === 'offline');
  $effect(() => {
    if (app.online && waitsForConnection) untrack(() => void load());
  });
</script>

{#snippet goToStudy(secondary: boolean)}
  <button class={secondary ? 'btn-secondary' : 'btn-primary'} onclick={() => router.toTab('/')}>
    <ButtonLabel text={t('goToStudy')} />
  </button>
{/snippet}

{#if view.kind === 'ready' || (view.kind === 'loading' && settings.prefs.listenStarted)}
  <ListenPlayer ready={view.kind === 'ready'} leftOut={view.kind === 'ready' ? view.leftOut : 0} />
{:else}
  <div class="screen">
    <TopBar title={t('listen')}>
      {#snippet right()}
        <button class="icon-btn" aria-label={t('listenSettings')} onclick={() => router.go('/settings/listen')}>
          <Icon name="sliders" size={28} />
        </button>
      {/snippet}
    </TopBar>
    <div class="surface">
      {#if view.kind === 'problem'}
        {@const { kind, language } = view.problem}
        {@const message = problemText(view.problem)}
        {@const offerEnglish =
          kind === 'missing' && language === 'fr' && currentRelease()?.manifest.content.listen?.locales.en}
        <div class="scroll state" use:overflows>
          {#if offerEnglish}
            <p class="missing whole-words" role="alert" use:fitText={{ min: 0.65, text: message }}>
              {message}
            </p>
          {:else}
            <h2 class="state-title">{t('yourListeningList')}</h2>
            <p class="caption body" role="alert">{message}</p>
          {/if}
          {#if kind === 'missing'}<p class="caption body muted">
              {offerEnglish ? t('englishAudioHint') : t('audioMissingHint')}
            </p>{:else if kind === 'offline'}<p class="caption body muted">{t('audioOfflineHint')}</p>{/if}
        </div>
        <div class="foot">
          {#if offerEnglish}
            <button class="btn-primary" onclick={listenInEnglish}><ButtonLabel text={t('listenInEnglish')} /></button>
          {:else if kind !== 'missing' && kind !== 'offline'}
            <button class="btn-primary" onclick={reload}>{t('tryAgain')}</button>
          {/if}
          {@render goToStudy(true)}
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
        <div class="foot">{@render goToStudy(false)}</div>
      {:else}
        <div class="scroll state">
          <h2 class="state-title">{t('yourListeningList')}</h2>
          <p class="caption body" role="status">{t('preparingAudio')}</p>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .missing {
    margin: 0;
    font-weight: 600;
    line-height: 1.2;
    font-size: calc(var(--fs-row) * var(--fit, 1));
  }
  .state {
    display: flex;
    flex-direction: column;
    gap: calc(4 * var(--grid));
  }
  .state-mark {
    background: none;
    grid-template: 100% / 100%;
  }
  .state-mark :global(svg) {
    grid-area: 1 / 1;
  }
  .state .body {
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
</style>
