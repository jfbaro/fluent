/** The audit trail: who did what, when (audit_events). The admin lists the latest under its audit API. */
import type { Env } from '../env.ts';

/** Adds one event; `detail` is stored as JSON */
export async function recordEvent(env: Env, actor: string, action: string, detail: unknown): Promise<void> {
  await env.DB.prepare(`INSERT INTO audit_events (at, actor, action, detail) VALUES (?, ?, ?, ?)`)
    .bind(Date.now(), actor, action, JSON.stringify(detail))
    .run();
}
