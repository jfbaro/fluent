/**
 * Durable receipts written together (decision 0350). Each receipt is on disk before its promise resolves, but the
 * receipts that arrive while one write is under way share the next write. On an iPhone each IndexedDB transaction
 * waits for the one before it, so one transaction per file held the whole library download to that pace.
 */
export function groupedWriter<T>(write: (batch: T[]) => Promise<void>): (item: T) => Promise<void> {
  let waiting: T[] = [];
  let last: Promise<void> = Promise.resolve();
  let next: Promise<void> | null = null;
  return (item) => {
    waiting.push(item);
    if (!next) {
      next = last.then(() => {
        const batch = waiting;
        waiting = [];
        next = null;
        return write(batch);
      });
      last = next.catch(() => undefined);
    }
    return next;
  };
}
