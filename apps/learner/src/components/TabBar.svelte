<script lang="ts">
  /**
   * The tabs at the bottom (decision 0084): Study, Listen, Library, Progress and Settings, each with its name, always
   * in sight. The current tab is in the accent colour and its icon fills in. A tap on the current tab goes back to
   * its first screen, and on that screen scrolls it to the top.
   */
  import { prefersReducedMotion } from '../lib/platform/platform.ts';
  import { fitText } from '@fluent/shared/fit-text';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { listenPublished, tabTapped } from '../lib/listen/listen-entry.ts';
  import { router, type Tab } from '../lib/router.svelte.ts';
  import type { StringKey } from '../lib/i18n/strings.ts';
  import { openTab, sectionOf } from '../screens/section-code.ts';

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

  /** The tab tapped last, so a tab whose code is still coming never takes over from a later tap */
  let asked = 0;

  function open(event: MouseEvent, tab: Tab) {
    event.preventDefault();
    const ask = ++asked;
    // Sound can only be asked for inside the tap (decision 0533)
    tabTapped(tab === '/listen', router.route.path === tab);
    if (router.route.path === tab) {
      document
        .querySelector('.stack > .layer:not(.under):not([inert]) :is(.scroll,[data-tab-scroll])')
        ?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      return;
    }
    // The section's first screen is drawn whole: its code starts coming as the finger lands (R483)
    void openTab(tab, () => ask === asked);
  }
</script>

<nav
  class="tabs"
  aria-label={t('sections')}
  use:fitText={{ min: 0.26, parts: '.name', text: tabs.map((tab) => t(LABELS[tab])).join(' ') }}
>
  {#each tabs as tab (tab)}
    <a
      class="tab"
      class:on={tab === current}
      href={tab}
      data-usage="tab-{tab === '/' ? 'study' : tab.slice(1)}"
      aria-current={tab !== current ? undefined : router.route.path === tab ? 'page' : 'true'}
      onpointerdown={() => void sectionOf(tab)?.catch(() => undefined)}
      onclick={(e) => open(e, tab)}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
        {#if tab === '/'}
          <rect x="3.2" y="5.2" width="11.5" height="15" rx="2.6" transform="rotate(-9 9 12.7)" />
          <rect class="fill solid" x="9" y="3.6" width="11.5" height="15" rx="2.6" transform="rotate(7 14.7 11.1)" />
        {:else if tab === '/listen'}
          <path d="M4 16v-4.5a8 8 0 0 1 16 0V16" />
          <rect class="fill" x="3.5" y="13" width="5" height="7.5" rx="2.2" />
          <rect class="fill" x="15.5" y="13" width="5" height="7.5" rx="2.2" />
        {:else if tab === '/library'}
          <rect class="fill" x="2.4" y="4" width="3.5" height="16" rx="1.2" />
          <rect class="fill" x="8.8" y="4" width="3.5" height="16" rx="1.2" />
          <rect class="fill" x="16.8" y="4.5" width="3.5" height="15.5" rx="1.2" transform="rotate(-13 18.5 12.25)" />
        {:else if tab === '/progress'}
          <rect class="fill" x="3.5" y="10" width="3.5" height="10" rx="1.3" />
          <rect class="fill" x="10.25" y="4" width="3.5" height="16" rx="1.3" />
          <rect class="fill" x="17" y="12" width="3.5" height="8" rx="1.3" />
        {:else}
          <path
            class="fill"
            d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"
          />
          <circle class="solid" cx="12" cy="12" r="3.8" />
        {/if}
      </svg>
      <span class="name">{t(LABELS[tab])}</span>
    </a>
  {/each}
</nav>

<style>
  /* A pill as wide as the screens' surfaces, floating above the home indicator (0544). It stays inside the band
     the screens leave for it (--below), so nothing ever scrolls under it. */
  .tabs {
    position: absolute;
    left: var(--inset);
    right: var(--inset);
    bottom: var(--tabbar-lift);
    z-index: 3;
    height: var(--tabbar);
    padding: 0 4px;
    display: grid;
    grid-auto-flow: column;
    /* Let a long name borrow room from shorter neighbours. Each icon keeps its tap area (0330). */
    grid-auto-columns: minmax(max(var(--tap), 18%), auto);
    border-radius: var(--radius-pill);
    background: var(--surface);
    box-shadow: var(--surface-shadow);
  }
  .tab {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    align-content: center;
    gap: 4px;
    padding-inline: 4px;
    line-height: 1.1;
    min-width: 0;
    isolation: isolate;
    position: relative;
    --under: var(--surface);
    /* ink-2, not ink-3: the names are small, and must still read at 4.5:1 */
    color: var(--ink-2);
    font-size: var(--fs-tab);
    letter-spacing: var(--track-small);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
  }
  .name {
    min-width: 0;
    max-width: 100%;
    font-size: calc(1em * var(--fit, 1));
  }
  /* The current tab sits in a soft pill, as well as in the accent colour. The pill keeps 4 pt from the bar's edge and
     only as little as 1 pt when larger text fills the bar. */
  .tab.on {
    color: var(--accent-text);
    --under: var(--accent-soft);
  }
  .tab.on::before {
    content: '';
    position: absolute;
    inset: clamp(1px, calc((var(--tabbar) - 30px - 1.1 * var(--fs-tab)) / 2 - 2px), 4px) 0;
    z-index: -1;
    border-radius: var(--radius-pill);
    background: var(--accent-soft);
  }
  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  /* The silhouette, as well as the colour, marks the active tab. Preserve the hole in the gear. */
  .solid {
    fill: var(--under);
  }
  .tab.on .fill {
    fill: currentColor;
  }
  .tab:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -4px;
  }
</style>
