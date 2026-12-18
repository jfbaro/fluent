import { mailLoad } from './mail.ts';
import type { Env } from './env.ts';

// Only sign-in and Admin need a fresh value on every request. Other paths have no launch-time dependency.
const recent = new WeakMap<Env, { active: boolean; until: number }>();
export async function currentLoad(env: Env, now = Date.now()) {
  const load = await mailLoad(env, now);
  recent.set(env, { active: load.active, until: now + 60_000 });
  return load;
}

export function backgroundLoad(env: Env, ctx: ExecutionContext) {
  const now = Date.now();
  const last = recent.get(env);
  if (last && last.until > now) return last.active;
  recent.set(env, { active: false, until: now + 5000 });
  ctx.waitUntil?.(currentLoad(env, now).catch(() => undefined));
  return last?.active ?? false;
}

export async function bulkPaused(env: Env) {
  const last = recent.get(env);
  if (last && last.until > Date.now()) return last.active;
  return (await currentLoad(env).catch(() => null))?.active ?? false;
}
