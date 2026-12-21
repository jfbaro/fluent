/**
 * High load (decisions 0154 and 0241): whether the mail queue reports high load, kept briefly per site, so the
 * Worker slows resends and pauses background downloads.
 */
import { mailLoad } from '../mail/mail.ts';
import type { Env } from '../env.ts';
import { afterAnswer } from '../http.ts';

// The Worker can wrap the same site's bindings in a fresh environment for each request.
// Only sign-in and Admin need a fresh value. Other paths have no launch-time dependency.
const recent = new WeakMap<object, { active: boolean; until: number }>();
export async function currentLoad(env: Env, now = Date.now()) {
  const load = await mailLoad(env, now);
  recent.set(env.LEARNERS ?? env, { active: load.active, until: now + 60_000 });
  return load;
}

export function backgroundLoad(env: Env, ctx: ExecutionContext) {
  const now = Date.now();
  const last = recent.get(env.LEARNERS ?? env);
  if (last && last.until > now) return last.active;
  recent.set(env.LEARNERS ?? env, { active: false, until: now + 5000 });
  afterAnswer(ctx, currentLoad(env, now));
  return last?.active ?? false;
}

export async function bulkPaused(env: Env) {
  const last = recent.get(env.LEARNERS ?? env);
  if (last && last.until > Date.now()) return last.active;
  return (await currentLoad(env).catch(() => null))?.active ?? false;
}
