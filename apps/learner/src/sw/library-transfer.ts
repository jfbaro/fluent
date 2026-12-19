/** A browser may withhold the estimate. Cache Storage still has the final say. */
export function libraryFits(bytes: number, { quota, usage }: StorageEstimate): boolean {
  return !quota || usage === undefined || quota - usage >= bytes + Math.max(20_000_000, bytes / 10);
}

/** Only one group enters the shared priority queue. Stop admitting files as soon as a group fails (0303). */
export async function transfer<T>(
  files: T[],
  send: (group: T[]) => Promise<boolean>,
  now = Date.now
): Promise<boolean> {
  let size = 4;
  for (let at = 0; at < files.length;) {
    const start = now();
    if (!(await send(files.slice(at, at + size)))) return false;
    at += size;
    size = now() - start > 15000 ? Math.max(4, size / 2) : Math.min(64, size * 2);
  }
  return true;
}
