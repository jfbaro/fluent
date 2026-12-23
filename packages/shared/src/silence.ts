/**
 * A download that stops arriving without failing is given up (decision 0592). The limit is on the silence and not on the
 * whole download, so a slow one that keeps arriving is never cut off.
 */
import { REQUEST_TIMEOUT_MS } from './api.ts';

/** When something last arrived for a download that someone waits for, in this page or service worker */
let waitedAt = 0;

/**
 * The fetch takes `signal`, and its answer is read through `read`: `AbortError` once the download has gone silent.
 *
 * `waited` says whether someone waits for this one, and may change while it is on its way. If nobody does, it may only
 * be behind the card on screen, and has four times `REQUEST_TIMEOUT_MS`. If someone does, it has one, counted from the
 * last arrival for any download that someone waits for: a slow connection brings them one behind another.
 */
export function whileHeard(waited = () => true): { signal: AbortSignal; read: (answer: Response) => Response } {
  const silence = new AbortController();
  let ownAt = performance.now();
  let timer = setTimeout(check, REQUEST_TIMEOUT_MS);
  function check() {
    const most = ownAt + 4 * REQUEST_TIMEOUT_MS;
    const until = waited() ? Math.min(most, Math.max(ownAt, waitedAt) + REQUEST_TIMEOUT_MS) : most;
    const left = until - performance.now();
    if (left > 0) timer = setTimeout(check, Math.min(left, REQUEST_TIMEOUT_MS));
    else silence.abort();
  }
  const heard = () => {
    ownAt = performance.now();
    if (waited()) waitedAt = ownAt;
  };
  return {
    signal: silence.signal,
    read(answer) {
      heard();
      const bytes = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
        transform(chunk, out) {
          heard();
          out.enqueue(chunk);
        },
        flush: () => clearTimeout(timer)
      });
      return new Response(answer.body?.pipeThrough(bytes), answer);
    }
  };
}
