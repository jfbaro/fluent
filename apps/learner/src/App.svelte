<script lang="ts">
  /** Show the learner’s current screen with the right navigation and return path (0084). */
  import Brand from './components/Brand.svelte';
  import appIcon from './assets/icons/icon.svg';
  import DesktopNote from './components/DesktopNote.svelte';
  import Toast, { dismissToast, toast } from './components/Toast.svelte';
  import Account from './screens/Account.svelte';

  import Choice from './screens/Choice.svelte';
  import Downloads from './screens/Downloads.svelte';
  import Expression from './screens/Expression.svelte';
  import Library from './screens/Library.svelte';
  import Progress from './screens/Progress.svelte';
  import Pronunciation from './screens/Pronunciation.svelte';
  import Reminders from './screens/Reminders.svelte';
  import Settings from './screens/Settings.svelte';
  import Study from './screens/Study.svelte';
  import SwipeGuide from './screens/SwipeGuide.svelte';
  import TabBar from './components/TabBar.svelte';
  // After the screens on purpose: imported first, it pulls the strings and settings into the main script, and every
  // release would download them again with it (updates.spec.ts counts the files a new release fetches).
  import InstallSteps from './components/InstallSteps.svelte';
  import { allowSoundOnTap } from './lib/audio.svelte.ts';
  import { app } from './lib/app.svelte.ts';
  import { prepareInterface, t, uiLanguage } from './lib/i18n/i18n.svelte.ts';
  import { edgeBack, edgeBackSupported } from './lib/platform/edge-back.ts';
  import { frameProbe } from './lib/usage/frames.ts';
  import { runScreen } from './lib/usage/last-run.ts';
  import { parse, router, tabOf, TABS, type Route, type Tab } from './lib/router.svelte.ts';
  import { tick } from 'svelte';
  import { fade } from 'svelte/transition';
  import { usage } from './lib/usage/usage.ts';
  import { DESKTOP_QUERY, prefersReducedMotion, standalone } from './lib/platform/platform.ts';
  import { reminders } from './lib/reminders.svelte.ts';
  import { homeScreen } from './lib/platform/home-screen.svelte.ts';
  import { endListen } from './lib/listen/listen-entry.ts';
  import { loadOnce } from './lib/load-once.ts';
  import { study } from './lib/study/study.svelte.ts';

  // Listen and its settings load only when the learner opens them (decision 0051).
  const AddExpression = loadOnce(() => import('./screens/AddExpression.svelte'));
  const ListenSetup = () => import('./screens/Listen.svelte');
  const ListenPlayer = () => import('./screens/ListenPlayer.svelte');
  const ListenSettings = () => import('./screens/ListenSettings.svelte');
  const aboutScreens = () => import('./screens/about-screens.ts');
  const studySettings = () => import('./screens/study-settings-screens.ts');

  /** How long the note that a new phone's progress keeps coming stays: longer than a toast, as it is read once */
  const RESTORE_NOTE_MS = 6000;
  const route = $derived(router.route);
  /** Opened from the Home Screen, where an iPhone has just shown the launch image */
  const installed = standalone();
  /** The tab of the screen on show, so the tab bar shows under it (decision 0084); none while signed out */
  const tab = $derived(app.boot === 'ready' ? tabOf(route) : null);
  // Library is where Add expression and its editing open: their code comes while the list shows, so the screen
  // slides in whole
  $effect(() => {
    if (tab === '/library') void AddExpression();
  });

  // Read the moved release marker once, after the first screen. Leave deep links and offline launches alone.
  let destination = $state('');
  $effect(() => {
    if (app.boot !== 'ready' && app.boot !== 'signed-out') return;
    const tag = document.querySelector<HTMLMetaElement>('meta[name="fluent-moved"]');
    if (!tag?.content.startsWith('https://')) return;
    const address = tag.content;
    tag.remove();
    if (
      navigator.onLine &&
      ['study', 'welcome', 'sign-in'].includes(router.route.name) &&
      !app.invitationLink &&
      !app.invitation &&
      !app.alreadyJoined
    )
      requestAnimationFrame(() => requestAnimationFrame(() => (destination = address)));
  });

  // The screens of someone signed out load only for them, so a signed-in learner's first card never waits for them
  // (decision 0075). Account, where a learner signs out, fetches them ahead, so Sign in slides in at once. Your way,
  // right after the first sign-in, comes with them (decision 0079). So does a session that ended, for Sign in
  // again (decision 0106).
  let signedOut = $state.raw<typeof import('./screens/signed-out-screens.ts') | null>(null);
  let signedOutFailed = $state(false);
  $effect(() => {
    if (signedOut || signedOutFailed) return;
    if (
      !destination &&
      app.boot !== 'signed-out' &&
      route.name !== 'account' &&
      route.name !== 'your-way' &&
      !app.sessionEnded &&
      !route.name.startsWith('sign-in')
    )
      return;
    import('./screens/signed-out-screens.ts').then(
      (screens) => (signedOut = screens),
      () => (signedOutFailed = true)
    );
  });

  // Follow rotation and folding. Continuing dismisses this one notice for the visit (0164).
  const desktopQuery = matchMedia(DESKTOP_QUERY);
  let onDesktop = $state(desktopQuery.matches && !continuedHere());
  $effect(() => {
    function update() {
      onDesktop = desktopQuery.matches && !continuedHere();
    }
    desktopQuery.addEventListener('change', update);
    return () => desktopQuery.removeEventListener('change', update);
  });
  function continuedHere(): boolean {
    try {
      return sessionStorage.getItem('fluent.desktopOk') === '1';
    } catch {
      return false;
    }
  }
  function continueHere() {
    onDesktop = false;
    try {
      sessionStorage.setItem('fluent.desktopOk', '1');
    } catch {
      /* the note shows again next visit */
    }
  }

  // The service worker writes reminder notifications in the interface language (decision 0024); monthly reminders,
  // no longer offered, become weekly (decision 0112).
  $effect(() => {
    if (app.boot !== 'ready' || reminders.choice === 'off') return;
    void t('reminderTitle');
    void reminders.sendCopy();
    void reminders.moveOffMonthly();
  });

  // Listen keeps only its own counts and holds Study's card clock; leaving it stops its sound (decisions 0050, 0064).
  const listening = $derived(route.name === 'listen' || route.name === 'listen-player');
  $effect(() => {
    usage.quiet(listening);
    study.holdClock(listening);
    if (!listening) endListen();
  });

  // The screen a crash would name (decision 0116)
  $effect(() => runScreen(route.name));

  // Usage statistics: which screens open, and how smooth the push and pop motion is.
  $effect(() => {
    const name = route.name;
    void route.path;
    if (app.boot !== 'ready' || listening) return;
    usage.screen(name);
    if (router.direction === 'none' || prefersReducedMotion()) return;
    const stop = frameProbe('nav');
    const timer = setTimeout(stop, PUSH_MS + 60);
    return () => clearTimeout(timer);
  });

  // A language chosen in Settings, or after a restore, takes its place as soon as its copy has loaded (decision 0083)
  $effect(() => {
    void prepareInterface(uiLanguage());
  });

  // The page's language follows the interface, so screen readers and line breaking use the right one.
  $effect(() => {
    document.documentElement.lang = uiLanguage();
  });

  // A toast, and the Home Screen steps, belong to the screen that raised them.
  $effect(() => {
    void route.path;
    if (!route.path.startsWith('/settings')) document.title = 'Fluent';
    dismissToast();
    homeScreen.closeGuide();
  });
  // The wait for a new phone's progress ran out: the first screen says it keeps coming (decision 0188), and a reset of
  // the account's progress says why it is all new (0402). After the effect above, which clears the toast of the screen
  // before.
  $effect(() => {
    if (app.boot === 'ready' && app.alreadyJoined) {
      app.alreadyJoined = false;
      toast(t('invitationUnused'), undefined, RESTORE_NOTE_MS);
    }
    if (app.boot === 'ready' && app.progressErased) {
      app.progressErased = false;
      toast(t('progressWasReset'), undefined, RESTORE_NOTE_MS);
    }
    if (app.boot !== 'ready' || !app.restoreContinues) return;
    app.restoreContinues = false;
    toast(t('restoreContinues'), undefined, RESTORE_NOTE_MS);
  });
  /** The screens of someone signed out: the welcome and the ways to sign in */
  const authRoute = $derived(route.name === 'welcome' || route.name.startsWith('sign-in'));
  /** A learner whose session ended signs in again over the open profile, Google's answer included (decision 0106) */
  const signingInAgain = $derived(
    route.name.startsWith('sign-in') && (app.sessionEnded || (route.name === 'sign-in-google' && app.googlePending()))
  );

  // History can lead anywhere (Back after signing out, Back after signing in). A locked profile always lands on
  // Sign in, never on a blank protected screen, and a signed-in learner never lands on the sign-in screens, unless
  // signing in again.
  $effect(() => {
    if (app.boot === 'signed-out' && !authRoute) router.go('/sign-in', { replace: true, direction: 'none' });
    else if (app.boot === 'ready' && authRoute && !signingInAgain) router.go('/', { replace: true, direction: 'none' });
  });

  /** A native push or pop: how long the screens slide, and their easing (a long, soft landing) */
  const PUSH_MS = 360;
  const ease = (t: number) => 1 - Math.pow(1 - t, 3.2);

  // Edge swipe back (installed iPhone app): the previous screen is rendered under the current one while
  // the finger drags. A committed drag finishes the normal pop transition from where the finger left it.
  const edgeEnabled = edgeBackSupported();
  let under = $state<Route | null>(null);
  let underEl: HTMLElement | undefined = $state();
  let stackEl: HTMLElement | undefined = $state();
  /** Progress (0..1) of a committed edge swipe; the pop transition starts there instead of at rest */
  let edgeFrom = 0;

  const edgeOptions = {
    enabled: () =>
      edgeEnabled &&
      app.boot === 'ready' &&
      !TABS.includes(route.path as Tab) &&
      !document.querySelector('dialog[open]') &&
      router.backTarget() !== null,
    reveal: async () => {
      under = parse(router.backTarget() ?? '/');
      await tick();
      return underEl ?? null;
    },
    current: () => stackEl?.querySelector<HTMLElement>('.layer:not(.under)') ?? null,
    commit: (progress: number) => {
      if (router.confirmBack?.()) return false;
      edgeFrom = progress;
      router.back();
    },
    cancel: () => (under = null)
  };

  // The pop transition replaces the underlay in the same frame, at the same position.
  $effect(() => {
    void route.path;
    under = null;
    edgeFrom = 0;
  });

  // Both sides of a push or pop follow the same curve. Back can begin part of the way across the screen.
  function slide(_node: Element, entering: boolean) {
    const dir = router.direction;
    if (dir === 'none' || prefersReducedMotion()) return { duration: 0 };
    const from = dir === 'back' ? edgeFrom : 0;
    const front = (dir === 'forward') === entering;
    return {
      duration: PUSH_MS * (1 - from * 0.6),
      easing: ease,
      css: (t: number) => {
        if (front) return `z-index:2;transform:translate3d(${(1 - (1 - from) * t) * 100}%,0,0);--edge-shade:${t}`;
        const away = (1 - from) * (1 - t);
        return `z-index:1;transform:translate3d(${-28 * away}%,0,0);opacity:${1 - 0.35 * away}`;
      }
    };
  }

  // The outgoing animation starts just after outrostart. A browser cancellation skips its
  // finish event and leaves the old screen inert in the stack. Only finish our own slide,
  // never a child or a transition Svelte has already discarded (0316).
  function watchExit(layer: HTMLElement) {
    queueMicrotask(() => {
      const exit = layer.getAnimations().at(-1);
      exit?.addEventListener(
        'cancel',
        () => {
          if (layer.isConnected && layer.inert && exit.effect && exit.playState === 'idle') exit.finish();
        },
        { once: true }
      );
    });
  }
