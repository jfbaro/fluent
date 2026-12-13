<script lang="ts">
  /**
   * Fluent Admin: online only, for a computer first and fine on a phone (decision 0062). The navigation sits on the
   * left of a wide screen and across the top of a narrow one; each section is one page. Learner progress is never
   * visible here: it stays on devices.
   */
  import EmailAddress from '@fluent/shared/components/EmailAddress.svelte';
  import { feedback } from './lib/feedback.svelte.ts';
  import { SECTIONS, sectionOf, type Section } from './lib/sections.ts';
  import { needsSignIn, session, signOut, startSession } from './lib/session.svelte.ts';
  import Catalog from './screens/Catalog.svelte';
  import Overview from './screens/Overview.svelte';
  import People from './screens/People.svelte';
  import Releases from './screens/Releases.svelte';
  import SignIn from './screens/SignIn.svelte';
  import Submissions from './screens/Submissions.svelte';
  import Usage from './screens/Usage.svelte';

  let section = $state<Section>(sectionOf(location.hash));

  function open(id: Section) {
    section = id;
    feedback.error = '';
  }

  /** Keeps the open section's button in view where the sections scroll sideways across a phone's top */
  function inView(node: HTMLElement, active: boolean) {
    const show = (on: boolean) => on && node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    show(active);
    return { update: show };
  }

  $effect(() => {
    void startSession();
  });

  $effect(() => {
    if (!needsSignIn()) history.replaceState(null, '', `#${section}`);
  });
</script>

{#if session.checking}
  <div class="loading meta" role="status">Loading…</div>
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
      <button class="button" onclick={signOut}>Sign out</button>
    </section>
  </main>
{:else}
  <div class="shell">
    <header class="side">
      <div class="brand">
        <img src="./icon.svg" alt="" width="32" height="32" />
        <span>Fluent <span class="role">Admin</span></span>
      </div>
      <nav aria-label="Sections">
        {#each SECTIONS as s (s.id)}
          <button
            class:active={section === s.id}
            aria-current={section === s.id ? 'page' : undefined}
            onclick={() => open(s.id)}
            use:inView={section === s.id}
          >
            {s.label}
          </button>
        {/each}
      </nav>
      <div class="account">
        <span class="meta"><EmailAddress address={session.me.email} /></span>
        <button class="link" onclick={signOut}>Sign out</button>
      </div>
    </header>
    <main class="main">
      {#if feedback.error}<p class="alert" role="alert">{feedback.error}</p>{/if}
      {#if section === 'overview'}<Overview />
      {:else if section === 'usage'}<Usage />
      {:else if section === 'users'}<People self={session.me.id} />
      {:else if section === 'submissions'}<Submissions />
      {:else if section === 'catalog'}<Catalog />
      {:else}<Releases />{/if}
    </main>
  </div>
{/if}

<div class="toast-host" aria-live="polite">
  {#if feedback.notice}<p class="toast" role="status">{feedback.notice}</p>{/if}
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
    padding: calc(64px + env(safe-area-inset-top)) var(--inset) 48px;
  }
  .alone .note {
    margin: 8px 0 20px;
  }

  /* Phone and tablet: the brand and Sign out on top, the sections in a row that scrolls sideways under them */
  .shell {
    min-height: 100vh;
  }
  .side {
    position: sticky;
    top: 0;
    z-index: 5;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 12px;
    padding: env(safe-area-inset-top) var(--inset) 0;
    background: var(--page);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 56px;
    padding-left: 12px;
    font-size: var(--fs-row);
    font-weight: 750;
    letter-spacing: var(--track-list);
  }
  .brand img {
    border-radius: 8px;
  }
  .role {
    font-weight: 500;
    color: var(--ink-2);
  }
  nav {
    grid-column: 1 / -1;
    grid-row: 2;
    display: flex;
    gap: 4px;
    overflow-x: auto;
    scrollbar-width: none;
    padding: 4px 24px 12px 4px;
    margin: 0 -4px;
    /* The last sections fade at the edge, so the row reads as one that scrolls */
    mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
  }
  nav button {
    flex: none;
    min-height: var(--tap);
    padding: 0 14px;
    border-radius: var(--radius-control);
    color: var(--ink-2);
    font-weight: 600;
    transition: background var(--dur-fast);
  }
  nav button:hover {
    color: var(--ink);
  }
  nav button.active {
    background: var(--accent-soft);
    color: var(--accent-text);
  }
  .account {
    display: flex;
    align-items: center;
    gap: 16px;
    padding-right: 12px;
  }
  .account .meta {
    display: none;
  }
  .main {
    padding: 8px var(--inset) calc(48px + env(safe-area-inset-bottom));
    min-width: 0;
  }
  .main > .alert {
    margin-bottom: 16px;
  }

  /* A computer: the sections in a column on the left, the signed-in address and Sign out at its foot */
  @media (min-width: 1024px) {
    .shell {
      display: grid;
      grid-template-columns: 244px minmax(0, 1fr);
    }
    .side {
      height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      padding: 32px 16px 24px 20px;
    }
    .brand {
      min-height: 40px;
      padding-left: 12px;
      margin-bottom: 28px;
    }
    nav {
      flex-direction: column;
      overflow: visible;
      padding: 0;
      margin: 0;
      mask-image: none;
    }
    nav button {
      text-align: left;
    }
    .account {
      margin-top: auto;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 0 12px;
    }
    .account .meta {
      display: block;
      overflow-wrap: break-word;
      max-width: 100%;
    }
    .main {
      max-width: 1168px;
      padding: 32px 48px 64px 24px;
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
    margin: 0 var(--inset);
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
