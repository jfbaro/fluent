/**
 * Support the creator (docs/decisions/0013-support-the-creator.md).
 *
 * A quiet line at the very bottom of Settings opens a short note with Ko-fi and, optionally, a Pix key.
 * It never appears while studying. The line stays hidden until at least one destination is filled in.
 * Ko-fi opens in the browser, so no third-party script or frame ever runs inside the app.
 */
export interface SupportConfig {
  /** Name shown in the note */
  creator: string;
  /** Ko-fi page name: the part after ko-fi.com/ */
  kofi: string;
  /** Pix key (Brazil), shown with a Copy button */
  pixKey: string;
}

export const SUPPORT: SupportConfig = {
  creator: 'Jean',
  kofi: 'jfbaro',
  pixKey: '022ca4df-05c7-4c2f-b966-a28cd1f8b24b'
};

const KOFI_NAME = /^[A-Za-z0-9_]{2,40}$/;

/** Where a learner can leave a tip, or null when nothing is configured */
export function supportDestinations(
  config: SupportConfig = SUPPORT
): { kofiUrl: string | null; pixKey: string | null } | null {
  const kofiUrl = KOFI_NAME.test(config.kofi) ? `https://ko-fi.com/${config.kofi}` : null;
  const pixKey = config.pixKey.trim() || null;
  return kofiUrl || pixKey ? { kofiUrl, pixKey } : null;
}
