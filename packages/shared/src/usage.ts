/**
 * Usage statistics (docs/decisions/0011-usage-statistics.md).
 *
 * The learner app keeps one summary per install per UTC day: counters, fixed-bucket timing
 * histograms, the device context and error counts. Summaries are uploaded about once a day and
 * merged on the server. Nothing here identifies a card, and no card text, note or typed answer is ever
 * part of a summary.
 */

import { HOUR_MS, DAY_MS } from './time.ts';
export const USAGE_SCHEMA = 1;

/** Upload cadence and local retention */
/** The Background Sync and Periodic Sync tag the learner app registers and the service worker answers */
export const USAGE_SYNC_TAG = 'fluent-usage';

export const USAGE_UPLOAD_INTERVAL_MS = DAY_MS;
/**
 * A returning phone's daily upload waits a moment drawn in this range after the app opens, or goes as the app is put
 * away if that comes first, so the evening's opens do not all upload at once (decision 0480)
 */
export const USAGE_UPLOAD_SPREAD_MS = [30_000, 600_000] as const;
/** When the Worker is busy it asks for the upload again after a time drawn in this range, in seconds (0480) */
export const USAGE_BUSY_RETRY_S = [30 * 60, 2 * 60 * 60] as const;
/** A day not uploaded within this many days is no longer sent (it stays on the phone) */
export const USAGE_KEEP_UNSENT_DAYS = 30;
/** Every day, sent or not, stays on the phone this long for the learner profile */
export const USAGE_KEEP_LOCAL_DAYS = 90;
export const USAGE_MAX_DAYS_PER_UPLOAD = 14;
export const USAGE_MAX_BODY_BYTES = 262_144;
/** After a fault the phone may upload again this soon, so the owner sees it within the hour (decision 0116) */
export const USAGE_FAULT_UPLOAD_INTERVAL_MS = HOUR_MS;

/**
 * Histogram upper bounds in milliseconds. Each histogram has bounds.length + 1 buckets; the last one
 * is open-ended. Bounds are fixed so summaries from any day, install or platform can be added together.
 */
export const HISTOGRAMS = {
  /** Navigation start to the first card on screen */
  launchMs: [250, 500, 750, 1000, 1500, 2000, 3000, 5000, 8000],
  /** Play tap to audible (recorded clip `playing`, or device voice `start`) */
  audioStartMs: [50, 100, 150, 250, 400, 600, 1000, 2000],
  /** The tap on Play (or on Listen's tab, 0533) to the first sound of Listen (decision 0128) */
  listenStartMs: [500, 1000, 1500, 2500, 4000, 6000, 10_000, 20_000],
  /** Card state and review event written in one IndexedDB transaction */
  saveMs: [5, 10, 20, 40, 80, 160, 320],
  /** Slowest frame of each measured gesture or transition */
  worstFrameMs: [17, 21, 25, 34, 50, 84, 134, 250],
  /** Card on screen to Show meaning: how long the learner tried to recall (capped at 2 minutes) */
  thinkMs: [1000, 2000, 3000, 5000, 8000, 12000, 20000, 30000, 60000],
  /** First to last moment in the app of one session (see session.count) */
  sessionMs: [30_000, 60_000, 120_000, 300_000, 600_000, 1_200_000, 1_800_000, 3_600_000],
  /**
   * Tap, click or key to the next frame painted, the slowest part of each interaction (Event Timing: Chrome, Android
   * and Safari 26.2 or later). Under 200 ms feels immediate.
   */
  tapMs: [50, 100, 150, 200, 300, 500, 1000, 2000]
} as const satisfies Record<string, readonly number[]>;

export type HistogramName = keyof typeof HISTOGRAMS;
export const HISTOGRAM_NAMES = Object.keys(HISTOGRAMS) as HistogramName[];

/** Motion that is measured frame by frame */
export type FrameKind = 'swipe' | 'nav' | 'scroll';
export const FRAME_KINDS: FrameKind[] = ['swipe', 'nav', 'scroll'];

export type Platform = 'ios' | 'android' | 'other';

