/**
 * Same-origin JSON calls from the admin to the Worker, given up after `REQUEST_TIMEOUT_MS`, and a failure that
 * names its cause.
 */
import { REQUEST_TIMEOUT_MS } from '@fluent/shared/api';
import { errorMessage, unansweredCode } from './errors.ts';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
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
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch {
    const code = unansweredCode(method !== 'GET' && !init.safeToRepeat, navigator.onLine);
    throw new ApiFailure(0, code, errorMessage(0, code));
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!res.ok) {
    const code = data.error ?? 'HTTP';
    throw new ApiFailure(res.status, code, errorMessage(res.status, code, data.message));
  }
  return data;
}
