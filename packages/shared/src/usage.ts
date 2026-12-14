/**
 * Usage statistics (docs/decisions/0011-usage-statistics.md).
 *
 * The learner app keeps one summary per install per local day: counters, fixed-bucket timing
 * histograms, the device context and a short error list. Summaries are uploaded about once a day and
 * merged on the server. Nothing here identifies a card, and no card text, note or typed answer is ever
 * part of a summary.
 */

export const USAGE_SCHEMA = 1;

/** Upload cadence and local retention */
export const USAGE_UPLOAD_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** A day not uploaded within this many days is no longer sent (it stays on the phone) */
export const USAGE_KEEP_UNSENT_DAYS = 45;
/** Every day, sent or not, stays on the phone this long for the learner profile */
export const USAGE_KEEP_LOCAL_DAYS = 90;
export const USAGE_MAX_DAYS_PER_UPLOAD = 14;
export const USAGE_MAX_BODY_BYTES = 262_144;

/**
 * Histogram upper bounds in milliseconds. Each histogram has bounds.length + 1 buckets; the last one
 * is open-ended. Bounds are fixed so summaries from any day, install or platform can be added together.
 */
export const HISTOGRAMS = {
  /** Navigation start to the first card on screen */
  launchMs: [250, 500, 750, 1000, 1500, 2000, 3000, 5000, 8000],
  /** Play tap to audible (recorded clip `playing`, or device voice `start`) */
  audioStartMs: [50, 100, 150, 250, 400, 600, 1000, 2000],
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
  /** Cards in today's plan as the progress ring counts them at that moment (hidden left out, Learn 10 more added) */
  planTotal?: number;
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
  'retention',
  'maxInterval',
  'bulkOnMobileData',
  'downloadAll',
  'shareUsage',
  'listenThink',
  'listenSpeed',
  'listenGuidance',
  'listenShuffle'
] as const;
export type CountedChoice = (typeof COUNTED_CHOICES)[number];

/** Listen's counters, the only ones kept while Listen is open; no list, expression, position or size (decision 0064) */
export type ListenCounter = 'opened' | 'locked' | 'started' | 'resumed' | 'finished' | 'playMs';

const COUNTER_RE = /^(screen\.[a-z-]{1,24}|[a-z]{2,12}\.[a-zA-Z0-9.]{1,32})$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const RELEASE_RE = /^\d{1,9}·[a-f0-9]{1,16}$/;
/** Swipe layout: the ratings of the left and right swipes on the back of the card (decision 0030) */
const LAYOUT_RE = /^(missed,knew|knew,missed)$/;
/** The four-way layout from before 0030: the action of left, right, up and down, each once */
const FOUR_WAY_LAYOUT_RE = /^(effortless|recalled|reallyHard|hide)(,(effortless|recalled|reallyHard|hide)){3}$/;

/** A swipe layout as usage statistics report it, today's or one from before decision 0030 */
function isReportedLayout(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return LAYOUT_RE.test(value) || (FOUR_WAY_LAYOUT_RE.test(value) && new Set(value.split(',')).size === 4);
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
/** Distinct counters a day may hold; well above all that are defined, so a busy day is never rejected */
const MAX_COUNTERS = 256;
const MAX_COUNTER = 1e10;
export const MAX_ERRORS = 10;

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
  if (!Number.isFinite(n) || n <= 0) return;
  day.counters[name] = (day.counters[name] ?? 0) + n;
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
  for (const e of from.errors) addError(into, e.message, e.source, e.count);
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
  speed: [1, 0.75, 0.5]
};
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
    out.counters[k] = Math.round(v);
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
  for (const [key, allowed] of Object.entries(ENUMS) as [keyof UsageContext, readonly unknown[]][]) {
    if (allowed.includes(context[key])) target[key] = context[key];
  }
  for (const key of BOOLEANS) if (typeof context[key] === 'boolean') target[key] = context[key];
  for (const [key, [min, max]] of Object.entries(NUMBERS) as [keyof UsageContext, [number, number]][]) {
    const v = context[key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max) target[key] = v;
  }

  if (Array.isArray(raw.errors)) {
    for (const e of raw.errors.slice(0, MAX_ERRORS)) {
      if (!e || typeof e !== 'object' || typeof e.message !== 'string' || typeof e.count !== 'number') continue;
      addError(
        out,
        e.message,
        typeof e.source === 'string' ? e.source : '',
        Math.max(1, Math.min(MAX_COUNTER, Math.round(e.count)))
      );
    }
  }
  return out;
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
}
