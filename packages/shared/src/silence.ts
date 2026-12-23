/**
 * A download that stops arriving without failing is given up (decision 0592). The limit is on the silence and not on the
 * whole download, so a slow one that keeps arriving is never cut off.
 */
import { REQUEST_TIMEOUT_MS } from './api.ts';

/** The fetch takes `signal`, and its answer is read through `read`: `AbortError` after `REQUEST_TIMEOUT_MS` without a byte */
export function whileHeard(): { signal: AbortSignal; read: (answer: Response) => Response } {
  const silence = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => silence.abort(), REQUEST_TIMEOUT_MS);
  };
  heard();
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
