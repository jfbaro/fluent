/**
 * Who is signed in to the admin, and whether that session may use it: administrators signed in with Google, with a
 * passkey made for the admin, or with an email code while the break-glass window is open (0022, 0029 and 0535).
 */
import { onDestroy } from 'svelte';
import { pause } from '@fluent/shared/time';
import type { GoogleHandoff, GoogleStart, MeResponse, SignInOptions } from '@fluent/shared/api';
import { beginHandoff, clearHandoff, pendingHandoff } from '@fluent/shared/google-sign-in';
import { passkeysWork } from '@fluent/shared/passkey';
import { api, ApiFailure, discardPendingReplies, PreviousWorkspace } from './api.ts';
import { errorMessage } from './errors.ts';
import { clearError, feedback, showError } from './feedback.svelte.ts';

type SessionStep = 'checking' | 'checkFailed' | 'signingOut' | 'signOutFailed';

export const session = $state<{ me: MeResponse['user'] | null; access: boolean; step: SessionStep | null }>({
  me: null,
  access: false,
  step: 'checking'
});

/** Do not carry an address, a confirmation or a Reload action across accounts. */
function leaveWorkspace(): void {
  discardPendingReplies();
  session.me = null;
  session.access = false;
  feedback.notice = '';
  clearError();
}

/** Says why a section's request failed. `reload` is its own load, offered as a Reload button. */
export type Fail = (err: unknown, reload?: () => unknown) => void;

/**
 * Makes `fail` for the section that is opening. Once the section is left, a read of it means nothing on screen and its
 * Reload would load a section that is gone, however late the read was sent (R316, R599). A change it asked for still
 * says what happened, if nothing else is shown.
 */
export function sectionFail(): Fail {
  let open = true;
  onDestroy(() => (open = false));
  return (err, reload) => fail(err, reload, open);
}

/**
 * Says why a request failed; an expired session, or one the admin does not take, goes back to sign in. Reload is
 * offered when no answer came back or the server failed, where loading again is the way to see what is true now
 * (design audit D08). A refusal in words needs no button.
 */
function fail(err: unknown, reload?: () => unknown, open = true): void {
  if (err instanceof PreviousWorkspace) return;
  const known = err instanceof ApiFailure;
  if (known && err.status === 401) leaveWorkspace();
  if (known && err.code === 'ADMIN_NEEDS_GOOGLE') session.access = false;
  if (!open && (!known || !err.change || feedback.error)) return;
  const unsettled = !known || err.status === 0 || err.status >= 500;
  showError(
    known ? err.message : 'Something went wrong. Reload the page and try again.',
    unsettled && open ? reload : null
  );
}

/** Signed out, or an administrator whose session the admin does not take */
export function needsSignIn(): boolean {
  return !session.me || (session.me.role === 'admin' && !session.access);
}

/** Reads the session, and collects a Google sign-in this page started when the browser comes back from Google */
export async function startSession(): Promise<void> {
  leaveWorkspace();
  session.step = 'checking';
  let signedOut = false;
  try {
    const { user, adminAccess } = await api<MeResponse>('/api/v1/me');
    if (
      user?.id &&
      user.email &&
      (user.role === 'learner' || (user.role === 'admin' && typeof adminAccess === 'boolean'))
    ) {
      session.me = user;
      session.access = adminAccess === true;
    }
  } catch (err) {
    signedOut = err instanceof ApiFailure && err.status === 401 && err.code === 'SIGNED_OUT';
  }
  if (needsSignIn()) {
    const user = await finishGoogle();
    if (user) {
      session.me = user;
      session.access = user.role === 'admin';
    }
  }
  session.step = session.me || signedOut ? null : 'checkFailed';
}

/** Whether this site and this browser take passkeys: not at an address without a name, nor in an older browser */
export async function passkeysHere(): Promise<boolean> {
  if (!(await passkeysWork())) return false;
  const options = await api<SignInOptions>('/api/v1/auth/options').catch(() => null);
  return !!options?.passkeys;
}

const SECTION = 'fluent.admin.section';

/** The section left for Google's page, whose way back names none. Read once. */
export function takeSection(): string {
  try {
    const hash = sessionStorage.getItem(SECTION) ?? '';
    sessionStorage.removeItem(SECTION);
    return hash;
  } catch {
    return '';
  }
}

function keepSection(): void {
  try {
    sessionStorage.setItem(SECTION, location.hash);
  } catch {
    // The way back opens the first section
  }
}

/** Sign in with Google (decision 0022): leave for Google's account chooser; it sends the admin back here */
export async function startGoogle(): Promise<void> {
  const body: GoogleHandoff = { handoff: beginHandoff('admin'), returnTo: 'admin' };
  try {
    keepSection();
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

/** How long the admin waits before asking again whether Google has answered */
const COLLECT_AGAIN_MS = 1500;

/** Collects the session of a Google sign-in this page started, back from Google */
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
  leaveWorkspace();
  session.step = 'signingOut';
  // Repeating this request is safe even if the first answer was lost after the session ended.
  const result = await api<{ signedOut: boolean }>('/api/v1/auth/logout', { method: 'POST' }).catch(() => null);
  session.step = result?.signedOut === true ? null : 'signOutFailed';
}
