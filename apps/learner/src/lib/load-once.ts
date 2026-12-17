/**
 * A screen's code, loaded when first needed and then kept: every call gives the same promise, so a screen drawn again
 * for the same route keeps its state (what the learner typed) instead of loading and starting over. A load that fails
 * is forgotten, so the next call tries again.
 */
export function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined;
  return () =>
    (loading ??= load().catch((err: unknown) => {
      loading = undefined;
      throw err;
    }));
}
