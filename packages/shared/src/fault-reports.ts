/**
 * Fault reports (decision 0481): what one fault looked like, for Admin › Health. A phone that shares usage statistics
 * sends the first of each fault of a day at once, with the places in Fluent's own scripts its stack names, its message
 * with anything that could be the learner's own words taken out, and the last things the learner did as counter
 * names. The server keeps them seven days. The phone builds them and the server checks them again with the same code.
 * Launch code reads only the few constants in usage.ts, so this module loads only when a fault happens.
 */
import {
  COUNTER_RE,
  emptyDay,
  FAULT_KINDS,
  FAULT_REPORT_TRAIL,
  FRAME_RE,
  ownScript,
  FAULT_NAME_RE,
  FAULT_WHERE_RE,
  sanitizeDay,
  type FaultKind,
  type UsageContext
} from './usage.ts';

/** Places a report keeps, from the top of the stack */
export const FAULT_REPORT_FRAMES = 30;
/** Characters a message keeps after it is cleaned */
export const FAULT_REPORT_MESSAGE = 200;
/** Reports one request carries */
export const FAULT_REPORTS_PER_UPLOAD = 5;
/** Days the server keeps a report, and a phone keeps one it could not send */
export const FAULT_REPORT_DAYS = 7;
/** Reports of one fault the server keeps a day; one sent with Report an issue is always kept */
export const FAULT_REPORT_SAMPLES = 20;
/** The largest request body */
export const FAULT_REPORT_MAX_BYTES = 32_768;

export interface FaultReport {
  kind: FaultKind;
  name: string;
  where: string;
  generation: number;
  /** When it happened, epoch milliseconds */
  at: number;
  /** The error's message, cleaned by cleanMessage */
  message: string;
  /** Places in Fluent's own scripts, file:line:column, the innermost first */
  frames: string[];
  /** The learner's last actions before it: seconds before the fault and the counter it added, the latest last */
  trail: [number, string][];
  /** Sent with Report an issue, so the server keeps it beyond FAULT_REPORT_SAMPLES */
  reported?: boolean;
}

/** The phone's context a request names once for its reports */
export type FaultReportContext = Pick<UsageContext, 'release' | 'platform' | 'standalone' | 'interfaceLanguage'>;

/** POST /api/v1/fault-reports */
export interface FaultReportUpload {
  accountId: string;
  context: FaultReportContext;
  reports: FaultReport[];
}

/**
 * An error's message without anything that could be the learner's words or data: quoted text, addresses, links, long
 * codes and numbers are replaced by a mark, letters outside plain ASCII by "?", and the rest is cut to
 * FAULT_REPORT_MESSAGE characters. What is left is the browser's own wording, such as "Cannot read properties of
 * undefined (reading <text>)".
 */
export function cleanMessage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .slice(0, 1000)
    .replace(/[a-z][a-z\d+.-]*:\/\/\S*/gi, '<link>')
    .replace(/(["'`])(?:(?!\1)[^\n])*\1|“[^”\n]*”|‘[^’\n]*’|«[^»\n]*»/g, '<text>')
    .replace(/\S+@\S+/g, '<email>')
    .replace(/\b[\w-]{24,}\b/g, '<id>')
    .replace(/\d+/g, '#')
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FAULT_REPORT_MESSAGE);
}

/** Every place in Fluent's own scripts a stack names, file:line:column, innermost first; another site's are left out */
export function ownFrames(stack: unknown, origin: string, most = FAULT_REPORT_FRAMES): string[] {
  if (typeof stack !== 'string' || !stack) return [];
  const frames: string[] = [];
  for (const [, url, line, column] of stack.slice(0, 8000).matchAll(FRAME_RE)) {
    const file = ownScript(url!, origin);
    if (file) frames.push(`${file}:${line}:${column}`);
    if (frames.length === most) break;
  }
  return frames;
}

const PLACE_RE = /^[\w.-]{1,80}\.js:\d{1,7}:\d{1,7}$/;

/** The context a request names, each field kept only when it fits the usage statistics' own rules */
export function checkContext(raw: unknown): FaultReportContext {
  const { release, platform, standalone, interfaceLanguage } =
    sanitizeDay({ ...emptyDay('2000-01-01'), context: raw })?.context ?? {};
  return { release, platform, standalone, interfaceLanguage };
}

/**
 * A report received from a phone, or null when its fault does not fit the patterns of decision 0116 or its time is
 * outside [earliest, latest]. The message is cleaned again, and frames and actions that do not fit are dropped.
 */
export function checkReport(raw: unknown, earliest: number, latest: number): FaultReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!(FAULT_KINDS as readonly unknown[]).includes(r.kind)) return null;
  if (typeof r.name !== 'string' || (r.name !== '' && !FAULT_NAME_RE.test(r.name))) return null;
  if (typeof r.where !== 'string' || (r.where !== '' && !FAULT_WHERE_RE.test(r.where))) return null;
  if (typeof r.generation !== 'number' || !Number.isInteger(r.generation) || r.generation < 0 || r.generation > 1e9)
    return null;
  if (typeof r.at !== 'number' || !Number.isSafeInteger(r.at) || r.at < earliest || r.at > latest) return null;
  const frames = Array.isArray(r.frames)
    ? r.frames.filter((f): f is string => typeof f === 'string' && PLACE_RE.test(f)).slice(0, FAULT_REPORT_FRAMES)
    : [];
  const trail = Array.isArray(r.trail)
    ? r.trail
        .filter(
          (t): t is [number, string] =>
            Array.isArray(t) &&
            Number.isInteger(t[0]) &&
            t[0] >= 0 &&
            t[0] <= 86_400 &&
            typeof t[1] === 'string' &&
            COUNTER_RE.test(t[1])
        )
        .slice(-FAULT_REPORT_TRAIL)
        .map(([s, name]): [number, string] => [s, name])
    : [];
  return {
    kind: r.kind as FaultKind,
    name: r.name,
    where: r.where,
    generation: r.generation,
    at: r.at,
    message: cleanMessage(r.message),
    frames,
    trail,
    ...(r.reported === true ? { reported: true } : {})
  };
}