export interface UsageContext {
  /** Release generation and the first 8 characters of its id, for example "3·a1b2c3d4" */
  release?: string;
  platform?: Platform;
  /** Installed to the home screen rather than a browser tab */
  standalone?: boolean;
  /** CSS pixel width of the viewport, rounded to 10 */
  viewport?: number;
  dpr?: number;
  theme?: 'day' | 'night';
  appearance?: 'auto' | 'day' | 'night';
  interfaceLanguage?: string;
  explanations?: string;
  speed?: number;
  newPerDay?: number;
  retention?: number;
  reducedMotion?: boolean;
  /** Storage used by this origin and the quota, in MB */
  storageMb?: number;
  quotaMb?: number;
  persisted?: boolean;
  offlineReady?: boolean;
  fullLibrary?: boolean;
  /**
   * Swipe layout: the ratings of the left and right swipes on the back of the card, comma separated, for example
   * "missed,knew" (decision 0030). Days from before 0030 hold the four-way layout of left, right, up and down.
   */
  gestures?: string;
  /** Cards in today's plan when it was built */
  planSize?: number;
  /** Cards that were due before today when the plan was built */
  overdue?: number;
  /** Cards past learning (FSRS review state), not hidden */
  learned?: number;
  /** Cards of today's plan done, as the progress ring counts them, the last time the plan changed that day */
  planDone?: number;
  /** Cards in today's plan as the progress ring counts them at that moment (hidden left out, Keep going rounds added) */
  planTotal?: number;
  /** Browser and its major version, for example "safari 26" or "chrome 143", named by the Worker (decision 0116) */
  browser?: string;
  /** System and, where the browser tells it, its major version: "ios 26", "android" (Worker, decision 0116) */
  os?: string;
  /** What a newer release found by the service worker waits for, while one does (decisions 0106, 0116) */
  updateWaits?: 'download' | 'sign-in' | 'space';
}

/**
 * Kinds of fault the app records with their details (decision 0116). Each is explained in FAULT_NOTES
 * (`usage-notes.ts`). The first five are also counted as before, as error.js, error.promise, error.boot, error.save
 * and audio.failed.
 */
export const FAULT_KINDS = [
  'script',
  'promise',
  'boot',
  'save',
  'audio',
  'crash',
  'launch',
  'worker',
  'rollback',
  'integrity',
  'offline',
  'space'
] as const;
export type FaultKind = (typeof FAULT_KINDS)[number];

/**
 * One fault, as often as it happened in a day (decision 0116). Never the error's text, stack or an address: those
 * can hold a note, an email or a sign-in detail (decision 0069).
 */
export interface UsageFault {
  kind: FaultKind;
  /** The error's name, one word such as TypeError or QuotaExceededError; empty when it had none */
  name: string;
  /**
   * Where: a place in Fluent's own scripts as file:line:column ("index-B1c2D3e4.js:1:2345", "sw.js:1:300"), the screen
   * the app stopped on ("study"), or the kind of file a download was ("assets"); empty when unknown
   */
  where: string;
  /** The release generation that was running; 0 when unknown */
  generation: number;
  count: number;
}

export interface UsageError {
  /** At most 160 characters */
  message: string;
  /** Script file name, line and column, at most 80 characters */
  source: string;
  count: number;
}

export interface UsageDay {
  schema: typeof USAGE_SCHEMA;
  /** Local calendar day on the device, YYYY-MM-DD */
  day: string;
  /** Counter name to value; every name is explained in COUNTER_NOTES (usage-notes.ts) */
  counters: Record<string, number>;
  /** Histogram name to bucket counts */
  timings: Partial<Record<HistogramName, number[]>>;
  context: UsageContext;
  errors: UsageError[];
  /** Faults with their details (decision 0116); days from before it have none */
  faults?: UsageFault[];
}

/**
 * The learner's choices that are counted when they change, as `setting.<preference>` (decision 0064). The swipe
 * layout and the rising label have their own counters (gestures.changed, feedback.turnedOn); Fluent's own records,
 * such as how many hints are left, are not choices and are not counted. Each has a note in `usage-notes.ts`.
 */
export const COUNTED_CHOICES = [
  'appearance',
  'interface',
  'explanations',
  'translateTo',
  'accent',
  'speed',
  'newPerDay',
  'topics',
  'confirmHide',
  'confirmShare',
  'retention',
  'maxInterval',
  'bulkOnMobileData',
  'downloadAll',
  'shareUsage',
  'listenThink',
  'listenSpeed',
  'listenGuidance',
  'listenShuffle',
  'listenAutoPlay'
] as const;
export type CountedChoice = (typeof COUNTED_CHOICES)[number];

/** Listen's counters, the only ones kept while Listen is open; no list, expression, position or size (decision 0064) */
export type ListenCounter = 'opened' | 'locked' | 'started' | 'resumed' | 'finished' | 'playMs';

