<script lang="ts">
  /**
   * iPhone: Safari has no install prompt (decision 0024), so this sheet names the browser's own buttons in the order
   * they are tapped, each with the symbol the learner will see, and points an arrow at the first one, which sits
   * just below the page (decision 0074). Other iPhone browsers keep Share elsewhere, so they get no arrow. An Android
   * browser without Chrome's prompt gets its menu's steps (decision 0088). A page opened inside an app such as
   * Instagram is sent to a browser first, with Copy link for apps that hide their Open in Safari or browser.
   */
  import Icon, { type IconName } from './Icon.svelte';
  import Sheet from './Sheet.svelte';
  import { toast } from './Toast.svelte';
  import { fluentOrigin } from '../lib/address.ts';
  import { homeScreen } from '../lib/home-screen.svelte.ts';
  import { usage } from '../lib/usage.ts';
  import { t } from '../lib/i18n.svelte.ts';
  import { homeScreenPath, type HomeScreenPath } from '../lib/platform.ts';
  import type { StringKey } from '../lib/strings.ts';

  const ADD: [IconName, StringKey] = ['add-square', 'installTapAdd'];
  const ANDROID_MENU: [IconName, StringKey][] = [
    ['more-vertical', 'installTapBrowserMenu'],
    ['add-square', 'installTapAddOrInstall']
  ];
  const STEPS: Record<HomeScreenPath, [IconName, StringKey][]> = {
    // Safari 26 shows a short list of actions first; Add to Home Screen is under View More
    'more-menu': [
      ['more', 'installTapMore'],
      ['share', 'installTapShare'],
      ['add-square', 'installTapViewMoreAdd']
    ],
    toolbar: [['share', 'installTapShareBelow'], ADD],
    'other-browser': [['share', 'installTapShareInBrowser'], ADD],
    'in-app': [
      ['compass', 'installOpenInSafari'],
      ['share', 'installTapShareAdd']
    ],
    'android-menu': ANDROID_MENU,
    'android-in-app': [['compass', 'installOpenInBrowser'], ...ANDROID_MENU]
  };
  const path = homeScreenPath();
  const pointed = path === 'more-menu' || path === 'toolbar';
  /** Inside an app, which may hide its own Open in Safari or Open in browser */
  const inApp = path === 'in-app' || path === 'android-in-app';

  /** The address goes to the clipboard, for the learner to paste into Safari or the browser (decision 0088) */
  async function copyLink(): Promise<void> {
    const address = `${fluentOrigin()}/`;
    usage.count('install.copyLink');
    try {
      await navigator.clipboard.writeText(address);
      toast(t(path === 'in-app' ? 'linkCopiedSafari' : 'linkCopiedBrowser'));
    } catch {
      toast(t('copyLinkFailed', { address: new URL(address).host }));
    }
  }
</script>

<Sheet open={homeScreen.guideOpen} onclose={() => homeScreen.closeGuide()} label={t('installStepsTitle')}>
  <h2 class="sheet-title">{t('installStepsTitle')}</h2>
  <ol class="steps">
    {#each STEPS[path] as [icon, text], i (text)}
      <!-- The step the arrow points at is filled, like the arrow, so the two read as one -->
      <li><span class="mark" class:target={i === 0 && pointed}><Icon name={icon} size={24} /></span>{t(text)}</li>
    {/each}
  </ol>
  <p class="then">{t('installThenOpen')}</p>
  {#if inApp}
    <button class="btn-secondary copy" onclick={copyLink}><Icon name="link" size={22} />{t('copyLink')}</button>
  {/if}
  <button class="btn-primary sheet-cta" onclick={() => homeScreen.closeGuide()}>{t('gotIt')}</button>
  {#if pointed}
    <!-- Points at Safari's own button, which sits right under the page: ⋯ at the bottom right, or Share in the middle -->
    <span class="pointer" data-at={path} aria-hidden="true"><Icon name="arrow-down" size={36} stroke={2.6} /></span>
  {/if}
</Sheet>

<style>
  .steps {
    list-style: none;
    margin: 0 0 16px;
    padding: 0;
    display: grid;
    gap: 14px;
  }
  .steps li {
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: var(--fs-row);
    line-height: 1.3;
  }
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    border-radius: 12px;
    background: var(--chip);
    color: var(--accent-text);
  }
  .mark.target {
    background: var(--accent);
    color: var(--accent-ink);
  }
  .copy {
    margin-top: 16px;
  }
  .then {
    margin: 0;
    font-size: var(--fs-footnote);
    line-height: 1.4;
    color: var(--ink-2);
  }
  /* The panel's bottom padding holds the arrow, so the sheet grows by only a few points */
  .pointer {
    display: flex;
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
