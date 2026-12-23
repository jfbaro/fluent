/**
 * Same-origin JSON calls from the admin to the Worker, given up after `REQUEST_TIMEOUT_MS`, the files of the published
 * release, and a failure that names its cause.
 */
import { REQUEST_TIMEOUT_MS } from '@fluent/shared/api';
import { errorMessage, unansweredCode } from './errors.ts';
import { currentScreen } from './screen.ts';

/** A change can finish on the server after Sign out. Its reply belongs to the previous workspace. */
let workspace = 0;

export function discardPendingReplies(): void {
  workspace++;
}

export class PreviousWorkspace extends Error {}

/**
 * A request that failed. `screen` is the section on screen when it was sent (`currentScreen()`), and `change` says
 * it asked the server to change something.
 */
export class ApiFailure extends Error {
  readonly screen: number;
  readonly change: boolean;
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    { screen = currentScreen(), change = false } = {}
  ) {
    super(message);
    this.screen = screen;
    this.change = change;
  }
}

/** A request with no answer, or with one that stopped half way */
function unanswered(asked: { screen: number; change: boolean }): ApiFailure {
  const code = unansweredCode(asked.change, navigator.onLine);
  return new ApiFailure(0, code, errorMessage(0, code), asked);
}

/**
 * One request to the Worker. `safeToRepeat` marks a request that changes nothing worth checking before it is sent
 * again, such as asking for a sign-in code; any other request that is not a GET is a change.
 */
export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; safeToRepeat?: boolean } = {}
): Promise<T> {
  const method = init.method ?? (init.body !== undefined ? 'POST' : 'GET');
  const asked = { screen: currentScreen(), change: method !== 'GET' && !init.safeToRepeat };
  const startedIn = workspace;
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  }).catch(() => null);
  // An answer that stopped half way is no answer, and a change it was about is not known to be done.
  const data = (await res?.json().catch(() => (res.ok ? null : {}))) as
    (T & { error?: string; message?: string }) | null;
  if (startedIn !== workspace) throw new PreviousWorkspace();
  if (!res || !data) throw unanswered(asked);
  if (!res.ok) {
    const code = data.error ?? 'HTTP';
    throw new ApiFailure(res.status, code, errorMessage(res.status, code, data.message), asked);
  }
  return data;
}

/**
 * The text of a file of the published release. It is given up after `REQUEST_TIMEOUT_MS` without a byte, not in all: the
 * catalog is large, and a slow connection that keeps sending gets to the end of it.
 */
export async function readFile(url: string): Promise<string> {
  const asked = { screen: currentScreen(), change: false };
  const silence = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => silence.abort(), REQUEST_TIMEOUT_MS);
  };
  heard();
  try {
    const res = await fetch(url, { credentials: 'same-origin', signal: silence.signal });
    if (!res.ok) throw new ApiFailure(res.status, 'HTTP', errorMessage(res.status, 'HTTP'), asked);
    const bytes = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, out) {
        heard();
        out.enqueue(chunk);
      }
    });
    return await new Response(res.body?.pipeThrough(bytes)).text();
  } catch (err) {
    throw err instanceof ApiFailure ? err : unanswered(asked);
  } finally {
    clearTimeout(timer);
  }
}
