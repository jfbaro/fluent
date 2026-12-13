/**
 * Add to Home Screen (decisions 0024, 0074). Chrome on Android installs in one step through its own prompt, which
 * fires `beforeinstallprompt` early, so main.ts calls listen() before anything renders. iPhone has no such
 * prompt: the learner is shown the browser's own buttons, Share, then Add to Home Screen, with an arrow at the
 * first one. Nothing shows once Fluent runs installed.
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

export type InstallWay = 'installed' | 'prompt' | 'ios' | 'none';

class HomeScreen {
  /** How this phone can add Fluent to its home screen */
  way = $state<InstallWay>('none');
  /** The steps for iPhone are open. One sheet serves the note, Settings and Reminders. */
  guideOpen = $state(false);
  private snoozed = $state(false);
  private deferred: InstallPromptEvent | null = null;

  listen(): void {
    const ios = platform() === 'ios';
    this.way = standalone() ? 'installed' : ios ? 'ios' : 'none';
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

  /** The row in Settings, which stays after Not now */
  get offered(): boolean {
    return this.way === 'prompt' || this.way === 'ios';
  }

  /** One tap: the browser's own install prompt where there is one (Android), the steps on iPhone */
  async add(): Promise<void> {
    const event = this.deferred;
    if (!event) {
      if (this.way === 'ios') this.showGuide();
      return;
    }
    usage.count('install.prompted');
    this.deferred = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    this.way = outcome === 'accepted' ? 'installed' : 'none';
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
