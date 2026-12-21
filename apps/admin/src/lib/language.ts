/// <reference types="vite/client" />

/** Admin speaks the language of its document. Each invitation can use its own language (0229). */
import type { InterfaceLanguage } from '@fluent/shared/api';

// Node also reads the section names when Playwright lists the journeys, outside a Vite build.
export const ADMIN_LANGUAGE = (import.meta.env?.ADMIN_LANGUAGE ?? 'en') as InterfaceLanguage;
