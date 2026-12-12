/**
 * Add to Home Screen (decision 0019). Chrome on Android installs in one step through its own prompt, which
 * fires `beforeinstallprompt` early, so main.ts calls listen() before anything renders. iPhone has no such
 * prompt: the learner is shown Share, then Add to Home Screen. Nothing shows once Fluent runs installed.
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

  /** The quiet note on the study screen */
  get noteVisible(): boolean {
    return (this.way === 'prompt' || this.way === 'ios') && !this.snoozed;
  }

  /** The row in Settings, which stays after Not now */
  get offered(): boolean {
    return this.way === 'prompt' || this.way === 'ios';
  }

  /** Android: the browser's own install prompt. Returns false where the steps must be shown instead. */
  async install(): Promise<boolean> {
    const event = this.deferred;
    if (!event) return false;
    usage.count('install.prompted');
    this.deferred = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'accepted') this.way = 'installed';
    else this.way = 'none';
    return true;
  }

  notNow(): void {
    const p = readPrompts();
    writePrompts({ installSnoozedUntil: Date.now() + SNOOZE_MS, installSnoozes: p.installSnoozes + 1 });
    this.snoozed = true;
    usage.count('install.notNow');
  }
}

export const homeScreen = new HomeScreen();
