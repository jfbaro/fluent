<script lang="ts">
  /**
   * The tabs at the bottom (decision 0084): Study, Listen, Library, Progress and Settings, each with its name, always
   * in sight. The current tab is in the accent colour and its icon fills in. A tap on the current tab goes back to
   * its first screen, and on that screen scrolls it to the top.
   */
  import { fitText } from '@fluent/shared/fit-text';
  import { t } from '../lib/i18n.svelte.ts';
  import { listenPublished } from '../lib/listen-entry.ts';
  import { router, type Tab } from '../lib/router.svelte.ts';
  import type { StringKey } from '../lib/strings.ts';

  let { current }: { current: Tab } = $props();

  const LABELS: Record<Tab, StringKey> = {
    '/': 'studyTab',
    '/listen': 'listen',
    '/library': 'library',
    '/progress': 'progress',
    '/settings': 'settings'
  };
  // Listen is a tab only in a release that has its recordings
  const tabs: Tab[] = listenPublished()
    ? ['/', '/listen', '/library', '/progress', '/settings']
    : ['/', '/library', '/progress', '/settings'];

  function open(event: MouseEvent, tab: Tab) {
    event.preventDefault();
    if (router.route.path === tab) {
      document
        .querySelector('.stack > .layer:not(.under) .scroll')
        ?.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    router.toTab(tab);
  }
</script>

<nav
  class="tabs"
  aria-label={t('sections')}
  use:fitText={{ min: 0.9, text: tabs.map((tab) => t(LABELS[tab])).join('\n') }}
>
  {#each tabs as tab (tab)}
    <a
      class="tab"
      class:on={tab === current}
      href={tab}
      aria-current={tab !== current ? undefined : router.route.path === tab ? 'page' : 'true'}
      onclick={(e) => open(e, tab)}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
        {#if tab === '/'}
          <rect x="3.2" y="5.2" width="11.5" height="15" rx="2.6" transform="rotate(-9 9 12.7)" />
          <rect class="fill solid" x="9" y="3.6" width="11.5" height="15" rx="2.6" transform="rotate(7 14.7 11.1)" />
        {:else if tab === '/listen'}
          <path d="M4.5 15.5V12a7.5 7.5 0 0 1 15 0v3.5" />
          <rect class="fill" x="3.5" y="14" width="4.5" height="6.5" rx="2" />
          <rect class="fill" x="16" y="14" width="4.5" height="6.5" rx="2" />
        {:else if tab === '/library'}
          <rect class="fill" x="3.5" y="4" width="4.6" height="16" rx="1.3" />
          <rect class="fill" x="9.7" y="4" width="4.6" height="16" rx="1.3" />
          <rect class="fill" x="16.2" y="4.6" width="4.4" height="15.4" rx="1.3" transform="rotate(-14 18.4 12.3)" />
        {:else if tab === '/progress'}
          <path d="M5 20V11M12 20V5M19 20v-7" stroke-width="2.6" />
        {:else}
          <circle cx="12" cy="12" r="3" />
          <path
            class="fill"
            d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"
          />
        {/if}
      </svg>
      <span class="name">{t(LABELS[tab])}</span>
    </a>
  {/each}
</nav>

<style>
  .tabs {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 3;
    height: calc(var(--tabbar) + env(safe-area-inset-bottom));
    padding: 0 6px env(safe-area-inset-bottom);
    display: grid;
    grid-auto-flow: column;
    /* Equal tabs while every name fits its share. A longer name (Biblioteca at 320 pt with larger text) widens its
       own tab and the others give way, and 6 px always part two names (decision 0138); only when all of them together
       are too wide do the names get a little smaller. */
    grid-auto-columns: minmax(max-content, 1fr);
    column-gap: 6px;
    background: var(--page);
  }
  .tab {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 3px;
    min-width: 0;
    /* ink-2, not ink-3: the names are small, and must still read at 4.5:1 */
    color: var(--ink-2);
    font-size: calc(var(--fs-tab) * var(--fit, 1));
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
  }
  .tab.on {
    color: var(--accent-text);
  }
  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  /* The current tab's icon fills in softly; Study's front card covers the one behind it */
  .tab.on .fill {
    fill: currentColor;
    fill-opacity: 0.16;
  }
  .solid {
    fill: var(--page);
  }
  .tab.on .solid {
    fill: var(--accent-soft);
    fill-opacity: 1;
  }
  .tab:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -4px;
    border-radius: var(--radius-control);
  }
  /* The narrowest phones (320 pt): every name stays whole, Bibliothèque included */
  @media (max-width: 359.98px) {
    .tabs {
      padding-inline: 2px;
    }
    .tab {
      font-size: calc((var(--fs-tab) - 1px) * var(--fit, 1));
      letter-spacing: -0.01em;
    }
  }
</style>
