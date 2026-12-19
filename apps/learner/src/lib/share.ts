/**
 * Share Fluent (docs/decisions/0044-share-fluent.md).
 *
 * Opens the phone's own share sheet with one line in the browser’s language and Fluent's address, so
 * the learner picks WhatsApp, Messages or any other app and one or several friends there. Where the phone has no
 * share sheet, the address is copied instead. Fluent's server takes no part: the phone hands the link to the app
 * the learner picks, and only daily counts of these taps are kept (usage statistics).
 */
import { sharePath } from '@fluent/shared/link-preview';
import { interfaceFor, type InterfaceLanguage } from './i18n/interface-language.ts';
import { shareMessages } from './i18n/strings.ts';
import { fluentOrigin } from './address.ts';
import { t } from './i18n/i18n.svelte.ts';
import { usage } from './usage/usage.ts';

/** Where the learner asked to share from */
export type ShareSource = 'settings' | 'invitation';
export type ShareOutcome = 'sent' | 'copied' | 'cancelled' | 'failed';

/** The parts of `navigator` that sharing uses, so tests can stand in for the phone */
export interface ShareTarget {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  clipboard?: Pick<Clipboard, 'writeText'>;
}

/** Fluent's address as the page names it (decision 0123), so a friend lands at the address Fluent is known by */
export function fluentAddress(language: InterfaceLanguage, origin = fluentOrigin()): string {
  return `${origin}${sharePath(language)}`;
}

/**
 * Hands the link to the phone: its share sheet when there is one, the clipboard otherwise. Call it straight from
 * a tap, before anything is awaited, because Safari opens the share sheet only from a tap.
 */
export async function sendLink(
  data: ShareData & { url: string },
  target: ShareTarget = navigator
): Promise<ShareOutcome> {
  if (target.share && (!target.canShare || target.canShare(data))) {
    try {
      await target.share(data);
      return 'sent';
    } catch (err) {
      // The learner closed the sheet. Any other refusal falls back to copying the address.
      if ((err as Error | undefined)?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    if (!target.clipboard) return 'failed';
    await target.clipboard.writeText(data.url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/**
 * Shares Fluent from a tap, counts the outcome, and tells the learner through `notify` when the address was copied
 * or could not be handed over (then it shows the address itself, to copy by hand).
 */
export async function shareFluent(source: ShareSource, notify: (message: string) => void): Promise<ShareOutcome> {
  const language = interfaceFor(navigator.languages?.length ? navigator.languages : [navigator.language || 'en']);
  const url = fluentAddress(language);
  usage.count(`share.${source}`);
  const outcome = await sendLink({ title: t('appName'), text: shareMessages[language], url });
  usage.count(`share.${outcome}`);
  if (outcome === 'copied') notify(t('linkCopied'));
  else if (outcome === 'failed') notify(t('shareFailed', { url }));
  return outcome;
}
