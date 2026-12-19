/** Only a local development Worker may receive the test traffic or a directly published build. */
export function localWorkerUrl(url) {
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):[0-9]+\/?$/.test(url ?? ''))
    throw new Error('This command is for a local Worker only. Use the checked deploy command for a site.');
  return new URL(url);
}

/** A request supplies only the path and query. The connection already has its destination. */
export function workerPath(target) {
  return target.startsWith('/') && !target.startsWith('//') && !/[\\#\s]/.test(target) ? target : null;
}
