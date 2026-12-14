/**
 * The phone of the update rehearsal (decision 0108): one browser profile that lives through a base release and the
 * candidate, as an installed app lives through releases. Both halves of the rehearsal use this file: the candidate's
 * spec imports it, and tools/release/rehearse-upgrade.mjs copies it beside the base's spec into the base checkout.
 * So it imports nothing from either checkout but Playwright, and reads only what every release since generation 3
 * keeps the same way: the publication tags of the page on screen and the service worker's release records.
 */
import { chromium, devices, webkit, type BrowserContext, type Page } from '@playwright/test';

export type PhoneProject = 'chrome' | 'safari';

/** The same phone for both halves, whatever their own test settings say */
const PHONES = {
  chrome: {
    ...devices['Pixel 7'],
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  },
  safari: devices['iPhone 15']
} as const;

/**
 * Opens a phone's profile, which keeps its service worker, caches, databases and cookies between launches.
 * `javaScriptEnabled: false` makes a launch whose page code cannot run at all, as a broken release's could not.
 */
export async function openPhone(
  project: PhoneProject,
  profile: string,
  { javaScriptEnabled = true } = {}
): Promise<BrowserContext> {
  const type = project === 'safari' ? webkit : chromium;
  const executablePath = project === 'chrome' ? process.env.CHROMIUM_PATH : undefined;
  return type.launchPersistentContext(profile, {
    ...PHONES[project],
    ...(executablePath ? { executablePath } : {}),
    locale: 'en-US',
    timezoneId: 'America/Sao_Paulo',
    serviceWorkers: 'allow',
    javaScriptEnabled
  });
}

/** The page of an opened phone */
export async function phonePage(phone: BrowserContext): Promise<Page> {
  return phone.pages()[0] ?? (await phone.newPage());
}

/** Which publication the page on screen came from: its generation and its release manifest */
export interface OnScreen {
  generation: number;
  manifest: string;
}

export async function onScreen(page: Page): Promise<OnScreen> {
  return page.evaluate(() => {
    const tag = (name: string) => document.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? '';
    return { generation: Number(tag('fluent-publication')), manifest: tag('fluent-release-manifest') };
  });
}

/** What the service worker holds: the release it serves, the one it is getting ready, and the state of each */
export interface WorkerRecords {
  active: { generation: number; manifest: string; state: string } | null;
  candidate: { generation: number; manifest: string; state: string } | null;
}

/**
 * Reads the service worker's own release records (IndexedDB fluent-release). Never creates the database: opening one
 * that does not exist yet would make an empty one the worker then could not set up.
 */
export async function workerRecords(page: Page): Promise<WorkerRecords> {
  return page.evaluate(async () => {
    const none: WorkerRecords = { active: null, candidate: null };
    if (!(await indexedDB.databases()).some((d) => d.name === 'fluent-release')) return none;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('fluent-release');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const read = <T>(store: string, key: string) =>
      new Promise<T | undefined>((resolve, reject) => {
        const r = db.transaction(store).objectStore(store).get(key);
        r.onsuccess = () => resolve(r.result as T | undefined);
        r.onerror = () => reject(r.error);
      });
    try {
      const control = await read<{ active: string | null; candidate: string | null }>('kv', 'control');
      const record = async (id: string | null | undefined) => {
        if (!id) return null;
        const r = await read<{ generation: number; manifestUrl: string; state: string }>('releases', id);
        return r ? { generation: r.generation, manifest: r.manifestUrl, state: r.state } : null;
      };
      return { active: await record(control?.active), candidate: await record(control?.candidate) };
    } finally {
      db.close();
    }
  });
}

/** How many ratings the learner's history holds on this phone */
export async function historyCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name ?? '').filter((n) => n.startsWith('fluent-user-'));
    let total = 0;
    for (const name of names) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      if (db.objectStoreNames.contains('reviews'))
        total += await new Promise<number>((resolve, reject) => {
          const r = db.transaction('reviews').objectStore('reviews').count();
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
      db.close();
    }
    return total;
  });
}

/** What the base half leaves for the candidate half (REHEARSAL_RESULT) */
export interface BaseResult {
  email: string;
  onScreen: OnScreen;
  history: number;
}
