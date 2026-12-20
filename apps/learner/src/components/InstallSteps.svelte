<script lang="ts">
  /**
   * iPhone: Safari has no install prompt (decision 0024), so this sheet names the browser's own buttons in the order
   * they are tapped, each with the symbol the learner will see, and points an arrow at the first one, which sits
   * just below the page (decisions 0074, 0119). Other iPhone browsers keep Share elsewhere, so they get no arrow, and
   * neither does a wide screen, where Safari's bar is laid out another way. An Android browser without Chrome's
   * prompt gets its menu's steps, saying where the menu is (decisions 0088, 0360). A page opened inside an app such as Instagram is sent to a browser
   * first, with Copy link for apps that hide their Open in Safari or browser. An app that shows the page in a view of
   * Safari or Chrome inside itself can't be told apart from the browser, so a last line says what to do there.
   */
  import { copyText } from '@fluent/shared/clipboard';
  import Icon, { type IconName } from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import { toast } from './Toast.svelte';
  import { fluentOrigin } from '../lib/address.ts';
  import { homeScreen } from '../lib/platform/home-screen.svelte.ts';
  import { usage } from '../lib/usage/usage.ts';
  import { t } from '../lib/i18n/i18n.svelte.ts';
  import { androidMenuBrowser, homeScreenPath, safariTab, type HomeScreenPath } from '../lib/platform/platform.ts';
  import type { StringKey } from '../lib/i18n/strings.ts';

  const ADD: [IconName, StringKey] = ['add-square', 'installTapAdd'];
  const SHARE: [IconName, StringKey][] = [['share', 'installTapShare'], ['chevron', 'installViewMore'], ADD];
  const path = homeScreenPath();
  const browser = path === 'android-menu' ? androidMenuBrowser() : 'other';
  /** Where the menu is and what its item is called in each Android browser (decisions 0088, 0296, 0360) */
  const MENU_STEPS: Record<ReturnType<typeof androidMenuBrowser>, [IconName, StringKey][]> = {
    chrome: [
      ['more-vertical', 'installTapMenuByAddress'],
      ['download', 'installChromeItem']
    ],
    'older-chrome': [
      ['more-vertical', 'installTapMenuByAddress'],
      ['add-square', 'installChromeOlderItem']
    ],
    samsung: [
      ['page-menu', 'installTapSamsungMenu'],
      ['add-square', 'installSamsungHome']
    ],
    firefox: [
      ['more-vertical', 'installTapMenuByAddress'],
      ['add-square', 'installFirefox']
    ],
    other: [
      ['more-vertical', 'installTapBrowserMenu'],
      ['add-square', 'installTapAddOrInstall']
    ]
  };
  const ANDROID_MENU = MENU_STEPS[browser];
  const STEPS: Record<HomeScreenPath, [IconName, StringKey][]> = {
    // Safari 27 moved Share into the Page Menu, at the left end of the address bar
    'page-menu': [['page-menu', 'installTapPageMenu'], ...SHARE],
    'more-menu': [['more', 'installTapMore'], ...SHARE],
    toolbar: [['share', 'installTapShare'], ADD],
    'other-browser': SHARE,
    'in-app': [['compass', 'installOpenInSafari'], ...SHARE],
    'android-menu': ANDROID_MENU,
    'android-in-app': [['compass', 'installOpenInBrowser'], ...ANDROID_MENU]
  };
  const pointed = safariTab(path);
  const native = $derived(homeScreen.way === 'prompt');
  /** Inside an app, which may hide its own Open in Safari or Open in browser */
  const inApp = path === 'in-app' || path === 'android-in-app';
  const android = path === 'android-menu' || path === 'android-in-app';
  /** For a page that an app shows in a view of Safari or Chrome inside itself, which has no Add to Home Screen */
  const fromApp: StringKey | null = pointed
    ? 'installFromAppSafari'
    : path === 'android-menu'
      ? 'installFromAppBrowser'
      : null;

  /** The address goes to the clipboard, for the learner to paste into Safari or the browser (decision 0088) */
  async function copyLink(): Promise<void> {
    const address = `${fluentOrigin()}/`;
    usage.count('install.copyLink');
    if (await copyText(address)) toast(t(path === 'in-app' ? 'linkCopiedSafari' : 'linkCopiedBrowser'));
    else toast(t('copyLinkFailed', { address: new URL(address).host }));
  }
</script>

