/** Decides outside the Worker, even when D1 is unavailable. Cache only two timestamps and a flag. */
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function probe(
  { WATCH_ORIGIN: origin, TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat },
  previous,
  now,
  get = fetch
) {
  if (!origin || !token || !chat) return;
  const url = new URL(origin);
  if (url.protocol !== 'https:' || origin !== url.origin) throw new Error('Use a secure site origin.');
  const checks = await Promise.allSettled(
    ['/', '/api/v1/health'].map(async (path) => {
      const response = await get(origin + path, { redirect: 'error', signal: AbortSignal.timeout(12000) });
      if (!response.ok) return false;
      return path === '/' ? (await response.text()).includes('<html') : (await response.json()).ok === true;
    })
  );
  const failures = checks.filter((r) => r.status !== 'fulfilled' || !r.value).length;
  const down = failures > 0;
  if (!down && !previous.down) return;
  if (down && now - previous.sent < 3_600_000) return;
  const state = { down, sent: down ? now : previous.sent, checked: now };
  const message = down ? 'Site check failed' : 'Back to normal';
  try {
    const result = await get(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat,
        text: `Fluent · ${message} · ${failures}\n${origin}/admin/#health`,
        link_preview_options: { is_disabled: true }
      })
    });
    if (!result.ok) throw new Error();
  } catch {
    throw new Error('Could not deliver the outside alert.');
  }
  return state;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const path = '.outside-health';
  const change = await probe(process.env, existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}, Date.now());
  if (change) {
    writeFileSync(path, JSON.stringify(change));
    appendFileSync(process.env.GITHUB_OUTPUT, 'changed=true\n');
  }
}