/**
 * A counter's name: a screen, a hot spot (decision 0483: a move from one screen to another, a tap on a named control of
 * a screen, or the screen the app was put away on), or an area and an event (docs/decisions/0011-usage-statistics.md)
 */
export const COUNTER_RE =
  /^((screen|exit)\.[a-z-]{1,24}|(path|tap)(\.[a-z-]{1,24}){2}|(?!(path|tap|exit)\.)[a-z]{2,12}\.[a-zA-Z0-9.]{1,32})$/;
/** Hot spot counters (decision 0483): `path.<from>.<to>`, `tap.<screen>.<control>` and `exit.<screen>` */
export const HOT_SPOT_RE = /^(path|tap|exit)\./;
/** Distinct hot spots a day keeps; more of one already kept only add to its count (decision 0483) */
export const HOT_SPOTS_PER_DAY = 64;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const RELEASE_RE = /^\d{1,9}·[a-f0-9]{1,16}$/;
/** Swipe layout between decisions 0030 and 0130: the ratings of the left and right swipes (up and down never moved) */
const LAYOUT_RE = /^(missed,knew|knew,missed)$/;
/** Swipe layout since 0130: the action of left, right, up and down, each once */
const ACTION_LAYOUT_RE = /^(missed|knew|known|hide)(,(missed|knew|known|hide)){3}$/;
/** The four-way layout from before 0030: the action of left, right, up and down, each once */
const FOUR_WAY_LAYOUT_RE = /^(effortless|recalled|reallyHard|hide)(,(effortless|recalled|reallyHard|hide)){3}$/;

/** A swipe layout as usage statistics report it, today's or one from before decisions 0130 or 0030 */
function isReportedLayout(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const onceEach = new Set(value.split(',')).size === 4;
  return LAYOUT_RE.test(value) || ((FOUR_WAY_LAYOUT_RE.test(value) || ACTION_LAYOUT_RE.test(value)) && onceEach);
}

/** Counters of every rating, today's three and the three from before decision 0030 */
export const RATING_COUNTERS = [
  'rate.knew',
  'rate.missed',
  'rate.known',
  'rate.effortless',
  'rate.recalled',
  'rate.reallyHard'
];

/** How many ratings a day's counters hold, whichever ratings the app offered that day */
export function ratingsIn(counters: Readonly<Record<string, number>>): number {
  return RATING_COUNTERS.reduce((n, name) => n + (counters[name] ?? 0), 0);
}
/**
 * Distinct counters a day may hold; well above all that are defined plus the day's hot spots, so a busy day is never
 * rejected
 */
const MAX_COUNTERS = 320;
const MAX_COUNTER = 1e10;
export const MAX_ERRORS = 10;
/** Distinct faults a day keeps; more of one already kept only add to its count (decision 0116) */
export const MAX_FAULTS = 20;

/** An error's name: one word of letters, as every built-in error and every one of Fluent's own is named */
export const FAULT_NAME_RE = /^[A-Z][A-Za-z]{0,39}$/;
/** A frame's address and position, as Chrome ("at f (url:1:2)") and Safari ("f@url:1:2") both write them */
export const FRAME_RE = /(https?:\/\/[^\s()@]+?):(\d{1,7}):(\d{1,7})(?=\)|\s|$)/g;

