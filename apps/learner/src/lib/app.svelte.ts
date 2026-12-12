/**
 * Boot and account orchestration. A returning learner opens straight from local storage:
 * no authentication, sync or update request sits on the path to the first card.
 */
import type { MeResponse } from '@fluent/shared/api';
import { api } from './api.ts';
import { BUILD_MARK } from './build-mark.ts';
import { readLocalAccount, writeLocalAccount, UserDb, type LocalAccount, type MineRecord, type OutboxRecord } from './db.ts';
import { clip, loadContent, registerPersonal, SignedOutError, unregisterPersonal, type Card } from './content.ts';
import { router } from './router.svelte.ts';
import { settings } from './settings.svelte.ts';
import { study } from './study.svelte.ts';
import { sw } from './sw-client.svelte.ts';

export type BootState = 'booting' | 'signed-out' | 'ready' | 'failed';

class AppState {
  boot = $state<BootState>('booting');
  account = $state<LocalAccount | null>(null);
  mine = $state<MineRecord[]>([]);
  pendingEmail = $state('');
  online = $state(navigator.onLine);
  db: UserDb | null = null;

  readonly buildMark = BUILD_MARK;

  async start(): Promise<void> {
    addEventListener('online', () => {
      this.online = true;
      void this.flushOutbox();
    });
    addEventListener('offline', () => (this.online = false));
    void sw.register();
    const account = await readLocalAccount().catch(() => undefined);
    if (!account || account.locked) {
      this.pendingEmail = account?.email ?? '';
      this.boot = 'signed-out';
      if (!router.route.name.startsWith('sign-in') && router.route.name !== 'code') router.go('/sign-in', { replace: true, direction: 'none' });
      return;
    }
    await this.open(account);
  }

  private async open(account: LocalAccount): Promise<void> {
    this.boot = 'booting';
    try {
      this.account = account;
      this.db = await UserDb.open(account.id);
      await settings.load(this.db);
      await loadContent();
      await this.loadMine();
      await study.init(this.db);
      this.boot = 'ready';
      if (router.route.name === 'sign-in' || router.route.name === 'code') router.go('/', { replace: true, direction: 'none' });
      // Everything below is background work after the first card is on screen.
      requestAnimationFrame(() => {
        sw.booted();
        void sw.request({ type: 'setup' });
        void this.flushOutbox();
        void this.refreshSubmissions();
        void sw.persist();
      });
    } catch (err) {
      if (err instanceof SignedOutError) {
        this.pendingEmail = account.email;
        this.boot = 'signed-out';
        router.go('/sign-in', { replace: true, direction: 'none' });
        return;
      }
      console.error('boot failed', err);
      this.boot = 'failed';
    }
  }

  async retry(): Promise<void> {
    const account = this.account ?? (await readLocalAccount());
    if (account) await this.open(account);
  }

  async requestCode(email: string): Promise<void> {
    await api('/api/v1/auth/request', { body: { email } });
    this.pendingEmail = email;
  }

  async verify(email: string, code: string): Promise<void> {
    const res = await api<MeResponse>('/api/v1/auth/verify', { body: { email, code } });
    const previous = await readLocalAccount();
    const account: LocalAccount = { ...res.user, signedInAt: Date.now(), locked: false };
    if (previous && previous.id !== account.id) {
      // Another account signs in on this device: close the previous profile without deleting it.
      study.dispose();
      this.db?.close();
      this.db = null;
    }
    await writeLocalAccount(account);
    await this.open(account);
  }

  /** Locks the local profile; study data stays on the device for the next sign-in with the same email. */
  async signOut(): Promise<void> {
    await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
    if (this.account) await writeLocalAccount({ ...this.account, locked: true });
    this.pendingEmail = this.account?.email ?? '';
    study.dispose();
    settings.reset();
    this.db?.close();
    this.db = null;
    this.account = null;
    this.mine = [];
    this.boot = 'signed-out';
    router.go('/sign-in', { replace: true, direction: 'back' });
  }

  // Personal expressions --------------------------------------------------------------------

  private async loadMine(): Promise<void> {
    if (!this.db) return;
    this.mine = (await this.db.all<MineRecord>('mine')).sort((a, b) => b.createdAt - a.createdAt);
    registerPersonal(this.mine.map(toCard));
  }

