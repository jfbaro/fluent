/** Same-origin JSON calls to the Worker. Never used on the study critical path. */
import type { ApiError } from '@fluent/shared/api';
import { REQUEST_TIMEOUT_MS } from '@fluent/shared/api';
import { connection } from './platform/connection.ts';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Seconds until a refused request may be repeated */
    readonly retryAfter?: number
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; timeoutMs?: number; keepalive?: boolean } = {}
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? REQUEST_TIMEOUT_MS);
  const heard = connection.asking();
  try {
    const res = await fetch(path, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      credentials: 'same-origin',
      headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
      body: init.body ? JSON.stringify(init.body) : undefined,
      // Finishes even when the page goes away, for a body of at most 64 KiB in flight (progress sync on hide)
      keepalive: init.keepalive,
      signal: controller.signal
    });
    heard(true);
    const data = (await res.json().catch(() => ({}))) as T & Partial<ApiError>;
    if (!res.ok)
      throw new ApiFailure(
        res.status,
        data.error ?? 'HTTP_ERROR',
        data.message ?? `HTTP ${res.status}`,
        data.retryAfter
      );
    return data;
  } catch (err) {
    if (err instanceof ApiFailure) throw err;
    heard(false);
    throw new ApiFailure(0, 'NETWORK', err instanceof Error ? err.message : 'network error');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Whether the server can be reached, for something the learner asks for. While the browser says offline, which it can
 * say by mistake, the server is asked (0594); with no connection that fails at once.
 */
export async function connected(): Promise<boolean> {
  if (!connection.online) await api('/api/v1/auth/options', { timeoutMs: 8000 }).catch(() => undefined);
  return connection.online;
}
