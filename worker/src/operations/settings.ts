/**
 * The owner's choices that a learner's ordinary day depends on (decision 0571): read together, and kept for a minute by
 * each copy of the Worker, so a day of study does not ask D1 for them again and again. Where a choice must hold at
 * once, as who may sign up, the code that enforces it still reads D1 itself.
 */
import type { SignUpChoice } from '@fluent/shared/api';
import type { InvitationRules } from '@fluent/shared/invitations';
import type { Env } from '../env.ts';

export interface OwnerSettings {
  signUp: SignUpChoice;
  invitationRules: InvitationRules;
  /** Whether phones send the details of a fault (decision 0116): on unless switched off in the admin */
  diagnostics: boolean;
}

export function signUpChoice(value: string | undefined): SignUpChoice {
  // Before decision 0045 the admin could also choose 'invite', which turned new people away exactly like 'paused'.
  return value === 'invitations' ? 'invitations' : value === 'paused' || value === 'invite' ? 'paused' : 'open';
}

const KEPT_MS = 60_000;
// By site, as the high load is (high-load.ts): the Worker can wrap one site's bindings in a new object each request.
const kept = new WeakMap<object, { settings: OwnerSettings; until: number }>();
const siteOf = (env: Env) => env.LEARNERS ?? env;

/** As they are in D1 now, for the admin */
export async function currentSettings(env: Env): Promise<OwnerSettings> {
  const { results } = await env.DB.prepare(
    `SELECT key,value FROM app_settings WHERE key IN ('signUp','invitationRules','diagnostics')`
  ).all<{ key: string; value: string }>();
  const values = Object.fromEntries(results.map((r) => [r.key, r.value]));
  return {
    signUp: signUpChoice(values.signUp),
    invitationRules: JSON.parse(values.invitationRules!) as InvitationRules,
    diagnostics: values.diagnostics !== 'off'
  };
}

/** As they were at most a minute ago, for learners */
export async function recentSettings(env: Env): Promise<OwnerSettings> {
  const last = kept.get(siteOf(env));
  if (last && last.until > Date.now()) return last.settings;
  const settings = await currentSettings(env);
  kept.set(siteOf(env), { settings, until: Date.now() + KEPT_MS });
  return settings;
}

/** After the admin changes one: this copy of the Worker reads them again, and the others do within the minute. */
export function settingsChanged(env: Env): void {
  kept.delete(siteOf(env));
}
