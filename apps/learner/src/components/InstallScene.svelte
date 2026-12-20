<script lang="ts" module>
  /** The browsers whose own buttons are drawn: Safari on an iPhone and the Android browsers with known menus (0361) */
  export type GuidePath = 'page-menu' | 'more-menu' | 'toolbar' | 'chrome' | 'older-chrome' | 'samsung' | 'firefox';
</script>

<script lang="ts">
  /**
   * A drawing of the browser's own buttons that plays the install steps, one tap at a time (decision 0361). It is
   * drawn, not filmed: the page's own colours make it Day or Night, the step texts name its buttons in the learner's
   * language, and it costs a few kilobytes that load with the sheet and stay offline. Each frame names the step it
   * shows, so the sheet lights that step. A tap moves on at once. Only opacity and transforms change while it plays.
   */
  import appIcon from '../assets/icons/icon.svg';
  import { fluentOrigin } from '../lib/address.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import type { StringKey } from '../lib/i18n/strings.ts';

  let { path, onstep }: { path: GuidePath; onstep: (step: number) => void } = $props();

  type Scene =
    | 'bar-left'
    | 'bar-right'
    | 'toolbar'
    | 'safari-menu'
    | 'share-sheet'
    | 'share-list'
    | 'add'
    | 'top-dots'
    | 'top-menu'
    | 'dialog'
    | 'bottom-lines'
    | 'samsung-menu'
    | 'samsung-list'
    | 'home';
  /** A scene and the step it shows; -1 is the Home Screen, after the last step */
  type Frame = [Scene, number];

  /** How long each frame stays before the next one */
  const FRAME_MS = 2400;
  const SAFARI_SHARE: Frame[] = [
    ['share-sheet', 2],
    ['share-list', 3],
    ['add', 3],
    ['home', -1]
  ];
  const MENU_TOP: Frame[] = [
    ['top-dots', 0],
    ['top-menu', 1],
    ['dialog', 1],
    ['home', -1]
  ];
  const FRAMES: Record<GuidePath, Frame[]> = {
    'page-menu': [['bar-left', 0], ['safari-menu', 1], ...SAFARI_SHARE],
    'more-menu': [['bar-right', 0], ['safari-menu', 1], ...SAFARI_SHARE],
    toolbar: [
      ['toolbar', 0],
      ['share-list', 1],
      ['add', 1],
      ['home', -1]
    ],
    chrome: MENU_TOP,
    'older-chrome': MENU_TOP,
    firefox: MENU_TOP,
    samsung: [
      ['bottom-lines', 0],
      ['samsung-menu', 1],
      ['samsung-list', 1],
      ['home', -1]
    ]
  };
  /** The step whose two names, item → confirmation, the menu and its last screen show */
  const PAIR: Record<GuidePath, StringKey> = {
    'page-menu': 'installTapAdd',
    'more-menu': 'installTapAdd',
    toolbar: 'installTapAdd',
    chrome: 'installChromeItem',
    'older-chrome': 'installChromeOlderItem',
    firefox: 'installFirefox',
    samsung: 'installSamsungHome'
  };

  const frames = $derived(FRAMES[path]);
  /** The menu's item and the confirmation after it, as the step names them: Install and create shortcut → Install */
  const names = $derived(t(PAIR[path]).split('→'));
  const item = $derived((names[0] ?? '').trim());
  const confirm = $derived((names[1] ?? '').trim());
  /** The dialog's confirm button grows with its label (Firefox's "Adicionar automaticamente"); Cancel gives way */
  const confirmWidth = $derived(Math.min(232, Math.max(88, Math.ceil(confirm.length * 7.2) + 24)));
  const host = new URL(fluentOrigin()).host;
  let at = $state(0);
  let timer: ReturnType<typeof setTimeout> | undefined;

  function next(): void {
    at = (at + 1) % frames.length;
  }

  $effect(() => {
    onstep(frames[at]?.[1] ?? 0);
    timer = setTimeout(next, FRAME_MS);
    return () => clearTimeout(timer);
  });

  /** Grey rows standing for the page or a menu's other entries, which change from one version to the next */
  const rows = (x: number, y: number, width: number, count: number, gap = 22) =>
    Array.from({ length: count }, (_, i) => ({ x, y: y + i * gap, width: width - (i % 2) * 24 }));
</script>

