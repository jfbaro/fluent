/** Why Listen cannot play, in the learner's words: on its screen when nothing can, or on the pass waiting for Play. */
import type { ListenLocale } from '@fluent/shared/release';
import { languageName, t } from '../i18n/i18n.svelte.ts';
import type { ProblemKind } from './listen-media.ts';

export interface Problem {
  kind: ProblemKind;
  language: ListenLocale | null;
}

export function problemText({ kind, language }: Problem): string {
  switch (kind) {
    case 'missing':
      return t('audioMissing', { language: languageName(language ?? 'en') });
    case 'offline':
      return t('audioOffline');
    case 'invalid':
      return t('audioInvalid');
    case 'storage':
      return t('audioStorage');
    default:
      return t('listFailed');
  }
}
