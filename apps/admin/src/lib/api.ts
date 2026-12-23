/**
 * Same-origin JSON calls from the admin to the Worker, given up after `REQUEST_TIMEOUT_MS`, the files of the published
 * release, and a failure that names its cause.
 */
import { REQUEST_TIMEOUT_MS } from '@fluent/shared/api';
import { whileHeard } from '@fluent/shared/silence';
import { errorMessage, unansweredCode } from './errors.ts';

/** A change can finish on the server after Sign out. Its reply belongs to the previous workspace. */
let workspace = 0;

export function discardPendingReplies(): void {
  workspace++;
}

export class PreviousWorkspace extends Error {}

/** A request that failed. `change` says it asked the server to change something. */
export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly change = false
  ) {
    super(message);
  }
}

/** A request with no answer, or with one that stopped half way */
function unanswered(change = false): ApiFailure {
  const code = unansweredCode(change, navigator.onLine);
  return new ApiFailure(0, code, errorMessage(0, code), change);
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
  const change = method !== 'GET' && !init.safeToRepeat;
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
  if (!res || !data) throw unanswered(change);
  if (!res.ok) {
    const code = data.error ?? 'HTTP';
    throw new ApiFailure(res.status, code, errorMessage(res.status, code, data.message), change);
  }
  return data;
}

/** The text of a file of the published release. A slow connection that keeps sending gets to the end of it (0592). */
export async function readFile(url: string): Promise<string> {
  try {
    const { signal, read } = whileHeard();
    const res = await fetch(url, { credentials: 'same-origin', signal });
    if (!res.ok) throw new ApiFailure(res.status, 'HTTP', errorMessage(res.status, 'HTTP'));
    return await read(res).text();
  } catch (err) {
    throw err instanceof ApiFailure ? err : unanswered();
  }
}
