/**
 * Portable, checksummed study backup. The file holds readable personal material, so it is only ever
 * saved where the learner chooses. Restore validates account, format and checksum, then merges in one
 * transaction: the newer memory state of each card wins, review events are de-duplicated, personal
 * expressions and progress snapshots are added, and the backup's settings replace the phone's, except the choices of
 * what leaves this phone, which stay as they are (decision 0184). The learner's level is
 * worked out again from the merged ratings on the next start (decision 0082). Progress sync then works every card out
 * from its ratings again and sends what the backup brought (decision 0114).
 */
import { sha256Hex } from '@fluent/shared/digest';
import type { CardState, MemoryState, PersonalExpression, ReviewRecord, Snapshot, UserDb } from '../storage/db.ts';
import { transactionDone } from '../storage/idb.ts';
import { LAST_BACKUP_KEY } from './backup-offer.ts';
import { LEVEL_KEY } from '../study/level.ts';
import { SEEDED_KEY } from './progress-log.ts';
import { dayKey } from '../local-day.ts';
import { usage } from '../usage/usage.ts';
import { touchFirst } from '../platform/platform.ts';

const FORMAT = 'fluent-study-backup';
const VERSION = 1;

interface BackupFile {
  format: typeof FORMAT;
  version: number;
  accountId: string;
  exportedAt: string;
  scheduler: 'FSRS-6';
  checksum: string;
  data: {
    cards: CardState[];
    reviews: ReviewRecord[];
    personal: PersonalExpression[];
    snapshots: Snapshot[];
    settings: unknown;
  };
}

const DATE_KEYS = new Set(['dueAt', 'lastReviewAt']);

/**
 * What each phone chooses for itself about what leaves it: saving progress to the account (decision 0114) and sharing
 * usage statistics (decision 0011). A backup never changes them, however old the file, so a restore can never switch
 * either back on (decision 0184).
 */
const PHONE_CHOICES = ['autoSync', 'shareUsage', 'confirmShare'] as const;

/** The backup's settings with this phone's own choices kept: as the phone has them, or left out to keep the default */
function restoredSettings(incoming: object, current: unknown): Record<string, unknown> {
  const own = current && typeof current === 'object' ? (current as Record<string, unknown>) : {};
  const settings: Record<string, unknown> = { ...incoming };
  for (const key of PHONE_CHOICES) {
    if (key in own) settings[key] = own[key];
    else delete settings[key];
  }
  return settings;
}

function reviveDates(m: MemoryState | null): MemoryState | null {
  if (!m) return null;
  return { ...m, dueAt: new Date(m.dueAt), lastReviewAt: m.lastReviewAt ? new Date(m.lastReviewAt) : null };
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (k, v) => (DATE_KEYS.has(k) && v ? new Date(v as string).toISOString() : v));
}

export async function createBackup(db: UserDb, accountId: string): Promise<{ blob: Blob; filename: string }> {
  const [cards, reviews, personal, snapshots, settings] = await Promise.all([
    db.all<CardState>('cards'),
    db.all<ReviewRecord>('reviews'),
    db.all<PersonalExpression>('personal'),
    db.all<Snapshot>('snapshots'),
    db.meta('settings')
  ]);
  const data = { cards, reviews: reviews.map(({ id: _id, ...r }) => r as ReviewRecord), personal, snapshots, settings };
  const body = canonical(data);
  const file: BackupFile = {
    format: FORMAT,
    version: VERSION,
    accountId,
    exportedAt: new Date().toISOString(),
    scheduler: 'FSRS-6',
    checksum: await sha256Hex(body),
    data: JSON.parse(body) as BackupFile['data']
  };
  // The learner's own date: the file is theirs, not the server's (decision 0015)
  const stamp = dayKey(Date.now());
  return {
    blob: new Blob([JSON.stringify(file)], { type: 'application/json' }),
    filename: `fluent-backup-${stamp}.json`
  };
}

/**
 * Hands a new backup file to the share sheet on a phone, or downloads it elsewhere, and notes when. A dismissed share
 * sheet saved nothing, so the date stays. Settings › Account & data and the offer on All done (decision 0089).
 */
