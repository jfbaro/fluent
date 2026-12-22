/** A retry of the same report uses the same key, even if the first confirmation was lost. */
import type { IssueDetails } from '@fluent/shared/api';
import { api } from '../api.ts';
import { pictureText } from './report-picture.ts';

export interface ReportContent {
  message: string;
  /** A JPEG data URL */
  picture?: string;
  /** The app and device, when the learner shares usage statistics */
  details?: IssueDetails;
}

export function reportSender(accountId: string) {
  let previous: { key: string; id: string } | undefined;
  return async (content: ReportContent) => {
    const message = content.message.trim();
    if (!message) throw new Error('Empty report');
    const picture = content.picture ? pictureText(content.picture) : undefined;
    // An edited message or another picture is another report; a retry of the same one keeps its key.
    const key = `${message}\n${picture ?? ''}`;
    if (previous?.key !== key) previous = { key, id: crypto.randomUUID() };
    const body = { id: previous.id, accountId, message, picture, details: content.details };
    const result = await api<{ accepted: boolean }>('/api/v1/issue-reports', { body });
    if (result.accepted !== true) throw new Error('Unconfirmed report');
  };
}
