/** Which phone and browser the learner app runs in, read once per call and never sent with any card or text. */
import type { Platform } from '@fluent/shared/usage';
import { IN_APP } from '@fluent/shared/user-agent';

export function platform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

/**
 * How a phone's browser adds a page to the Home Screen when it offers no one-step prompt (decisions 0074, 0088,
 * 0119):
 * - `page-menu`: Safari 27 or later, Share in the Page Menu at the left end of the address bar, in the default Compact
 *   tabs layout;
 * - `more-menu`: Safari 26, Share under ⋯ at the bottom right in the default Compact tabs layout;
 * - `toolbar`: earlier Safari, Share in the middle of the toolbar at the bottom;
 * - `other-browser`: Chrome, Firefox, Edge and others on an iPhone, or an iPad, where Share sits elsewhere and no
 *   arrow is drawn;
 * - `in-app`: a page opened inside Instagram, Facebook and the like on an iPhone, which cannot add it; Safari must
 *   open it first;
 * - `android-menu`: an Android browser without Chrome's prompt (Firefox, Samsung Internet, or Chrome once it holds
 *   the prompt back): its own menu, ⋮ or ☰, then Add to Home screen or Install;
 * - `android-in-app`: a page opened inside an app on Android, which must open it in a browser first.
 */
export type HomeScreenPath =
  'page-menu' | 'more-menu' | 'toolbar' | 'other-browser' | 'in-app' | 'android-menu' | 'android-in-app';

/**
 * Safari 26 and later report iOS 18 whatever the system is, so Safari's own `Version/` is what tells the layouts
 * apart. Other browsers name themselves (`CriOS`, `FxiOS`, `EdgiOS`); apps that open links inside themselves leave
 * out `Safari/` or name the app. On Android, a page inside an app runs in a WebView, which says `wv`.
 */
export function homeScreenPath(ua: string = navigator.userAgent): HomeScreenPath {
  if (/Android/.test(ua)) return IN_APP.test(ua) || /; wv\)/.test(ua) ? 'android-in-app' : 'android-menu';
  if (!/iPhone|iPod/.test(ua)) return 'other-browser';
  if (!/ Safari\//.test(ua) || IN_APP.test(ua)) return 'in-app';
  if (/(CriOS|FxiOS|EdgiOS|OPiOS|OPT|GSA|DuckDuckGo)\//.test(ua)) return 'other-browser';
  const version = /Version\/(\d+)/.exec(ua);
  if (!version) return 'other-browser';
  const major = Number(version[1]);
  return major >= 27 ? 'page-menu' : major === 26 ? 'more-menu' : 'toolbar';
}

/** Safari itself on an iPhone, whose own buttons sit right under the page (decision 0074) */
export function safariTab(path: HomeScreenPath = homeScreenPath()): boolean {
  return path === 'page-menu' || path === 'more-menu' || path === 'toolbar';
}

/** Opened from the home screen rather than in a browser tab */
export function standalone(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** The learner asked the system for less motion (Reduce Motion on iPhone, Remove animations on Android) */
export function prefersReducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The phone is in dark mode */
export function prefersDark(): boolean {
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

/** A finger is the main pointer: a phone or tablet, not a computer with a mouse */
export function touchFirst(): boolean {
  return matchMedia('(pointer: coarse)').matches;
}

/** PWA-01 (0423). Keep pointer tracking unless the browser can pan the card and report the lift. */
export function canPanCard(): boolean {
  return (
    touchFirst() &&
    'ontouchstart' in window &&
    CSS.supports('touch-action', 'pan-x pinch-zoom') &&
    CSS.supports('scroll-snap-align', 'center')
  );
}

/**
 * Which Android browser shows its own menu for Add to Home screen, since each puts the menu and names the step
 * differently (decisions 0088, 0296, 0360). Chrome 150 renamed its menu item to Install and create shortcut, so
 * `chrome` is 150 or later and `older-chrome` anything before. Other browsers built on Chrome name themselves.
 */
export function androidMenuBrowser(
  ua: string = navigator.userAgent
): 'samsung' | 'firefox' | 'chrome' | 'older-chrome' | 'other' {
  if (/SamsungBrowser\//.test(ua)) return 'samsung';
  if (/Firefox\//.test(ua)) return 'firefox';
  const chrome = /Chrome\/(\d+)/.exec(ua);
  if (!chrome || /(EdgA|OPR|YaBrowser|Vivaldi|DuckDuckGo|Brave|UCBrowser|MiuiBrowser|HuaweiBrowser)\//.test(ua))
    return 'other';
  return Number(chrome[1]) >= 150 ? 'chrome' : 'older-chrome';
}

/**
 * Asks Chrome on Android to wake the service worker about every `minIntervalMs` (Periodic Background Sync). Only an
 * installed app with the permission granted gets it; elsewhere nothing happens.
 */
export async function registerPeriodicSync(tag: string, minIntervalMs: number): Promise<void> {
  try {
    const reg = (await navigator.serviceWorker?.ready) as ServiceWorkerRegistration & {
      periodicSync?: { register(tag: string, options: { minInterval: number }): Promise<void> };
    };
    if (!reg?.periodicSync) return;
    const status = await navigator.permissions
      ?.query({ name: 'periodic-background-sync' as PermissionName })
      .catch(() => null);
    if (status && status.state !== 'granted') return;
    await reg.periodicSync.register(tag, { minInterval: minIntervalMs });
  } catch {
    /* not supported or not allowed */
  }
}

/** Outside a portrait phone window, regardless of the input device (0164) */
export const DESKTOP_QUERY = '(min-width: 461px), (min-aspect-ratio: 7/10), (max-aspect-ratio: 1/3)';

/** Only read the browser’s current protection. Asking for it remains a separate step (0341). */
export async function storageProtected() {
  return navigator.storage?.persisted?.();
}
