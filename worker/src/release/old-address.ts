/**
 * A site's old workers.dev address (decisions 0123, 0225 and 0500). Phones installed from it keep their study, their
 * service worker and their sign-in there, so it is turned off only once no browser has used it for a while. The
 * Worker notes the last UTC day a browser used it, and Admin › Releases shows how many quiet days that leaves.
 *
 *   browser at the old address ──▶ noteOldAddressUse ──(once a day per isolate)──▶ app_settings.oldAddressLastUse
 *   scheduled run ──▶ watchOldAddress: the first watched day when nothing is noted yet
 *   setup:cloudflare --old-address off ──▶ reads the same row, refuses before the quiet days are over
 *
 * Only what a browser sends counts: the service worker's own check of /sw.js, which every online launch makes, and
 * requests with fetch metadata (Sec-Fetch-Site). Scanners and link previews send neither, so they never hold the
 * address on. The admin pages do not count: the owner is not a phone left behind. Nothing about the person is kept.
 */
import { atOldAddress, oldAddressOf, OLD_ADDRESS_LAST_USE } from '@fluent/shared/old-address';
import type { OldAddressView } from '@fluent/shared/api';
import { utcDay } from '@fluent/shared/time';
import type { Env } from '../env.ts';
import { afterAnswer } from '../http.ts';
import { publicOrigin } from './learner-page.ts';

/** The day this isolate last noted a use: one write a day per isolate, whatever the traffic */
let notedDay = '';
/** Whether this isolate has made sure the watch has a first day */
let watching = false;

function fromBrowser(request: Request, path: string): boolean {
  return path === '/sw.js' || request.headers.has('Sec-Fetch-Site');
}

function forAdmin(path: string): boolean {
  return path === '/admin' || path.startsWith('/admin/') || path.startsWith('/api/v1/admin/');
}

/**
 * The later day wins, so a write that arrives late, or from an isolate whose day began earlier, never moves it back.
 * The watch only writes a first day where there is none.
 */
function keepDay(env: Env, day: string, now: number, by: 'worker' | 'watch') {
  const keep =
    by === 'watch'
      ? 'DO NOTHING'
      : 'DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by ' +
        'WHERE excluded.value > app_settings.value';
  return env.DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) ${keep}`
  )
    .bind(OLD_ADDRESS_LAST_USE, day, now, by)
    .run();
}

/** Notes, after the answer, that a browser used the site's old address today */
export function noteOldAddressUse(
  request: Request,
  env: Env,
  url: URL,
  ctx: Partial<Pick<ExecutionContext, 'waitUntil'>> | undefined,
  now = Date.now()
): void {
  // Most requests reach the site's own address: they cost one string check here
  if (!url.hostname.endsWith('.workers.dev') || !atOldAddress(url.origin, publicOrigin(env))) return;
  if (forAdmin(url.pathname) || !fromBrowser(request, url.pathname)) return;
  const day = utcDay(now);
  if (notedDay === day) return;
  notedDay = day;
  afterAnswer(
    ctx,
    keepDay(env, day, now, 'worker').catch((error: unknown) => {
      // The next request tries again
      notedDay = '';
      throw error;
    })
  );
}

/**
 * Gives the watch its first day on a site that has an old address, from the scheduled run: until a browser is noted,
 * the quiet days count from the day this Worker could first have seen one.
 */
export async function watchOldAddress(env: Env, now: number): Promise<void> {
  if (watching || !oldAddressOf(publicOrigin(env))) return;
  await keepDay(env, utcDay(now), now, 'watch');
  watching = true;
}

/** What Admin › Releases shows about the old address, or null for a site that never had one */
export async function oldAddressView(env: Env): Promise<OldAddressView | null> {
  const entry = oldAddressOf(publicOrigin(env));
  if (!entry) return null;
  const row = await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?')
    .bind(OLD_ADDRESS_LAST_USE)
    .first<{ value: string }>();
  const off = env.OLD_ADDRESS === 'off';
  const staging = entry.site === 'staging' ? ' --staging' : '';
  return {
    address: entry.old,
    off,
    lastUse: row?.value ?? null,
    quietDays: entry.quietDays,
    command: `npm run setup:cloudflare --${staging} --old-address ${off ? 'on' : 'off'}`
  };
}

/** For tests: a fresh isolate */
export function forgetOldAddressNotes(): void {
  notedDay = '';
  watching = false;
}
