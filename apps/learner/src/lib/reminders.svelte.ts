/**
 * Study reminders by Web Push (decision 0024). Offered after a finished session, changed in Settings.
 * The phone keeps the choice; the server keeps only this phone's push address and the next reminder time.
 * On iPhone, Web Push exists only in the app added to the Home Screen.
 */
import { addPeriod, type PushKeyResponse, type ReminderFrequency } from '@fluent/shared/reminders';
import { api } from './api.ts';
import { t } from './i18n.svelte.ts';
import { platform, readPrompts, standalone, writePrompts } from './platform.ts';
import { sw } from './sw-client.svelte.ts';
import { usage } from './usage.ts';

export type ReminderChoice = 'off' | ReminderFrequency;
export type TurnOnResult = 'on' | 'denied' | 'failed';

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

class Reminders {
  /** This phone's choice */
  choice = $state<ReminderChoice>(readPrompts().reminders);
  /** The server has push keys; known after prepare() */
  private publicKey: string | null = null;

  /** Web Push works here: Chrome on Android, or the iPhone app on the Home Screen (iOS 16.4 or later) */
  get supported(): boolean {
    if (platform() === 'ios' && !standalone()) return false;
    return sw.supported && 'PushManager' in window && 'Notification' in window;
  }

  /** The learner can still be asked: never refused by the phone */
  get askable(): boolean {
    return this.supported && Notification.permission !== 'denied';
  }

  /** Fetches the server's public key ahead of a tap, so the tap goes straight to the permission prompt */
  async prepare(): Promise<boolean> {
    if (this.publicKey) return true;
    if (!this.supported) return false;
    try {
      this.publicKey = (await api<PushKeyResponse>('/api/v1/push-key', { timeoutMs: 8000 })).publicKey;
      return true;
    } catch {
      return false;
    }
  }

  /** Must be called from a tap: asks for notification permission, then subscribes this phone. */
  async turnOn(frequency: ReminderFrequency): Promise<TurnOnResult> {
    if (!this.supported) return 'failed';
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      writePrompts({ remindersAsked: true });
      usage.count('reminders.denied');
      return 'denied';
    }
    try {
      if (!(await this.prepare()) || !this.publicKey) throw new Error('no push key');
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      const key = keyBytes(this.publicKey);
      if (sub && !sameKey(sub, key)) {
        await sub.unsubscribe();
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const json = sub.toJSON();
      await this.sendCopy();
      await api('/api/v1/push-subscriptions', {
        method: 'PUT',
        body: {
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh,
          auth: json.keys?.auth,
          frequency,
          // Same time of day as now: the learner tends to study then
          nextAt: addPeriod(Date.now(), frequency)
        }
      });
      this.choice = frequency;
      writePrompts({ reminders: frequency, remindersAsked: true });
      usage.count('reminders.on');
      return 'on';
    } catch {
      usage.count('reminders.failed');
      return 'failed';
    }
  }

  /** Stops reminders on this phone. The address is forgotten on the server when it can be reached. */
  async turnOff(): Promise<void> {
    if (this.choice !== 'off') usage.count('reminders.off');
    this.choice = 'off';
    writePrompts({ reminders: 'off' });
    await this.forget();
  }

  /** Before signing out: the next account on this phone chooses for itself */
  async forget(): Promise<void> {
    if (!this.supported) return;
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (!sub) return;
      await api('/api/v1/push-subscriptions', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(
        () => undefined
      );
      await sub.unsubscribe();
    } catch {
      /* nothing to forget */
    }
  }

  notNow(): void {
    writePrompts({ remindersAsked: true });
    usage.count('reminders.notNow');
  }

  /** The service worker writes the notification in the interface language it was last given */
  async sendCopy(): Promise<void> {
    await sw.request({ type: 'reminder-copy', title: t('reminderTitle'), body: t('reminderBody') }, 5000);
  }
}

function sameKey(sub: PushSubscription, key: Uint8Array): boolean {
  const current = sub.options?.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((b, i) => b === key[i]);
}

export const reminders = new Reminders();
