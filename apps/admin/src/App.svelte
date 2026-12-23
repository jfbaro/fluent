<script lang="ts">
  /**
   * Fluent Admin: online only, for a computer first and fine on a phone (decision 0062). The navigation sits on the
   * left of a wide screen and across the top of a narrow one; each section is one page, with its own place in the
   * browser's history and its own tab title, so Back returns to the section before (design audit D09). A learner's progress and
   * private notes are never visible here: they are the learner's alone, even where the account keeps a copy (0114).
   */
  import { wording } from './lib/wording.ts';

  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import { clearError, feedback } from './lib/feedback.svelte.ts';
  import { scrollEdges } from './lib/scroll-edges.ts';
  import { tick } from 'svelte';
  import { PASSKEYS, SECTIONS, sectionOf, sectionTitle, type Section } from './lib/sections.ts';
  import { needsSignIn, passkeysHere, session, signOut, startSession, takeSection } from './lib/session.svelte.ts';
  import Catalog from './screens/Catalog.svelte';
  import Health from './screens/Health.svelte';
  import Invitations from './screens/Invitations.svelte';
  import Overview from './screens/Overview.svelte';
  import Passkeys from './screens/Passkeys.svelte';
  import People from './screens/People.svelte';
  import Releases from './screens/Releases.svelte';
  import SignIn from './screens/SignIn.svelte';
  import Submissions from './screens/Submissions.svelte';
  import Usage from './screens/Usage.svelte';

  const phone = matchMedia('(max-width: 767px)').matches;
  const ordered = phone
    ? [...SECTIONS].sort((a, b) => Number(b.id === 'invitations') - Number(a.id === 'invitations'))
    : SECTIONS;
  let passkeys = $state(false);
  const sections = $derived(passkeys ? [...ordered, PASSKEYS] : ordered);
  let section = $state<Section>(sectionOf(location.hash || takeSection(), phone));

  /** A tab pressed: a new history entry, so Back comes here again */
  function open(id: Section) {
    if (id !== section) history.pushState(null, '', `#${id}`);
    void show(id);
  }

  /** Shows a section and moves focus to its title, as a page load would, so a screen reader starts there */
  async function show(id: Section) {
    // The section already on screen keeps its error, and the Reload that goes with it (R600)
    if (id !== section) clearError();
    section = id;
    await tick();
    document.querySelector<HTMLElement>('.main .page-title')?.focus({ preventScroll: true });
    scrollTo({ top: 0 });
  }

  /** Loads the open section's data again after a request that got no answer */
  function reload() {
    const again = feedback.reload;
    clearError();
    again?.();
  }

  function focusRetry(button: HTMLButtonElement) {
    button.focus();
  }

  /**
   * Keeps the open section's tab in view where the tabs scroll sideways across a phone's top, centred so the tabs on
   * either side show too. Only the row scrolls: the page stays where it is.
   */
  function inView(row: HTMLElement, _shown: unknown) {
    const center = () => {
      if (row.scrollWidth <= row.clientWidth) return;
      const tab = row.querySelector<HTMLElement>('[aria-current]');
      if (tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
    };
    const observer = new ResizeObserver(center);
    observer.observe(row);
    for (const tab of row.children) observer.observe(tab);
    return { update: () => void tick().then(center), destroy: () => observer.disconnect() };
  }

  $effect(() => {
    void startSession();
  });

  // Offered only where this site has a name to make them for and this browser can keep one (0535)
  $effect(() => {
    if (session.access) void passkeysHere().then((here) => (passkeys = here));
  });

  $effect(() => {
    if (needsSignIn()) {
      document.title = 'Fluent Admin';
      return;
    }
    if (location.hash !== `#${section}`) history.replaceState(null, '', `#${section}`);
    document.title = sectionTitle(section);
  });

  // Back, Forward and a fragment typed in the address bar open the section they name
  $effect(() => {
    const follow = () => void show(sectionOf(location.hash));
    addEventListener('popstate', follow);
    return () => removeEventListener('popstate', follow);
  });
</script>

{#if session.step === 'checking' || session.step === 'signingOut'}
  <main class="loading meta"><p role="status">{session.step === 'checking' ? 'Loading…' : wording.signingOut}</p></main>
{:else if session.step}
  {@const leaving = session.step === 'signOutFailed'}
  <main class="alone">
    <section class="panel">
      <h1 class="panel-title">Fluent Admin</h1>
      <p class="note" role="alert" id="session-error">{wording[session.step]}</p>
      <button
        class="button primary"
        aria-describedby="session-error"
        use:focusRetry
        onclick={leaving ? signOut : startSession}
      >
        {leaving ? wording.signOut : wording.reload}
      </button>
    </section>
  </main>
{:else if needsSignIn()}
  <SignIn />
{:else if session.me?.role !== 'admin'}
  <main class="alone">
    <section class="panel">
      <h1 class="panel-title">Administrator access required</h1>
      <p class="note">
        <EmailAddress address={session.me?.email ?? ''} /> is a learner account. Open Fluent at
        <a href="/">the learner app</a>.
      </p>
      <button class="button" onclick={signOut}>{wording.signOut}</button>
    </section>
  </main>
{:else}
  <div class="shell">
    <header class="side">
      <div class="brand">
        <img src="./icon.svg" alt="" width="32" height="32" />
        <span><strong>Fluent</strong> <span class="role">Admin</span></span>
      </div>
      <nav aria-label="Sections" use:scrollEdges use:inView={[section, sections]}>
        {#each sections as s (s.id)}
          <button
            class:active={section === s.id}
            aria-current={section === s.id ? 'page' : undefined}
            onclick={() => open(s.id)}
          >
            {s.label}
          </button>
        {/each}
      </nav>
      <div class="account">
        <span class="meta"><EmailAddress address={session.me.email} /></span>
        <button class="link" onclick={signOut}>{wording.signOut}</button>
      </div>
    </header>
    <main class="main">
      {#if feedback.error}
        <div class="alert failure">
          <p role="alert">{feedback.error}</p>
          {#if feedback.reload}<button class="button quiet" onclick={reload}>{wording.reload}</button>{/if}
        </div>
      {/if}
      {#if section === 'overview'}<Overview />
      {:else if section === 'invitations'}<Invitations />
      {:else if section === 'usage'}<Usage />
      {:else if section === 'health'}<Health />
      {:else if section === 'users'}<People self={session.me.id} />
      {:else if section === 'submissions'}<Submissions />
      {:else if section === 'catalog'}<Catalog />
      {:else if section === 'passkeys'}<Passkeys />
      {:else}<Releases />{/if}
    </main>
  </div>
{/if}

<div class="toast-host" aria-live="polite">
  {#if session.access && feedback.notice}<p class="toast" role="status">{feedback.notice}</p>{/if}
</div>

<style>
  .loading {
    min-height: 100vh;
    display: grid;
    place-items: center;
  }
  .alone {
    max-width: 480px;
    margin: 0 auto;
    padding: calc(64px + env(safe-area-inset-top)) var(--gutter) 48px;
  }
  .alone .note {
    margin: 8px 0 20px;
  }

  /* Phone and tablet: the brand and Sign out on top, the sections as tabs in a row that scrolls sideways under them.
     The brand, the first tab's word, the page title and the panels all start on the gutter. */
  .shell {
    min-height: 100vh;
  }
  .side {
    position: sticky;
    --brand-height: max(var(--tabbar), 1.5em);
    top: calc(-1 * var(--brand-height));
    z-index: 5;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 12px;
    padding: env(safe-area-inset-top) var(--gutter) 0;
    background: var(--page);
    box-shadow: inset 0 -1px var(--line);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--brand-height);
    font-size: var(--fs-subhead);
    font-weight: 750;
    letter-spacing: var(--track-list);
  }
  .brand img {
    border-radius: var(--inset);
  }
  .role {
    font-weight: 500;
    color: var(--ink-2);
  }
  nav {
    grid-column: 1 / -1;
    grid-row: 2;
    display: flex;
    gap: 24px;
    overflow-x: auto;
    scrollbar-width: none;
    margin: 0 calc(-1 * var(--gutter));
    padding: 0 var(--gutter);
    scroll-padding-inline: var(--gutter);
  }
  @media (max-width: 1023.98px) {
    .brand {
      container-type: inline-size;
    }
    @container (width < 9em) {
      .brand strong {
        display: none;
      }
    }
    nav button:focus-visible {
      outline-offset: calc(-1 * var(--inset) / 2);
    }
  }
  nav::-webkit-scrollbar {
    display: none;
  }
  /* The row fades only at an end that has more tabs past it */
  nav:global(.more-after) {
    mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
  }
  nav:global(.more-before) {
    mask-image: linear-gradient(to left, #000 calc(100% - 40px), transparent);
  }
  nav:global(.more-before.more-after) {
    mask-image: linear-gradient(to right, transparent, #000 40px, #000 calc(100% - 40px), transparent);
  }
  nav button {
    flex: none;
    min-height: var(--tap);
    padding: 2px 0 0;
    border-bottom: 2.5px solid transparent;
    color: var(--ink-2);
    font-weight: 600;
    transition:
      color var(--dur-fast),
      border-color var(--dur-fast);
  }
  nav button:hover {
    color: var(--ink);
  }
  nav button.active {
    color: var(--accent-text);
    border-bottom-color: var(--accent);
  }
  .account {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .account .meta {
    display: none;
  }
  .main {
    padding: 0 var(--gutter) calc(48px + env(safe-area-inset-bottom));
    min-width: 0;
  }
  .failure {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 16px;
    margin-top: 20px;
  }
  .failure p {
    margin: 0;
  }
  .failure .button {
    margin-left: calc(-1 * var(--inset));
  }

  /* A computer: the sections in a column on the left, the signed-in address and Sign out at its foot. The brand's
     icon, each section's word and the address start on one line. */
  @media (min-width: 1024px) {
    .shell {
      display: grid;
      grid-template-columns: min(30vw, clamp(14rem, 18vw, 16rem)) minmax(0, 1fr);
    }
    .side {
      top: 0;
      height: 100dvh;
      scroll-padding-block: var(--inset);
      overflow-y: auto;
      background: var(--field);
      border-right: var(--hairline) solid var(--line);
      display: flex;
      flex-direction: column;
      align-items: stretch;
      padding: var(--pad) var(--gutter);
      box-shadow: none;
    }
    .brand {
      flex: none;
      padding-left: var(--inset);
      margin-bottom: var(--gutter);
      font-size: var(--fs-callout);
    }
    nav {
      flex: none;
      flex-direction: column;
      gap: 0.25em;
      overflow: visible;
      padding: 0;
      margin: 0;
    }
    nav:global(.more-before),
    nav:global(.more-after) {
      mask-image: none;
    }
    nav button {
      padding: 0.4em var(--inset);
      font-weight: 500;
      border: 0;
      border-radius: var(--radius-control);
      text-align: left;
      transition: background var(--dur-fast);
    }
    nav button.active {
      background: var(--accent);
      color: var(--accent-ink);
      font-weight: 650;
    }
    .account {
      margin-top: auto;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: var(--gutter) var(--inset) 0;
    }
    .account .meta {
      display: block;
      max-width: 100%;
    }
    .main {
      width: 100%;
      max-width: 80rem;
      justify-self: center;
      padding: calc(2 * var(--gutter)) clamp(var(--pad), 3vw, 3.5rem) calc(3 * var(--pad));
    }
    .failure {
      margin: 0 0 24px;
    }
  }

  .toast-host {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(24px + env(safe-area-inset-bottom));
    display: flex;
    justify-content: center;
    pointer-events: none;
    z-index: 20;
  }
  .toast {
    margin: 0 var(--gutter);
    padding: 12px 20px;
    border-radius: var(--radius-control);
    background: var(--ink);
    color: var(--page);
    font-weight: 600;
    box-shadow: 0 10px 30px -10px var(--scrim);
    animation: rise var(--dur) var(--ease-out);
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }
</style>
