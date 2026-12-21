import type { InterfaceLanguage } from '@fluent/shared/api';

/** From index.html at build time. The sender chooses an invitation’s language separately. */
export const ADMIN_LANGUAGE = (import.meta.env.ADMIN_LANGUAGE ?? 'en') as InterfaceLanguage;
