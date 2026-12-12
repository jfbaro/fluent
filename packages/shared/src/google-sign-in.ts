/**
 * The handoff secret of a Sign in with Google attempt (decision 0019). The app that taps "Continue with Google"
 * keeps it here while the person is at Google, and collects its session with it afterwards. It is kept in
 * localStorage, which survives the page being replaced by Google's and reloaded on the way back.
 */
export type GoogleApp = 'learner' | 'admin';

/** An attempt lives 10 minutes on the Worker (worker/src/google.ts) */
const ATTEMPT_MS = 10 * 60 * 1000;

const key = (app: GoogleApp) => `fluent.googleSignIn.${app}`;

/** Starts an attempt and returns its new secret */
export function beginHandoff(app: GoogleApp): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const handoff = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(key(app), JSON.stringify({ handoff, startedAt: Date.now() }));
  return handoff;
}

/** The secret of an attempt this app started in the last 10 minutes, if any */
export function pendingHandoff(app: GoogleApp): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key(app)) ?? 'null') as { handoff?: unknown; startedAt?: unknown };
    if (saved && typeof saved.handoff === 'string' && typeof saved.startedAt === 'number')
      return Date.now() - saved.startedAt < ATTEMPT_MS ? saved.handoff : null;
  } catch {
    // Storage unavailable or unreadable: there is no attempt to finish.
  }
  return null;
}

export function clearHandoff(app: GoogleApp): void {
  try {
    localStorage.removeItem(key(app));
  } catch {
    // Nothing to clear.
  }
}
