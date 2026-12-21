/**
 * The button on the code screen that opens the learner's mail app on an Android phone (decision 0492). It never opens
 * a website: the link is an Android intent that Chrome and the browsers built on it hand to the app. When the app is
 * missing, Chrome sends the learner to its page in the Play Store, which is accepted. Anything that is not one of the
 * main providers' own domains, and every browser that is not on Android, shows no button, because a guessed app is worse
 * than none. Everything here runs on the phone: the address is never sent anywhere to find the provider.
 */
import { homeScreenPath } from './platform.ts';

export type MailAppName = 'Gmail' | 'Outlook' | 'Yahoo Mail' | 'Proton Mail';

export interface MailApp {
  name: MailAppName;
  /** An `intent:` address: it must be followed by the learner's own tap, which the browser requires */
  href: string;
}

interface Provider {
  /** The provider's own domains. Custom domains on Google Workspace or Microsoft 365 cannot be told apart */
  domains: readonly string[];
  /** The app's Play Store id, which also tells the browser where to send a learner who does not have it */
  package: string;
  /** The app's own link scheme and, where it needs one, the place after it */
  scheme: string;
  host?: string;
}

/** One line per app: this is what to change if a real Android phone shows that an app takes another link */
const PROVIDERS: Record<MailAppName, Provider> = {
  Gmail: {
    domains: ['gmail.com', 'googlemail.com'],
    package: 'com.google.android.gm',
    scheme: 'googlegmail'
  },
  Outlook: {
    domains: [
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
    package: 'com.microsoft.office.outlook',
    scheme: 'ms-outlook',
    host: 'emails'
  },
  'Yahoo Mail': {
    domains: ['yahoo.com', 'yahoo.com.br', 'yahoo.es', 'yahoo.fr', 'yahoo.co.uk', 'ymail.com', 'rocketmail.com'],
    package: 'com.yahoo.mobile.client.android.mail',
    scheme: 'ymail'
  },
  'Proton Mail': {
    domains: ['proton.me', 'protonmail.com', 'pm.me'],
    package: 'ch.protonmail.android',
    scheme: 'protonmail'
  }
};

const ADDRESS = /^[^\s@]+@([^\s@]+)$/;

/**
 * The mail app to open for this address on this browser, or null: not Android, a page inside another app (which
 * cannot hand a link to one), iCloud and every provider we are not sure of. iCloud has no Android app.
 */
export function mailAppFor(email: string, ua: string = navigator.userAgent): MailApp | null {
  if (!/Android/.test(ua) || homeScreenPath(ua) === 'android-in-app') return null;
  const domain = ADDRESS.exec(email.trim())?.[1]?.toLowerCase();
  if (!domain) return null;
  for (const name of Object.keys(PROVIDERS) as MailAppName[]) {
    const provider = PROVIDERS[name];
    if (!provider.domains.includes(domain)) continue;
    return {
      name,
      href: `intent://${provider.host ?? ''}#Intent;scheme=${provider.scheme};package=${provider.package};end`
    };
  }
  return null;
}
