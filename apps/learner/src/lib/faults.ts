/**
 * What a fault record may say about an error (decision 0116): its name, one word such as TypeError, and where it
 * happened in Fluent's own scripts as file:line:column. Never its message or stack, which can hold a note, an email or
 * an address (decision 0069). Shared by the page and the service worker, so it uses no DOM.
 */
import { FAULT_NAME_RE } from '@fluent/shared/usage';

/** The error's name when it is one word of letters, as every built-in error's is; '' for anything else */
export function faultName(err: unknown): string {
  try {
    const name = err !== null && typeof err === 'object' ? (err as { name?: unknown }).name : undefined;
    return typeof name === 'string' && FAULT_NAME_RE.test(name) ? name : '';
  } catch {
    return '';
  }
}

/** A frame's address and position, as Chrome ("at f (url:1:2)") and Safari ("f@url:1:2") both write them */
const FRAME_RE = /(https?:\/\/[^\s()@]+?):(\d{1,7}):(\d{1,7})(?=\)|\s|$)/g;

/**
 * The first place in Fluent's own scripts (the app's /assets/ files or /sw.js, on `origin`) that a stack names, as
 * "index-B1c2D3e4.js:1:2345"; a frame outside the shared vendor chunk wins, as it is closer to Fluent's own code.
 * '' when the stack names none: a browser extension, another site, or no stack at all.
 */
export function codePlace(stack: unknown, origin: string): string {
  if (typeof stack !== 'string' || !stack) return '';
  let vendor = '';
  for (const [, url, line, column] of stack.slice(0, 4000).matchAll(FRAME_RE)) {
    const file = ownScript(url!, origin);
    if (!file) continue;
    const place = `${file}:${line}:${column}`;
    if (!file.startsWith('vendor-')) return place;
    vendor ||= place;
  }
  return vendor;
}

/** The file name of one of Fluent's own scripts, or '' */
function ownScript(url: string, origin: string): string {
  if (!url.startsWith(`${origin}/`)) return '';
  const path = url.slice(origin.length).split(/[?#]/)[0]!;
  if (path === '/sw.js') return 'sw.js';
  const file = /^\/assets\/([\w.-]{1,80}\.js)$/.exec(path)?.[1];
  return file ?? '';
}

/** Where an uncaught error happened: its stack, else the place the browser gave for the error event */
export function eventPlace(
  event: { error?: unknown; filename?: string; lineno?: number; colno?: number },
  origin: string
): string {
  const fromStack = codePlace((event.error as { stack?: unknown } | null)?.stack, origin);
  if (fromStack || !event.filename) return fromStack;
  return codePlace(`${event.filename}:${event.lineno ?? 0}:${event.colno ?? 0}`, origin);
}

/** The kind of file a path is, for a download that failed: assets, content, releases or audio; '' for others */
export function fileKind(path: string): string {
  return /^\/(assets|content|releases|audio)\//.exec(path)?.[1] ?? '';
}

/** A media element's error as a fault name: MediaAborted, MediaNetwork, MediaDecode or MediaUnsupported */
export function mediaFault(error: { code?: number } | null | undefined): { name: string } {
  const names = ['', 'MediaAborted', 'MediaNetwork', 'MediaDecode', 'MediaUnsupported'];
  return { name: names[error?.code ?? 0] ?? '' };
}

/** A speech synthesis error code ("synthesis-failed") as a fault name ("SynthesisFailed") */
export function speechFault(code: string): { name: string } {
  return { name: code.replace(/(?:^|-)([a-z])/g, (_, c: string) => c.toUpperCase()) };
}
