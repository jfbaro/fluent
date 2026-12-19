/**
 * Alert state in D1 settings, read and changed with a compare-and-swap so the two crons and the owner's phone
 * never overwrite each other.
 */
import type { Env } from '../env.ts';

type Setting = 'alertDevices' | 'alertState' | 'alertSamples';

export async function readSetting<T>(env: Env, key: Setting, empty: T): Promise<T> {
  const row = await env.DB.prepare('SELECT value FROM app_settings WHERE key=?').bind(key).first<{ value: string }>();
  return row ? JSON.parse(row.value) : empty;
}

/** Claim before sending. If the other cron or a device changed this value, decide again. */
export async function changeSetting<T, R>(env: Env, key: Setting, empty: T, apply: (value: T) => R): Promise<R> {
  for (let i = 0; i < 5; i++) {
    const row = await env.DB.prepare(
      "SELECT value FROM app_settings WHERE key IN ('alertDevices','alertState','alertSamples') AND key=?"
    )
      .bind(key)
      .first<{ value: string }>();
    const value: T = JSON.parse(row?.value ?? JSON.stringify(empty));
    const result = apply(value);
    const next = JSON.stringify(value);
    if (next === (row?.value ?? JSON.stringify(empty))) return result;
    const written = await env.DB.prepare(
      `INSERT INTO app_settings(key,value,updated_at) VALUES (?1,?2,?3)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at WHERE app_settings.value=?4`
    )
      .bind(key, next, Date.now(), row?.value ?? null)
      .run();
    if (written.meta.changes) return result;
  }
  throw new Error('Concurrent alert changes');
}
