/** Send an owner alert and never include the bot URL or the service response in errors. */
export async function sendTelegram(token, chat, message, get = fetch) {
  try {
    const result = await get(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat,
        text: message,
        link_preview_options: { is_disabled: true }
      })
    });
    if (!result.ok || (await result.json()).ok !== true) throw new Error();
  } catch {
    throw new Error('Could not deliver the outside alert.');
  }
}