/** The file name of one of Fluent's own scripts (the app's /assets/ files or /sw.js on `origin`), or '' */
export function ownScript(url: string, origin: string): string {
  if (!url.startsWith(`${origin}/`)) return '';
  const path = url.slice(origin.length).split(/[?#]/)[0]!;
  if (path === '/sw.js') return 'sw.js';
  return /^\/assets\/([\w.-]{1,80}\.js)$/.exec(path)?.[1] ?? '';
}

/** Actions a fault report keeps, the latest last (decision 0481, fault-reports.ts) */
export const FAULT_REPORT_TRAIL = 20;
/** Where a phone keeps its fault reports until they are sent, in localStorage (decision 0481) */
export const FAULT_REPORTS_KEY = 'fluent.faultReports';

/** A place in one of Fluent's own scripts, file:line:column, or a word: a screen or a kind of file */
export const FAULT_WHERE_RE = /^([\w.-]{1,80}\.js:\d{1,7}:\d{1,7}|[a-z][a-z-]{0,23})$/;

/** Part of the learner's local day, for when sessions start */
export function daypart(hour: number): 'morning' | 'afternoon' | 'evening' | 'night' {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'night';
}

export function emptyDay(day: string): UsageDay {
  return { schema: USAGE_SCHEMA, day, counters: {}, timings: {}, context: {}, errors: [] };
}

/** Bucket index for a value in a histogram */
export function bucketOf(name: HistogramName, value: number): number {
  const bounds = HISTOGRAMS[name];
  for (let i = 0; i < bounds.length; i++) if (value <= bounds[i]!) return i;
  return bounds.length;
}

export function addCount(day: UsageDay, name: string, n = 1): void {
  if (!Number.isFinite(n) || n <= 0 || !roomFor(day.counters, name)) return;
  day.counters[name] = (day.counters[name] ?? 0) + n;
}

/** False for a new hot spot once a day holds HOT_SPOTS_PER_DAY of them (decision 0483) */
function roomFor(counters: Record<string, number>, name: string): boolean {
  const held = () => Object.keys(counters).filter((key) => HOT_SPOT_RE.test(key)).length;
  return name in counters || !HOT_SPOT_RE.test(name) || held() < HOT_SPOTS_PER_DAY;
}

export function addTiming(day: UsageDay, name: HistogramName, ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  const counts = (day.timings[name] ??= new Array<number>(HISTOGRAMS[name].length + 1).fill(0));
  counts[bucketOf(name, ms)]! += 1;
}

export function addError(day: UsageDay, message: string, source: string, count = 1): void {
  const m = clean(message, 160);
  const s = clean(source, 80);
  const found = day.errors.find((e) => e.message === m && e.source === s);
  if (found) found.count += count;
  else if (day.errors.length < MAX_ERRORS) day.errors.push({ message: m, source: s, count });
}

/** Adds a fault to its day: one more of the same kind, name, place and release, or a new one while there is room */
export function addFault(day: UsageDay, fault: Omit<UsageFault, 'count'>, count = 1): void {
  if (!Number.isFinite(count) || count <= 0) return;
  const faults = (day.faults ??= []);
  const same = faults.find(
    (f) =>
      f.kind === fault.kind && f.name === fault.name && f.where === fault.where && f.generation === fault.generation
  );
  if (same) same.count = Math.min(MAX_COUNTER, same.count + count);
  else if (faults.length < MAX_FAULTS)
    faults.push({ kind: fault.kind, name: fault.name, where: fault.where, generation: fault.generation, count });
}

/** Adds `from` into `into`. The context of `from` wins field by field, as it is the newer one. */
export function mergeDay(into: UsageDay, from: UsageDay): UsageDay {
  for (const [k, v] of Object.entries(from.counters)) addCount(into, k, v);
  for (const name of HISTOGRAM_NAMES) {
    const src = from.timings[name];
    if (!src) continue;
    const dst = (into.timings[name] ??= new Array<number>(HISTOGRAMS[name].length + 1).fill(0));
    for (let i = 0; i < dst.length; i++) dst[i]! += src[i] ?? 0;
  }
  into.context = { ...into.context, ...from.context };
  for (const e of from.errors ?? []) addError(into, e.message, e.source, e.count);
  for (const f of from.faults ?? []) addFault(into, f, f.count);
  return into;
}

/**
 * Upper bound of the bucket holding the given quantile, or null without data.
 * Returns Infinity when the quantile falls in the open-ended bucket.
 */
export function quantile(name: HistogramName, counts: number[] | undefined, q: number): number | null {
  if (!counts) return null;
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const target = q * total;
  let seen = 0;
  const bounds = HISTOGRAMS[name];
  for (let i = 0; i < counts.length; i++) {
    seen += counts[i]!;
    if (seen >= target) return i < bounds.length ? bounds[i]! : Infinity;
  }
  return Infinity;
}

function clean(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, max);
}

const ENUMS: Partial<Record<keyof UsageContext, readonly unknown[]>> = {
  platform: ['ios', 'android', 'other'],
  theme: ['day', 'night'],
  appearance: ['auto', 'day', 'night'],
  interfaceLanguage: ['auto', 'en', 'pt-BR', 'es', 'fr'],
  explanations: ['en', 'pt-BR', 'es', 'fr'],
  speed: [1, 0.75, 0.5],
  updateWaits: ['download', 'sign-in', 'space']
};
/** Browser or system as user-agent.ts names it: a short lowercase name, and a major version when there is one */
const BROWSER_RE = /^[a-z][a-z-]{1,15}( \d{1,4})?$/;
const BOOLEANS: (keyof UsageContext)[] = ['standalone', 'reducedMotion', 'persisted', 'offlineReady', 'fullLibrary'];
const NUMBERS: Partial<Record<keyof UsageContext, [number, number]>> = {
  viewport: [0, 4000],
  dpr: [0, 8],
  newPerDay: [0, 1000],
  retention: [0, 1],
  storageMb: [0, 1e7],
  quotaMb: [0, 1e9],
  planSize: [0, 100_000],
  overdue: [0, 100_000],
  learned: [0, 100_000],
  planDone: [0, 100_000],
  planTotal: [0, 100_000]
};

/**
 * Validates a summary received from a device. Unknown counters, histograms and context fields are
 * dropped; anything malformed rejects the whole day. Returns null when the day is unusable.
 */
export function sanitizeDay(input: unknown): UsageDay | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Partial<UsageDay>;
  if (raw.schema !== USAGE_SCHEMA || typeof raw.day !== 'string' || !DAY_RE.test(raw.day)) return null;
  const out = emptyDay(raw.day);

  const counters = raw.counters && typeof raw.counters === 'object' ? Object.entries(raw.counters) : [];
  if (counters.length > MAX_COUNTERS) return null;
  for (const [k, v] of counters) {
    if (!COUNTER_RE.test(k) || typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > MAX_COUNTER) continue;
    if (roomFor(out.counters, k)) out.counters[k] = Math.round(v);
  }

  for (const name of HISTOGRAM_NAMES) {
    const counts = raw.timings?.[name];
    if (counts === undefined) continue;
    if (!Array.isArray(counts) || counts.length !== HISTOGRAMS[name].length + 1) return null;
    if (!counts.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_COUNTER)) return null;
    out.timings[name] = counts.slice();
  }

  const context = (raw.context && typeof raw.context === 'object' ? raw.context : {}) as Record<string, unknown>;
  const target = out.context as Record<string, unknown>;
  if (typeof context.release === 'string' && RELEASE_RE.test(context.release)) target.release = context.release;
  if (isReportedLayout(context.gestures)) target.gestures = context.gestures;
  for (const key of ['browser', 'os'] as const) {
    const v = context[key];
    if (typeof v === 'string' && BROWSER_RE.test(v)) target[key] = v;
  }
  for (const [key, allowed] of Object.entries(ENUMS) as [keyof UsageContext, readonly unknown[]][]) {
    if (allowed.includes(context[key])) target[key] = context[key];
  }
  for (const key of BOOLEANS) if (typeof context[key] === 'boolean') target[key] = context[key];
  for (const [key, [min, max]] of Object.entries(NUMBERS) as [keyof UsageContext, [number, number]][]) {
    const v = context[key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max) target[key] = v;
  }

  // Ignore legacy messages at ingestion and on reads, including the admin export.
  // Build the same report shape from fixed labels and validated counters.
  for (const [kind, label] of [
    ['error.js', 'Script error'],
    ['error.promise', 'Unhandled promise rejection']
  ] as const) {
    const count = out.counters[kind];
    if (count) addError(out, label, kind, count);
  }

  // Faults keep only names, places and kinds that fit their patterns (decision 0116); anything else is dropped.
  if (Array.isArray(raw.faults)) for (const f of raw.faults.slice(0, MAX_FAULTS)) keepFault(out, f);
  return out;
}

