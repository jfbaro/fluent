/**
 * Add to Home Screen (decisions 0024, 0074, 0088, 0119). Chrome on Android installs in one step through its own
 * prompt, which fires `beforeinstallprompt` early, so main.ts calls listen() before anything renders. iPhone has no
 * such prompt: the learner is shown the browser's own buttons, Share, then Add to Home Screen, with an arrow at the
 * first one. An Android browser without the prompt (Firefox, Samsung Internet), or Chrome when its prompt fails, gets
 * its menu's steps. Nothing shows once Fluent is installed, nor on a computer, where the browser keeps its own
 * install button.
 */
import { platform, standalone } from './platform.ts';
import { readPrompts, writePrompts } from '../storage/device-prompts.ts';
import { usage } from '../usage/usage.ts';
import { DAY_MS } from '@fluent/shared/time';
import type { StringKey } from '../i18n/strings.ts';

type InstallChoice = { outcome: 'accepted' | 'dismissed' };

interface InstallPromptEvent extends Event {
  prompt(): Promise<InstallChoice | void>;
  userChoice: Promise<InstallChoice>;
}

/** Not now, or closing the browser's own prompt, hides the offer for two weeks, at most three times */
const SNOOZE_MS = 14 * DAY_MS;
const MAX_SNOOZES = 3;

/** `menu`: an Android browser that has not offered its prompt, where the browser's menu adds Fluent */
export type InstallWay = 'installed' | 'prompt' | 'ios' | 'menu' | 'none';

class HomeScreen {
  /** How this phone can add Fluent to its home screen */
  way = $state<InstallWay>('none');
  /** The steps are open. One sheet serves the welcome, All done, Settings and Reminders. */
  guideOpen = $state(false);
  private snoozed = $state(false);
  private pending = false;
  private deferred: InstallPromptEvent | null = null;

  listen(): void {
    const phone = platform();
    const p = readPrompts();
    if (standalone() && !p.installed) writePrompts({ installed: true });
    // A browser tab on Android shares its storage with the app it installed, so it knows Fluent is there (R130)
    if (standalone() || (phone === 'android' && p.installed)) this.way = 'installed';
    else this.way = phone === 'ios' ? 'ios' : phone === 'android' ? 'menu' : 'none';
    this.snoozed = p.installSnoozes >= MAX_SNOOZES || Date.now() < p.installSnoozedUntil;
    // Fluent is made for phones: a computer keeps its browser's own install button, and Fluent offers nothing (R129)
    if (phone === 'other') return;
    addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      if (standalone()) return;
      this.deferred = e as InstallPromptEvent;
      // Chrome offers its prompt only while Fluent is not installed: an app removed since is offered again
      if (readPrompts().installed) writePrompts({ installed: false });
      this.way = 'prompt';
    });
    addEventListener('appinstalled', () => this.markInstalled());
  }

  /** Android can always show the browser's steps before sign-in, even while waiting for its prompt (0292). */
  get androidWelcome(): boolean {
    return !this.snoozed && (this.way === 'menu' || this.way === 'prompt');
  }

  /** The action's name in the phone's own words: Android says Home screen, tela inicial (decision 0360) */
  get label(): StringKey {
    return platform() === 'android' ? 'addToHomeScreenAndroid' : 'addToHomeScreen';
  }

  /** The offer on All done after a finished session (decision 0075): never beside the card, which keeps the screen */
  get offerDue(): boolean {
    return (this.way === 'prompt' || this.way === 'ios') && !this.snoozed;
  }

  /** The row in Settings, which stays after Not now; also in browsers that use their menu */
  get offered(): boolean {
    return this.way !== 'installed' && this.way !== 'none';
  }

  /** One tap: the browser's own install prompt where there is one (Android), the steps elsewhere */
  async add(): Promise<void> {
    if (this.pending) return;
    const event = this.deferred;
    if (!event) {
      if (this.offered) this.showGuide();
      return;
    }
    usage.count('install.prompted');
    // The browser may offer a fresh prompt before the first one answers (0294).
    this.closeGuide();
    this.pending = true;
    this.deferred = null;
    let outcome: 'accepted' | 'dismissed';
    try {
      // Nothing is awaited before this: Chrome opens its prompt only during the tap
      // Newer browsers return the choice here. Earlier versions resolve userChoice separately.
      const answer = await event.prompt();
      ({ outcome } = answer ?? (await event.userChoice));
    } catch {
      // Chrome refused to open it (R126); its menu still installs, so its steps show instead
      if (this.way === 'installed') return;
      if (!this.deferred) this.way = 'menu';
      usage.count('install.failed');
      this.showGuide();
      return;
    } finally {
      this.pending = false;
    }
    if (this.way === 'installed') return;
    if (outcome === 'accepted') {
      this.markInstalled();
      return;
    }
    // Closing Chrome's prompt is a Not now (R127). Chrome offers a fresh prompt at once, which Settings keeps.
    usage.count('install.dismissed');
    this.putOff();
    if (!this.deferred) this.way = 'menu';
  }

  showGuide(): void {
    this.guideOpen = true;
    usage.count('install.guide');
  }

  closeGuide(): void {
    this.guideOpen = false;
  }

  notNow(): void {
    this.putOff();
    usage.count('install.notNow');
  }

  /** Counts the first open from the Home Screen with this storage: on an iPhone the only sign of an install */
  launched(): void {
    if (!standalone() || readPrompts().openedInstalled) return;
    writePrompts({ openedInstalled: true });
    usage.count('install.opened');
  }

  /** The browser installed Fluent, by its prompt or its menu; its two answers, `appinstalled` and the choice, count once */
  private markInstalled(): void {
    this.closeGuide();
    if (this.way === 'installed') return;
    this.deferred = null;
    this.way = 'installed';
    writePrompts({ installed: true });
    usage.count('install.done');
  }

  private putOff(): void {
    const p = readPrompts();
    writePrompts({ installSnoozedUntil: Date.now() + SNOOZE_MS, installSnoozes: p.installSnoozes + 1 });
    this.snoozed = true;
  }
}

export const homeScreen = new HomeScreen();
