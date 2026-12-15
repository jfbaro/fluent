/**
 * The Gmail links tried on real phones and computers before one is chosen for the code screen's button (decision
 * 0124). Staging shows them on a page of their own; production never does. Remove this file, the page and the
 * `mailTest` option when the owner has chosen.
 */

export interface GmailTestLink {
  /** A letter the owner reports results by */
  id: 'A' | 'B' | 'C' | 'D' | 'E';
  /** The form of the address, written the way it is read aloud */
  form: string;
  url: string;
}

const BASE = 'https://mail.google.com/mail/';

/** The five addresses for one learner and the sender of our emails. A to D are the owner's four; E is the form most often reported as working. */
export function gmailTestLinks(email: string, sender: string): GmailTestLink[] {
  const search = `#search/${encodeURIComponent(`from:${sender}`)}`;
  const account = encodeURIComponent(email.trim());
  return [
    { id: 'A', form: '/mail/u/0/#search/…', url: `${BASE}u/0/${search}` },
    { id: 'B', form: '/mail/#search/…', url: `${BASE}${search}` },
    { id: 'C', form: '/mail/u/?authuser=<email>#search/…', url: `${BASE}u/?authuser=${account}${search}` },
    { id: 'D', form: '/mail/ (plain inbox)', url: BASE },
    { id: 'E', form: '/mail/?authuser=<email>#search/…', url: `${BASE}?authuser=${account}${search}` }
  ];
}

export type TestResult = 'worked' | 'no-search' | 'error';

/** The report the owner copies back: one line a link, then where it was tried */
export function testReport(
  links: readonly GmailTestLink[],
  results: Readonly<Record<string, TestResult | undefined>>,
  where: { standalone: boolean; userAgent: string }
): string {
  const lines = links.map((l) => `${l.id} ${l.form}: ${results[l.id] ?? 'not tried'}`);
  return [...lines, `Installed app: ${where.standalone ? 'yes' : 'no'}`, where.userAgent].join('\n');
}