export async function saveBackup(db: UserDb, accountId: string): Promise<'saved' | 'cancelled' | 'failed'> {
  let made: Awaited<ReturnType<typeof createBackup>>;
  try {
    made = await createBackup(db, accountId);
  } catch (err) {
    console.warn('backup failed', err);
    return 'failed';
  }
  const { blob, filename } = made;
  const file = new File([blob], filename, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  try {
    if (nav.canShare?.({ files: [file] }) && touchFirst()) {
      await navigator.share({ files: [file], title: filename });
    } else {
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: filename });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  } catch (err) {
    return err instanceof DOMException && err.name === 'AbortError' ? 'cancelled' : 'failed';
  }
  await db.setMeta(LAST_BACKUP_KEY, Date.now()).catch(() => undefined);
  usage.count('backup.export');
  return 'saved';
}

export type RestorePreview =
  | { ok: true; file: BackupFile; cards: number; reviews: number; personal: number }
  | { ok: false; reason: 'invalid' | 'account' };

export async function readBackup(text: string, accountId: string): Promise<RestorePreview> {
  let file: BackupFile;
  try {
    file = JSON.parse(text) as BackupFile;
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (file?.format !== FORMAT || file.version !== VERSION || file.scheduler !== 'FSRS-6' || !file.data)
    return { ok: false, reason: 'invalid' };
  if (file.accountId !== accountId) return { ok: false, reason: 'account' };
  if ((await sha256Hex(canonical(file.data))) !== file.checksum) return { ok: false, reason: 'invalid' };
  const studied = file.data.cards.filter((c) => c.memory && c.memory.state !== 0).length;
  return { ok: true, file, cards: studied, reviews: file.data.reviews.length, personal: file.data.personal.length };
}

export async function applyBackup(db: UserDb, source: BackupFile): Promise<void> {
  // A plain copy: the file may arrive wrapped in reactive state, which IndexedDB cannot store.
  const file = JSON.parse(JSON.stringify(source)) as BackupFile;
  const [cards, reviews, personal, settings] = await Promise.all([
    db.all<CardState>('cards'),
    db.all<ReviewRecord>('reviews'),
    db.all<PersonalExpression>('personal'),
    db.meta('settings')
  ]);
  const current = new Map(cards.map((c) => [c.id, c]));
  const seen = new Set(reviews.map((r) => `${r.cardId}:${r.at}`));
  const personalIds = new Set(personal.map((m) => m.id));
  const tx = db.tx(['cards', 'reviews', 'personal', 'snapshots', 'meta'], 'readwrite');
  // All or nothing: a record that cannot be written aborts the whole restore.
  try {
    for (const raw of file.data.cards) {
      const incoming: CardState = { ...raw, memory: reviveDates(raw.memory) };
      const local = current.get(incoming.id);
      const localAt = local?.memory?.lastReviewAt?.getTime() ?? 0;
      const incomingAt = incoming.memory?.lastReviewAt?.getTime() ?? 0;
      if (!local || incomingAt > localAt) tx.objectStore('cards').put(incoming);
    }
    for (const r of file.data.reviews) {
      if (seen.has(`${r.cardId}:${r.at}`)) continue;
      // Sent again from this phone, whichever phone the rating came from: the server keeps one of each (0115)
      const { remote: _remote, after, ...rest } = r;
      tx.objectStore('reviews').add({
        ...rest,
        before: reviveDates(r.before),
        ...(after ? { after: reviveDates(after) } : {})
      });
    }
    for (const { loggedAt: _logged, ...m } of file.data.personal)
      if (!personalIds.has(m.id)) tx.objectStore('personal').put(m);
    for (const s of file.data.snapshots) tx.objectStore('snapshots').put(s);
    if (file.data.settings && typeof file.data.settings === 'object')
      tx.objectStore('meta').put(restoredSettings(file.data.settings, settings), 'settings');
    tx.objectStore('meta').delete(LEVEL_KEY);
    tx.objectStore('meta').delete(SEEDED_KEY);
  } catch (err) {
    tx.abort();
    throw err;
  }
  await transactionDone(tx);
}
