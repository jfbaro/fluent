/** Page side of the service-worker protocol. Never awaited before the first card renders. */
import { connection } from '../platform/connection.ts';
import { storageProtected } from '../platform/platform.ts';
import { SW_PROTOCOL, type PageMessage, type SwStatus, type WantItem, type WorkerMessage } from './sw-protocol.ts';

const EMPTY: SwStatus = {
  protocol: SW_PROTOCOL,
  activeGeneration: 0,
  updateReady: false,
  updateWaitsFor: null,
  offlineReady: false,
  verifiedBytes: 0,
  totalBytes: 0,
  bulk: 'idle'
};

class ServiceWorkerClient {
  status = $state<SwStatus>({ ...EMPTY });
  supported = 'serviceWorker' in navigator;

  /** Registers the worker; `failed` hears why it could not be (decision 0116 counts it) */
  async register(failed?: (err: unknown) => void): Promise<void> {
    if (!this.supported) return;
    try {
      await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
        const data = e.data as WorkerMessage | undefined;
        if (data?.type === 'status' && data.status.protocol === SW_PROTOCOL) this.status = data.status;
      });
      await navigator.serviceWorker.ready;
      void this.request({ type: 'status' });
      // Ask the browser to look for a repaired worker script; never blocks rendering.
      setTimeout(
        () =>
          void navigator.serviceWorker
            .getRegistration()
            .then(async (r) => {
              if (!r) return;
              const heard = connection.asking();
              // It ends only with the server's answer, so each launch finds out whether there is a connection
              await r.update();
              heard(true);
            })
            .catch(() => undefined),
        5000
      );
    } catch (err) {
      console.warn('service worker registration failed', err);
      failed?.(err);
    }
  }

  async request(message: PageMessage, timeoutMs = 20_000): Promise<SwStatus | null> {
    if (!this.supported) return null;
    const reg = await navigator.serviceWorker.ready;
    const target = navigator.serviceWorker.controller ?? reg.active;
    if (!target) return null;
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(null), timeoutMs);
      channel.port1.onmessage = (e: MessageEvent) => {
        clearTimeout(timer);
        const data = e.data as WorkerMessage | undefined;
        const status = data?.type === 'status' ? data.status : null;
        if (status) this.status = status;
        resolve(status);
      };
      target.postMessage({ ...message, protocol: SW_PROTOCOL }, [channel.port2]);
    });
  }

  want(items: WantItem[], priority: 0 | 1 | 2): void {
    if (items.length) this.tell({ type: 'want', items, priority });
  }

  smart(ids: string[], allowCellular: boolean): void {
    this.tell({ type: 'smart', ids, allowCellular });
  }

  booted(): void {
    this.tell({ type: 'booted' });
  }

  /** Asks the worker to look for a new release and stage it; it skips the check if it looked a moment ago */
  discover(): void {
    this.tell({ type: 'discover' });
  }

  /** Sends a message that needs no answer, to the worker that controls this page */
  private tell(message: PageMessage): void {
    navigator.serviceWorker?.controller?.postMessage({ ...message, protocol: SW_PROTOCOL });
  }

  async persist(): Promise<boolean> {
    try {
      if (await storageProtected()) return true;
      return (await navigator.storage?.persist?.()) ?? false;
    } catch {
      return false;
    }
  }
}

export const sw = new ServiceWorkerClient();