/** Adds a fault received from a device when every field fits its pattern */
function keepFault(day: UsageDay, input: unknown): void {
  if (!input || typeof input !== 'object') return;
  const { kind, name, where, generation, count } = input as Record<string, unknown>;
  if (!(FAULT_KINDS as readonly unknown[]).includes(kind)) return;
  if (typeof name !== 'string' || (name !== '' && !FAULT_NAME_RE.test(name))) return;
  if (typeof where !== 'string' || (where !== '' && !FAULT_WHERE_RE.test(where))) return;
  if (typeof generation !== 'number' || !Number.isInteger(generation) || generation < 0 || generation > 1e9) return;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_COUNTER) return;
  addFault(day, { kind: kind as FaultKind, name, where, generation }, count);
}

/** Upload request and response */
export interface UsageUpload {
  /** Account the summaries were collected under; must match the signed-in user */
  accountId: string;
  /** Random id created once per install, so two phones of one learner stay apart */
  installId: string;
  days: { day: string; revision: number; data: UsageDay }[];
}

export interface UsageUploadResult {
  accepted: { day: string; revision: number }[];
  /**
   * False while the owner has diagnostics switched off in the admin (decision 0116): phones then record no fault
   * details and send nothing early. A Worker older than 0116 leaves it out.
   */
  diagnostics?: boolean;
}
