/**
 * A download that stops arriving without failing is given up (decision 0592). The limit is on the silence and not on the
 * whole download, so a slow one that keeps arriving is never cut off.
 */
import { REQUEST_TIMEOUT_MS } from './api.ts';

/** When something last arrived for any download of this page or service worker, and for one that someone waits for */
let anyAt = 0;
let waitedAt = 0;

/**
 * The fetch takes `signal`, and its answer is read through `read`: `AbortError` after `REQUEST_TIMEOUT_MS` of silence.
 *
 * A weak connection sends the downloads one behind another, the ones someone waits for first (HTTP/3 priorities, 0073).
 * One that is only waiting for its place is not silent: what arrives for those ahead of it counts for it too. `waited`
 * says whether someone waits for this one, and may change while it is on its way.
 */
export function whileHeard(waited = () => true): { signal: AbortSignal; read: (answer: Response) => Response } {
  const silence = new AbortController();
  let ownAt = performance.now();
  let timer = setTimeout(check, REQUEST_TIMEOUT_MS);
  function check() {
    const left = Math.max(ownAt, waited() ? waitedAt : anyAt) + REQUEST_TIMEOUT_MS - performance.now();
    if (left > 0) timer = setTimeout(check, left);
    else silence.abort();
  }
  const heard = () => {
    ownAt = anyAt = performance.now();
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
