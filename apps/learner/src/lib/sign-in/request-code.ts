/** Asks the Worker to email a sign-in code: the first one, and each Resend */
import type { CodeRequest } from '@fluent/shared/api';
import { ApiFailure, api, connected } from '../api.ts';
import { uiLanguage } from '../i18n/i18n.svelte.ts';
import { app } from '../app.svelte.ts';

/** `check` is the screen's human check, which gives a token for one request */
export async function requestCode(
  email: string,
  check: { token(): Promise<string | null | undefined> } | undefined
): Promise<void> {
  // Before the human check, which without a connection would wait half a minute for its token
  if (!(await connected())) throw new ApiFailure(0, 'NETWORK', 'no connection');
  const options = app.signInOptions ?? (await app.loadSignInOptions());
  const humanCheck = options?.humanCheck ? await check?.token() : undefined;
  if (humanCheck === null) throw new ApiFailure(403, 'HUMAN_CHECK_FAILED', 'no token');
  // The email is written in the language this screen is showing.
  const body: CodeRequest = {
    email,
    invitation: app.invitation || undefined,
    language: uiLanguage(),
    ...(humanCheck ? { humanCheck } : {})
  };
  try {
    const sent = await api<{ highLoad?: boolean; waitSeconds?: number }>('/api/v1/auth/request', { body });
    app.codeWait = sent.waitSeconds ?? 0;
    if (app.signInOptions) app.signInOptions.highLoad = !!sent.highLoad;
  } catch (err) {
    // BROWSER_LIMIT is about new addresses only: resending to an address already in use is still allowed.
    if (err instanceof ApiFailure && err.status === 429 && err.code !== 'BROWSER_LIMIT')
      app.codeRefused = { email, until: Date.now() + (err.retryAfter ?? 60) * 1000 };
    throw err;
  }
  app.pendingEmail = email;
  app.codeSentAt = Date.now();
}