<Sheet open={homeScreen.guideOpen} onclose={() => homeScreen.closeGuide()} label={t('installStepsTitle')}>
  <h2 class="sheet-title">{t('installStepsTitle')}</h2>
  <ol class="steps">
    {#each STEPS[path] as [icon, text], i (text)}
      <!-- The step the arrow points at is filled, like the arrow, so the two read as one -->
      <li>
        <span class="mark" class:expand={icon === 'chevron'} class:target={i === 0 && pointed}>
          <Icon name={icon} size={24} />
        </span>
        <span class="whole-words">{t(text)}</span>
      </li>
    {/each}
  </ol>
  <!-- An Android app shares the browser's storage, so it opens signed in; an iPhone's Home Screen app does not -->
  <p class="then">{t(android ? 'installThenOpenAndroid' : 'installThenOpen')}</p>
  {#if fromApp}<p class="then hint">{t(fromApp)}</p>{/if}
  {#if pointed}
    <details class="then"><summary>{t('installHelp')}</summary>{t('installAlternatives')}</details>
  {/if}
  {#if native || inApp}
    <button class="btn-secondary copy" onclick={native ? () => homeScreen.add() : copyLink}>
      {t(native ? 'install' : 'copyLink')}
    </button>
  {/if}
  <button class="btn-primary sheet-cta" onclick={() => homeScreen.closeGuide()}>{t('gotIt')}</button>
  {#if pointed}
    <!-- Points at Safari's own button, which sits right under the page: the Page Menu at the left of the address bar,
         ⋯ at the bottom right, or Share in the middle -->
    <span class="pointer" data-at={path} aria-hidden="true"><Icon name="arrow-down" size={36} stroke={2.6} /></span>
  {/if}
</Sheet>

<style>
  /* Put the next action high on iPhone before Share covers the lower part of the page (0296).
     Leave the arrow at Safari's bar. Longer text still scrolls inside the shared sheet. */
  :global(.content):has(> .pointer) {
    height: 88vh;
    display: flex;
    flex-direction: column;
  }
  :global(.content):has(> .pointer) > :global(*) {
    flex-shrink: 0;
  }
  details {
    flex-grow: 1;
  }
  .steps {
    list-style: none;
    margin: 0 0 16px;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .expand :global(svg) {
    transform: rotate(90deg);
  }
  .steps li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 12px;
    font-size: var(--fs-callout);
    letter-spacing: var(--track-small);
    line-height: 1.35;
  }
  /* Give long instructions the whole line below the icon. */
  :global([data-large-text]) .steps li {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }
  .mark {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 50%;
    background: var(--chip);
    color: var(--accent-text);
  }
  .steps li:last-child {
    font-weight: 600;
  }
  .then + .then {
    margin-top: 8px;
  }
  /* A short screen keeps the steps and the button in reach; the hint about other apps can wait */
  @media (max-height: 640px) {
    .hint {
      display: none;
    }
  }
  summary {
    min-height: var(--tap);
    align-content: center;
    color: var(--accent-text);
    cursor: pointer;
  }
  /* The help row already leaves space below its label. Keep the arrow above Safari’s toolbar (0196). */
  details:not([open]) + .sheet-cta {
    margin-top: 8px;
  }
  .copy {
    margin-top: 16px;
  }
  .then {
    margin: 0;
    font-size: var(--fs-footnote);
    letter-spacing: var(--track-small);
    line-height: 1.45;
    color: var(--ink-2);
  }
  /* The panel's bottom padding holds the arrow, so the sheet grows by only a few points */
  .pointer {
    display: none;
    justify-content: center;
    height: 36px;
    margin: 4px 0 -16px;
    color: var(--accent);
    animation: nudge var(--dur-nudge) var(--ease-out) infinite alternate;
  }
  /* Safari 26's ⋯ sits about 40 pt from the right edge of the screen; the panel's own margin is --pad */
  .pointer[data-at='more-menu'] {
    justify-content: flex-end;
    margin-right: calc(40px - var(--pad) - 18px);
  }
  /* Safari 27's Page Menu sits about 116 pt from the left edge, at the start of its address bar */
  .pointer[data-at='page-menu'] {
    justify-content: flex-start;
    margin-left: calc(116px - var(--pad) - 18px);
  }
  /* Only on a phone held upright: the iPhone Duo and a phone on its side lay out Safari's bar another way (R128).
     The step the arrow points at is filled, like the arrow, so the two read as one. */
  @media (max-width: 449.98px) {
    .pointer {
      display: flex;
    }
    .mark.target {
      background: var(--accent);
      color: var(--accent-ink);
    }
  }
  @keyframes nudge {
    to {
      transform: translate3d(0, 6px, 0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pointer {
      animation: none;
    }
  }
</style>
