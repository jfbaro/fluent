/**
 * The button on the code screen that opens the learner's mailbox (decision 0124). It is shown only when the address is
 * on a well-known provider's own domain and the Worker emails codes; anything else shows no button, because a guessed
 * link that lands on the wrong page is worse than none. Everything here runs on the phone: the address is never sent
 * anywhere to find the provider.
 */

export type MailboxName = 'Gmail' | 'Outlook' | 'Yahoo Mail' | 'iCloud Mail' | 'Proton Mail';

export interface Mailbox {
  name: MailboxName;
  /** An https address: it opens the provider's web mail, which also works from an installed app on a phone */
  url: string;
}

/** The provider's own domains. Custom domains on Google Workspace or Microsoft 365 cannot be told apart, so they are left out. */
const DOMAINS: Record<MailboxName, readonly string[]> = {
  Gmail: ['gmail.com', 'googlemail.com'],
  Outlook: [
    'outlook.com',
    'outlook.com.br',
    'outlook.es',
    'outlook.fr',
    'hotmail.com',
    'hotmail.com.br',
    'hotmail.es',
    'hotmail.fr',
    'hotmail.it',
    'hotmail.de',
    'hotmail.co.uk',
    'live.com',
    'live.fr',
    'live.com.mx',
    'msn.com'
  ],
  'Yahoo Mail': ['yahoo.com', 'yahoo.com.br', 'yahoo.es', 'yahoo.fr', 'yahoo.co.uk', 'ymail.com', 'rocketmail.com'],
  'iCloud Mail': ['icloud.com', 'me.com', 'mac.com'],
  'Proton Mail': ['proton.me', 'protonmail.com', 'pm.me']
};

/** Only Gmail documents a link that searches by sender; the others open the inbox, where the newest email is first */
const INBOX: Record<Exclude<MailboxName, 'Gmail'>, string> = {
  Outlook: 'https://outlook.live.com/mail/',
  'Yahoo Mail': 'https://mail.yahoo.com/',
  'iCloud Mail': 'https://www.icloud.com/mail',
  'Proton Mail': 'https://mail.proton.me/'
};

const ADDRESS = /^[^\s@]+@([^\s@]+)$/;

/** The mailbox to open for this address, or null when the provider is not one we are sure of */
export function mailboxFor(email: string, sender: string | null | undefined): Mailbox | null {
  const domain = ADDRESS.exec(email.trim())?.[1]?.toLowerCase();
  if (!domain) return null;
  for (const name of Object.keys(DOMAINS) as MailboxName[]) {
    if (!DOMAINS[name].includes(domain)) continue;
    if (name !== 'Gmail') return { name, url: INBOX[name] };
    // The account in the path picks the right one for someone signed in to several; the search finds our email in any folder
    const from = sender && ADDRESS.test(sender) ? `from:${sender.trim()}` : '';
    const search = from ? `#search/${encodeURIComponent(`${from} in:anywhere`)}` : '';
    return { name, url: `https://mail.google.com/mail/u/${encodeURIComponent(email.trim())}/${search}` };
  }
  return null;
}
