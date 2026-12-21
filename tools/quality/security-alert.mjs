/** Optional fast owner channel. Never interpolate untrusted job output, findings or addresses into messages. */
import { pathToFileURL } from 'node:url';
import { sendTelegram } from './telegram.mjs';

export async function notifyOwner(env, get = fetch) {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chat, GITHUB_RUN_ID: id } = env;
  if (
    env.GITHUB_REPOSITORY !== 'jfbaro/fluent' ||
    env.GITHUB_REF !== 'refs/heads/main' ||
    !['workflow_dispatch', 'schedule'].includes(env.GITHUB_EVENT_NAME) ||
    !/^\d+$/.test(id)
  )
    throw Error('Owner alerts require a trusted main run.');
  if (!token && !chat) {
    console.warn('::warning::Telegram is off. See the failed run in GitHub Actions.');
    return;
  }
  if (!token || !chat) throw Error('Incomplete Telegram setup.');
  await sendTelegram(
    token,
    chat,
    'Fluent · A verificação de segurança falhou ou ficou incompleta.\nhttps://github.com/jfbaro/fluent/actions/runs/' +
      id,
    get
  );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await notifyOwner(process.env);