  async addMine(input: { term: string; meaning: string; note: string; private: boolean }): Promise<MineRecord> {
    if (!this.db) throw new Error('not ready');
    const now = Date.now();
    const record: MineRecord = {
      id: `u-${crypto.randomUUID()}`,
      term: input.term.trim(),
      meaning: input.meaning.trim(),
      note: input.note.trim(),
      private: input.private,
      status: input.private ? 'private' : 'queued',
      createdAt: now,
      updatedAt: now
    };
    const tx = this.db.tx(['mine', 'outbox'], 'readwrite');
    tx.objectStore('mine').put(record);
    if (!record.private) {
      const outbox: OutboxRecord = {
        id: record.id,
        kind: 'submission',
        payload: { clientId: record.id, term: record.term, meaning: record.meaning, explanationLanguage: settings.prefs.explanations },
        attempts: 0,
        nextAttemptAt: now
      };
      tx.objectStore('outbox').put(outbox);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    this.mine = [record, ...this.mine];
    registerPersonal([toCard(record)]);
    if (record.meaning) await study.replan();
    void this.flushOutbox();
    return record;
  }

  async deleteMine(id: string): Promise<void> {
    if (!this.db) return;
    const tx = this.db.tx(['mine', 'outbox', 'cards'], 'readwrite');
    tx.objectStore('mine').delete(id);
    tx.objectStore('outbox').delete(id);
    tx.objectStore('cards').delete(id);
    await new Promise<void>((resolve) => (tx.oncomplete = () => resolve()));
    const rec = this.mine.find((m) => m.id === id);
    this.mine = this.mine.filter((m) => m.id !== id);
    unregisterPersonal(id);
    study.states.delete(id);
    if (rec && rec.status === 'with_editor') void api(`/api/v1/submissions/${id}/withdraw`, { method: 'POST' }).catch(() => undefined);
    await study.replan();
  }

  async flushOutbox(): Promise<void> {
    if (!this.db || !navigator.onLine) return;
    const items = await this.db.all<OutboxRecord>('outbox');
    for (const item of items) {
      if (item.nextAttemptAt > Date.now()) continue;
      try {
        await api('/api/v1/submissions', { body: item.payload });
        await this.db.delete('outbox', item.id);
        await this.setMineStatus(item.id, 'with_editor');
      } catch (err) {
        const attempts = item.attempts + 1;
        await this.db.put('outbox', { ...item, attempts, nextAttemptAt: Date.now() + Math.min(3_600_000, 2 ** attempts * 30_000) });
        if ((err as { status?: number }).status === 401) return;
      }
    }
  }

  private async refreshSubmissions(): Promise<void> {
    if (!this.db || !navigator.onLine || !this.mine.some((m) => m.status === 'with_editor')) return;
    try {
      const res = await api<{ submissions: { clientId: string; status: MineRecord['status'] }[] }>('/api/v1/submissions/mine');
      for (const s of res.submissions) {
        const m = this.mine.find((x) => x.id === s.clientId);
        if (m && m.status !== s.status) await this.setMineStatus(m.id, s.status);
      }
    } catch {
      /* status refresh is opportunistic */
    }
  }

  private async setMineStatus(id: string, status: MineRecord['status']): Promise<void> {
    const rec = this.mine.find((m) => m.id === id);
    if (!rec || !this.db) return;
    const next = { ...rec, status, updatedAt: Date.now() };
    await this.db.put('mine', next);
    this.mine = this.mine.map((m) => (m.id === id ? next : m));
  }

  /** Two-card audio lookahead (spec 9.3): current card first, then the next two likely cards. */
  prefetch(): void {
    const ids = study.lookahead();
    const items = ids.flatMap((id, n) =>
      (['term', 'meaning', 'example'] as const)
        .map((slot) => clip(id, slot))
        .filter((c): c is NonNullable<typeof c> => !!c)
        .map((c) => ({ url: c[0], sha256: c[1], bytes: c[2], n }))
    );
    for (const p of [0, 1, 2] as const) {
      const batch = items.filter((i) => i.n === p).map(({ url, sha256, bytes }) => ({ url, sha256, bytes }));
      sw.want(batch, p);
    }
  }
}

function toCard(m: MineRecord): Card {
  return { i: m.id, t: m.term, m: m.meaning, x: '', c: -1, p: 0, r: 1, n: m.note || undefined, mine: true };
}

export const app = new AppState();
