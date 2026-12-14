/**
 * Add to Home Screen (decisions 0024, 0074, 0088). Chrome on Android installs in one step through its own prompt,
 * which fires `beforeinstallprompt` early, so main.ts calls listen() before anything renders. iPhone has no such
 * prompt: the learner is shown the browser's own buttons, Share, then Add to Home Screen, with an arrow at the
 * first one. An Android browser without the prompt (Firefox, Samsung Internet) gets its menu's steps from Settings.
 * Nothing shows once Fluent runs installed.
 */
import { platform, readPrompts, standalone, writePrompts } from './platform.ts';
import { usage } from './usage.ts';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Not now hides the note for two weeks, at most three times */
const SNOOZE_MS = 14 * 86_400_000;
const MAX_SNOOZES = 3;

/** `menu`: an Android browser that has not offered its prompt, where the browser's menu adds Fluent */
export type InstallWay = 'installed' | 'prompt' | 'ios' | 'menu' | 'none';

class HomeScreen {
  /** How this phone can add Fluent to its home screen */
  way = $state<InstallWay>('none');
  /** The steps are open. One sheet serves the welcome, All done, Settings and Reminders. */
  guideOpen = $state(false);
  private snoozed = $state(false);
  private deferred: InstallPromptEvent | null = null;

  listen(): void {
    const phone = platform();
    this.way = standalone() ? 'installed' : phone === 'ios' ? 'ios' : phone === 'android' ? 'menu' : 'none';
    const p = readPrompts();
    this.snoozed = p.installSnoozes >= MAX_SNOOZES || Date.now() < p.installSnoozedUntil;
    addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferred = e as InstallPromptEvent;
      if (this.way !== 'installed') this.way = 'prompt';
    });
    addEventListener('appinstalled', () => {
      this.deferred = null;
      this.way = 'installed';
      usage.count('install.done');
    });
  }

  /** The offer on All done after a finished session (decision 0075): never beside the card, which keeps the screen */
  get offerDue(): boolean {
    return (this.way === 'prompt' || this.way === 'ios') && !this.snoozed;
  }

  /** The row in Settings, which stays after Not now; the only offer where the browser's menu adds Fluent */
  get offered(): boolean {
    return this.way === 'prompt' || this.guided;
  }

  /** The browser has no one-step prompt here, so the steps sheet shows its own buttons */
  get guided(): boolean {
    return this.way === 'ios' || this.way === 'menu';
  }

  /** One tap: the browser's own install prompt where there is one (Android), the steps elsewhere */
  async add(): Promise<void> {
    const event = this.deferred;
    if (!event) {
      if (this.guided) this.showGuide();
      return;
    }
    usage.count('install.prompted');
    this.deferred = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    // Chrome holds its prompt back for a while after a dismissal; its menu still adds Fluent
    this.way = outcome === 'accepted' ? 'installed' : platform() === 'android' ? 'menu' : 'none';
  }

  showGuide(): void {
    this.guideOpen = true;
    usage.count('install.guide');
  }

  closeGuide(): void {
    this.guideOpen = false;
  }

  notNow(): void {
    const p = readPrompts();
    writePrompts({ installSnoozedUntil: Date.now() + SNOOZE_MS, installSnoozes: p.installSnoozes + 1 });
    this.snoozed = true;
    usage.count('install.notNow');
  }
}

export const homeScreen = new HomeScreen();