</script>

<!-- A screen that loads when opened, whose file did not come: say so rather than leave a blank page (R93) -->
{#snippet couldNotOpen()}
  <div class="splash">
    <Brand />
    <p>{t('screenFailed')}</p>
    <button class="btn-primary" onclick={() => location.reload()}>{t('tryAgain')}</button>
  </div>
{/snippet}

{#snippet screen(r: Route)}
  {#if r.name === 'study'}<Study />
  {:else if r.name === 'welcome' && signedOut}<signedOut.Welcome />
  {:else if r.name === 'your-way' && signedOut}<signedOut.YourWay />
  {:else if r.name === 'sign-in' && signedOut}<signedOut.SignIn />
  {:else if r.name === 'sign-in-email' && signedOut}<signedOut.SignInEmail />
  {:else if r.name === 'sign-in-code' && signedOut}<signedOut.SignInCode />
  {:else if r.name === 'sign-in-google' && signedOut}<signedOut.SignInGoogle />
  {:else if r.name === 'library'}<Library />
  {:else if r.name === 'expression' && r.param}<Expression id={r.param} />
  {:else if r.name === 'add' || (r.name === 'edit' && r.param)}{#await AddExpression() then m}<m.default
        editId={r.param ?? undefined}
      />{:catch}{@render couldNotOpen()}{/await}
  {:else if r.name === 'progress'}<Progress />
  {:else if r.name === 'settings'}<Settings />
  {:else if r.name === 'pronunciation'}<Pronunciation />
  {:else if r.name === 'downloads'}<Downloads />
  {:else if r.name === 'account'}<Account />
  {:else if r.name === 'invitations'}{#await aboutScreens() then m}<m.Invitations
      />{:catch}{@render couldNotOpen()}{/await}
  {:else if r.name === 'about'}{#await aboutScreens() then m}<m.About />{:catch}{@render couldNotOpen()}{/await}
  {:else if r.name === 'settings-study'}{#await studySettings() then m}<m.StudySettings
      />{:catch}{@render couldNotOpen()}{/await}
  {:else if r.name === 'swipe-guide'}<SwipeGuide />
  {:else if r.name === 'reminders'}<Reminders />
  {:else if r.name === 'listen'}{#await ListenSetup() then m}<m.default />{:catch}{@render couldNotOpen()}{/await}
  {:else if r.name === 'listen-player'}{#await ListenPlayer() then m}<m.default
      />{:catch}{@render couldNotOpen()}{/await}
  {:else if r.name === 'settings-listen'}{#await ListenSettings() then m}<m.default
      />{:catch}{@render couldNotOpen()}{/await}
  {:else if r.name === 'topics'}{#await studySettings() then m}<m.Topics />{:catch}{@render couldNotOpen()}{/await}
  {:else if r.name === 'appearance' || r.name === 'interface' || r.name === 'explanations' || r.name === 'new-cards'}<Choice
      kind={r.name}
    />
  {/if}
{/snippet}

{#if app.boot === 'ready' || (app.boot === 'signed-out' && authRoute && signedOut)}
  <div class="stack" bind:this={stackEl} use:edgeBack={edgeOptions}>
    {#if under}
      <div class="layer under" class:tabbed={!!tabOf(under)} bind:this={underEl} aria-hidden="true" inert>
        {@render screen(under)}
      </div>
    {/if}
    {#key route.path}
      <div
        class="layer"
        class:tabbed={!!tab}
        in:slide={true}
        out:slide={false}
        onoutrostart={(event) => watchExit(event.currentTarget)}
      >
        {@render screen(route)}
      </div>
    {/key}
  </div>
  {#if tab}<div class="tab-bar" transition:fade={{ duration: prefersReducedMotion() ? 0 : 160 }}>
      <TabBar current={tab} />
    </div>{/if}
{:else if app.boot === 'failed' || (app.boot === 'signed-out' && signedOutFailed)}
  <div class="splash">
    <Brand />
    <p>{t('preparingFailed')}</p>
    <button class="btn-primary" onclick={() => (app.boot === 'failed' ? app.retry() : location.reload())}>
      {t('tryAgain')}
    </button>
  </div>
{:else if app.restoring}
  <!-- A new phone right after sign-in: its progress comes from the server first, for at most 15 seconds (0114) -->
  <div class="splash" aria-busy="true">
    <Brand />
    <div role="status" class="restoring">
      <p>{t('restoringProgress')}</p>
      {#if app.restoreSlow}<p class="slow">{t('restoringSlow')}</p>{/if}
    </div>
  </div>
{:else if installed}
  <!-- Opened from the Home Screen: the launch image's icon stays where it was until the first screen (decision 0087) -->
  <div class="splash launch" aria-busy="true"><img src={appIcon} alt="" width="112" height="112" /></div>
{:else}
  <div class="splash" aria-busy="true"><Brand /></div>
{/if}

<!-- The first tap anywhere lets the phone play sound that no tap starts, such as Play automatically (R137) -->
<svelte:window onpointerup={allowSoundOnTap} ontouchend={allowSoundOnTap} onclick={allowSoundOnTap} />
<Toast />
<!-- One sheet of steps where the browser has no one-step prompt, from the welcome, All done, Settings and Reminders (0074, 0088) -->
{#if homeScreen.offered}<InstallSteps />{/if}
{#if destination && app.online && signedOut && !onDesktop && ['study', 'welcome', 'sign-in'].includes(route.name)}
  <signedOut.Moved address={destination} onclose={() => (destination = '')} />
{/if}
{#if onDesktop}<DesktopNote oncontinue={continueHere} />{/if}

<style>
  .stack {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .layer.under {
    z-index: 0;
    pointer-events: none;
    transform: translate3d(-28%, 0, 0);
    opacity: 0.65;
  }
  .layer:not(.under) {
    z-index: 1;
  }
  .layer {
    position: absolute;
    inset: 0;
    background: var(--page);
    /* What lies under a screen's surface: the home indicator, and the tab bar on the screens that show it */
    --below: env(safe-area-inset-bottom);
  }
  .layer.tabbed {
    --below: calc(var(--tabbar) + env(safe-area-inset-bottom));
  }
  /* The shade along the left edge of a moving screen: painted once, faded by opacity, never a moving box-shadow */
  .layer::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    right: 100%;
    width: 32px;
    background: linear-gradient(to left, rgba(0, 0, 0, 0.1), transparent);
    opacity: var(--edge-shade, 0);
    pointer-events: none;
  }
  .splash {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 22px;
    padding: 32px;
    text-align: center;
    color: var(--ink-2);
    font-size: var(--fs-callout);
    letter-spacing: var(--track-small);
    animation: fade-in var(--dur-slow) var(--dur-slow) both;
  }
  /* Under the launch image, so no fade: the same icon in the same place */
  .restoring {
    display: grid;
    gap: 12px;
    max-width: 30ch;
  }
  .restoring p {
    margin: 0;
  }
  .restoring .slow {
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    animation: fade-in var(--dur-slow) both;
  }
  .splash.launch {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .splash,
    .restoring .slow {
      animation: none;
    }
  }
  .splash :global(.btn-primary) {
    width: auto;
    padding: 0 28px;
  }
</style>
