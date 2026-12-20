/**
 * Who is signed in to the admin, and whether that session may use it: administrators signed in with Google, or with
 * an email code while the break-glass window is open (decisions 0022 and 0029).
 */
import { pause } from '@fluent/shared/time';
import type { GoogleHandoff, GoogleStart, MeResponse } from '@fluent/shared/api';
import { beginHandoff, clearHandoff, pendingHandoff } from '@fluent/shared/google-sign-in';
import { api, ApiFailure } from './api.ts';
import { errorMessage } from './errors.ts';
import { feedback, showError } from './feedback.svelte.ts';
import { currentScreen } from './screen.ts';

export const session = $state<{ me: MeResponse['user'] | null; access: boolean; checking: boolean }>({
  me: null,
  access: false,
  checking: true
});

/**
 * Says why a request failed; an expired session, or one the admin does not take, goes back to sign in. `reload` is
 * the screen's own load: it is offered as a Reload button when no answer came back or the server failed, where
 * loading again is the way to see what is true now (design audit D08). A refusal in words needs no button.
 */
export function fail(err: unknown, reload?: () => unknown): void {
  const known = err instanceof ApiFailure;
  if (known && err.status === 401) session.me = null;
  if (known && err.code === 'ADMIN_NEEDS_GOOGLE') session.access = false;
  // A section left while its request was out (R316): a read of it means nothing here, and its Reload would load a
  // section no longer on screen. A change it asked for still says what happened, if nothing else is shown.
  const left = known && err.screen !== currentScreen();
  if (left && (!err.change || feedback.error)) return;
  const unsettled = !known || err.status === 0 || err.status >= 500;
  showError(
    known ? err.message : 'Something went wrong. Reload the page and try again.',
    unsettled && !left ? reload : null
  );
}

/** Signed out, or an administrator whose session the admin does not take */
export function needsSignIn(): boolean {
  return !session.me || (session.me.role === 'admin' && !session.access);
}

/** Reads the session, and collects a Google sign-in this page started when the browser comes back from Google */
export async function startSession(): Promise<void> {
  try {
    const res = await api<MeResponse>('/api/v1/me');
    session.me = res.user;
    session.access = !!res.adminAccess;
  } catch {
    session.me = null;
    session.access = false;
  }
  if (needsSignIn()) {
    const user = await finishGoogle();
    if (user) {
      session.me = user;
      session.access = user.role === 'admin';
    }
  }
  session.checking = false;
}

/** Sign in with Google (decision 0022): leave for Google's account chooser; it sends the admin back here */
export async function startGoogle(): Promise<void> {
  const body: GoogleHandoff = { handoff: beginHandoff('admin'), returnTo: 'admin' };
  try {
    location.assign((await api<GoogleStart>('/api/v1/auth/google/start', { body, safeToRepeat: true })).url);
  } catch (err) {
    // Nothing to collect when the page comes back: an attempt left pending would fail with 410 on the next visit
    clearHandoff('admin');
    // The Worker answers 404 when this server has no Google client (a new staging, say)
    if (err instanceof ApiFailure && err.status === 404)
      throw new ApiFailure(404, 'GOOGLE_OFF', errorMessage(404, 'GOOGLE_OFF'));
    throw err;
  }
}

/** Collects the session of a Google sign-in this page started, back from Google */
/** How long the admin waits before asking again whether Google has answered */
const COLLECT_AGAIN_MS = 1500;

async function finishGoogle(): Promise<MeResponse['user'] | null> {
  const handoff = pendingHandoff('admin');
  if (!handoff) return null;
  history.replaceState(null, '', location.pathname + location.hash);
  for (let n = 0; n < 20; n++) {
    try {
      const res = await api<MeResponse | { pending: true }>('/api/v1/auth/google/collect', {
        body: { handoff },
        safeToRepeat: true
      });
      if (!('pending' in res)) {
        clearHandoff('admin');
        return res.user;
      }
    } catch (err) {
      clearHandoff('admin');
      fail(err);
      return null;
    }
    await pause(COLLECT_AGAIN_MS);
  }
  clearHandoff('admin');
  return null;
}

export async function signOut(): Promise<void> {
  await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
  session.me = null;
  session.access = false;
}
