/** A retry of the same message uses the same key, even if the first confirmation was lost. */
import { api } from '../api.ts';

export function reportSender(accountId: string) {
  let previous: { id: string; accountId: string; message: string } | undefined;
  return async (text: string) => {
    const message = text.trim();
    if (!message) throw new Error('Empty report');
    if (previous?.message !== message) previous = { id: crypto.randomUUID(), accountId, message };
    const result = await api<{ accepted: boolean }>('/api/v1/issue-reports', { body: previous });
    if (result.accepted !== true) throw new Error('Unconfirmed report');
  };
}
