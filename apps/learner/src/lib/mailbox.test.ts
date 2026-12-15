import { describe, expect, it } from 'vitest';
import { mailboxFor } from './mailbox.ts';

describe('the mailbox to open for a sign-in address', () => {
  it('opens Gmail’s plain inbox, with no account or search in the link, which showed "Temporary Error (404)" in Chrome on an iPhone (R135)', () => {
    for (const email of ['jean@gmail.com', 'Jean@GoogleMail.com']) {
      const mailbox = mailboxFor(email);
      expect(mailbox, email).toEqual({ name: 'Gmail', url: 'https://mail.google.com/mail/' });
      expect(mailbox!.url).not.toMatch(/[@#%?]|\/u\//);
    }
  });

  it('opens the web inbox of the other big providers', () => {
    expect(mailboxFor('a@outlook.com')).toEqual({ name: 'Outlook', url: 'https://outlook.live.com/mail/' });
    expect(mailboxFor('a@hotmail.com.br')?.name).toBe('Outlook');
    expect(mailboxFor('a@live.com')?.name).toBe('Outlook');
    expect(mailboxFor('a@yahoo.com.br')).toEqual({ name: 'Yahoo Mail', url: 'https://mail.yahoo.com/' });
    expect(mailboxFor('a@icloud.com')).toEqual({ name: 'iCloud Mail', url: 'https://www.icloud.com/mail' });
    expect(mailboxFor('a@me.com')?.name).toBe('iCloud Mail');
    expect(mailboxFor('a@proton.me')).toEqual({ name: 'Proton Mail', url: 'https://mail.proton.me/' });
  });

  it('shows nothing for a provider it is not sure of, a look-alike domain or something that is not an address', () => {
    for (const email of [
      'a@company.com',
      'a@gmail.com.evil.example',
      'a@mail.gmail.com',
      'a@notgmail.com',
      'gmail.com',
      '',
      'a@'
    ])
      expect(mailboxFor(email), email).toBeNull();
  });
});
