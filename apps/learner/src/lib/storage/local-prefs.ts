/**
 * The preferences kept outside the account's database: the look, read before the first paint, and a choice that waits
 * until the database has it (settings.svelte.ts). Named here so an account that starts as new (decision 0402) leaves no
 * old choice behind.
 */
import type { UserDb } from './db.ts';

export const APPEARANCE_KEY = 'fluent.appearance';

export const pendingPrefsKey = (db: UserDb): string => `fluent.prefs.pending.${db.db.name}`;