{#snippet ghost(x: number, y: number, width: number, count: number, gap?: number)}
  {#each rows(x, y, width, count, gap) as r, i (i)}<rect
      class="ghost"
      x={r.x}
      y={r.y}
      width={r.width}
      height="10"
      rx="5"
    />{/each}
{/snippet}

{#snippet target(x: number, y: number, width: number, label: string, anchor: 'start' | 'middle' = 'start')}
  <rect class="hit" {x} {y} {width} height="26" rx="8" />
  <text class="name" x={anchor === 'start' ? x + 10 : x + width / 2} y={y + 17.5} text-anchor={anchor}>{label}</text>
  <rect class="ring" {x} {y} {width} height="26" rx="8" />
{/snippet}

{#snippet button(cx: number, cy: number)}
  <circle class="hit" {cx} {cy} r="15" />
  <circle class="ring" {cx} {cy} r="15" />
{/snippet}

{#snippet bar(y: number)}
  <rect class="surface" x="12" {y} width="296" height="34" rx="17" />
{/snippet}

{#snippet page()}
  {@render ghost(28, 22, 264, 4, 24)}
{/snippet}

{#snippet icon(x: number, y: number, size: number)}
  <image href={appIcon} {x} {y} width={size} height={size} />
{/snippet}

<!-- Decorative: the steps beside it say the same in words -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="scene" aria-hidden="true" onclick={() => (clearTimeout(timer), next())}>
  <svg viewBox="0 0 320 170" preserveAspectRatio="xMidYMid meet">
    {#each frames as [scene], i (i)}
      <g class="frame" class:now={i === at}>
        {#if scene === 'bar-left' || scene === 'bar-right' || scene === 'toolbar' || scene === 'bottom-lines'}
          {@render page()}
          {@render bar(124)}
          <text class="host" x="160" y="145" text-anchor="middle">{host}</text>
          <!-- The button's tap comes first, so its symbol stays on top -->
          {#if scene === 'bar-left'}
            {@render button(32, 141)}
            <path class="glyph" d="M25 135h14M25 141h14M25 147h9" />
          {:else if scene === 'bar-right'}
            {@render button(288, 141)}
            <path class="glyph dots" d="M281 141h.01M288 141h.01M295 141h.01" />
          {:else if scene === 'bottom-lines'}
            {@render button(289, 141)}
            <path class="glyph" d="M282 135h14M282 141h14M282 147h14" />
          {:else}
            {@render button(160, 141)}
            <path class="glyph" d="M160 126v12M154 131l6-6 6 6M152 135h-3v12h22v-12h-3" />
          {/if}
        {:else if scene === 'safari-menu'}
          {@render page()}
          <rect class="surface lift" x={path === 'page-menu' ? 12 : 108} y="34" width="200" height="84" rx="12" />
          {@render ghost(path === 'page-menu' ? 24 : 120, 44, 140, 1)}
          {@render target(path === 'page-menu' ? 18 : 114, 60, 188, t('installShareName'))}
          {@render ghost(path === 'page-menu' ? 24 : 120, 96, 140, 1)}
          {@render bar(124)}
          <text class="host" x="160" y="145" text-anchor="middle">{host}</text>
        {:else if scene === 'share-sheet' || scene === 'share-list'}
          <rect class="surface" x="0" y="18" width="320" height="160" rx="18" />
          {@render icon(16, 30, 26)}
          <text class="label" x="50" y="47">Fluent</text>
          {#if scene === 'share-sheet'}
            {#each [0, 1, 2, 3, 4] as n (n)}<circle class="ghost" cx={36 + n * 52} cy="88" r="18" />{/each}
            <rect class="ghost" x="16" y="120" width="70" height="26" rx="8" />
            {@render target(96, 120, 116, t('installViewMoreName'))}
          {:else}
            {@render ghost(16, 70, 200, 1)}
            {@render target(10, 88, 300, item)}
            {@render ghost(16, 126, 180, 2, 18)}
          {/if}
        {:else if scene === 'add'}
          <rect class="surface" x="0" y="0" width="320" height="170" />
          <rect class="ghost" x="14" y="16" width="54" height="10" rx="5" />
          {@render target(214, 8, 96, confirm, 'middle')}
          {@render icon(16, 52, 46)}
          <text class="label" x="74" y="72">Fluent</text>
          <text class="host" x="74" y="90">{host}</text>
        {:else if scene === 'top-dots' || scene === 'top-menu'}
          {@render bar(10)}
          <text class="host" x="30" y="31">{host}</text>
          {#if scene === 'top-dots'}{@render button(292, 27)}{/if}
          <path class="glyph dots" d="M292 20v.01M292 27v.01M292 34v.01" />
          {@render ghost(28, 60, 264, 4, 24)}
          {#if scene === 'top-menu'}
            <rect class="surface lift" x="82" y="8" width="232" height="132" rx="12" />
            {@render ghost(96, 22, 150, 3, 22)}
            {@render target(88, 86, 220, item)}
            {@render ghost(96, 122, 120, 1)}
          {/if}
        {:else if scene === 'dialog'}
          {@render page()}
          <rect class="scrim" x="0" y="0" width="320" height="170" />
          <rect class="surface" x="36" y="22" width="248" height="126" rx="20" />
          {@render icon(54, 40, 36)}
          <text class="label" x="100" y="56">Fluent</text>
          <text class="host" x="100" y="72">{host}</text>
          {#if confirmWidth <= 152}<rect
              class="ghost"
              x={264 - confirmWidth - 64}
              y="106"
              width="64"
              height="26"
              rx="13"
            />{/if}
          <rect class="fill" x={272 - confirmWidth} y="106" width={confirmWidth} height="26" rx="13" />
          <text class="on-fill" x={272 - confirmWidth / 2} y="123.5" text-anchor="middle">{confirm}</text>
          <rect class="ring" x={272 - confirmWidth} y="106" width={confirmWidth} height="26" rx="13" />
        {:else if scene === 'samsung-menu' || scene === 'samsung-list'}
          {@render page()}
          <rect class="surface lift" x="0" y="58" width="320" height="112" rx="18" />
          {#if scene === 'samsung-menu'}
            {#each [0, 1, 2, 3] as n (n)}<rect
                class="ghost"
                x={22 + n * 74}
                y="72"
                width="56"
                height="22"
                rx="8"
              />{/each}
            {@render target(14, 106, 150, item)}
          {:else}
            {@render ghost(24, 72, 160, 1)}
            {@render target(14, 90, 292, confirm)}
            {@render ghost(24, 130, 120, 1)}
          {/if}
        {:else}
          <rect class="home" x="0" y="0" width="320" height="170" />
          {#each [0, 1, 2, 3, 4, 5] as n (n)}
            <rect class="app" x={40 + (n % 4) * 66} y={20 + Math.floor(n / 4) * 74} width="42" height="42" rx="11" />
          {/each}
          <g class="arrive">{@render icon(172, 94, 42)}</g>
          <text class="app-name" x="193" y="150" text-anchor="middle">Fluent</text>
        {/if}
      </g>
    {/each}
  </svg>
</div>

<style>
  .scene {
    height: 100%;
    border-radius: 18px;
    background: var(--page);
    overflow: hidden;
    cursor: pointer;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
    font-family: inherit;
  }
  .frame {
    opacity: 0;
    transition: opacity var(--dur-slow) var(--ease-out);
  }
  .frame.now {
    opacity: 1;
  }
  .surface {
    fill: var(--surface);
  }
  .lift {
    stroke: var(--line);
  }
  .ghost {
    fill: var(--chip);
  }
  .scrim {
    fill: var(--scrim);
  }
  .hit {
    fill: var(--accent-soft);
  }
  .fill {
    fill: var(--accent);
  }
  .ring {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.5;
    opacity: 0;
  }
  /* Only the frame on screen taps, so the hidden ones cost nothing */
  .now .ring {
    transform-box: fill-box;
    transform-origin: center;
    animation: tap var(--dur-guide-tap) var(--ease-out) infinite;
  }
  .name {
    fill: var(--accent-text);
    font-size: 12.5px;
    font-weight: 600;
  }
  .on-fill {
    fill: var(--accent-ink);
    font-size: 12.5px;
    font-weight: 600;
  }
  .label {
    fill: var(--ink);
    font-size: 13px;
    font-weight: 600;
  }
  .host {
    fill: var(--ink-2);
    font-size: 11.5px;
  }
  .glyph {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linecap: round;
  }
  .dots {
    stroke-width: 4;
  }
  /* A plain Home Screen, so Fluent's own icon is what stands out */
  .home {
    fill: var(--track);
  }
  .app {
    fill: var(--surface);
  }
  .app-name {
    fill: var(--ink);
    font-size: 11px;
  }
  .now .arrive {
    transform-box: fill-box;
    transform-origin: center;
    animation: arrive var(--dur-slow) var(--ease-spring);
  }
  @keyframes tap {
    from {
      transform: scale(0.92);
      opacity: 1;
    }
    to {
      transform: scale(1.12);
      opacity: 0;
    }
  }
  @keyframes arrive {
    from {
      transform: scale(0.4);
    }
  }
</style>
