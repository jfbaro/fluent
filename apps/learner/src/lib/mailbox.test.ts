import { describe, expect, it } from 'vitest';
import { mailboxFor } from './mailbox.ts';

const SENDER = 'auth@fluent.barolab.dev';

describe('the mailbox to open for a sign-in address', () => {
  it('opens Gmail on the right account, searching for our sender in every folder', () => {
    expect(mailboxFor('jean@gmail.com', SENDER)).toEqual({
      name: 'Gmail',
      url: 'https://mail.google.com/mail/u/jean%40gmail.com/#search/from%3Aauth%40fluent.barolab.dev%20in%3Aanywhere'
    });
    expect(mailboxFor('Jean@GoogleMail.com', SENDER)?.name).toBe('Gmail');
  });

  it('opens plain Gmail when the sender is not known', () => {
    expect(mailboxFor('jean@gmail.com', null)?.url).toBe('https://mail.google.com/mail/u/jean%40gmail.com/');
    expect(mailboxFor('jean@gmail.com', 'not an address')?.url).toBe(
      'https://mail.google.com/mail/u/jean%40gmail.com/'
    );
  });

  it('opens the inbox of the other big providers, with no search it could get wrong', () => {
    expect(mailboxFor('a@outlook.com', SENDER)).toEqual({ name: 'Outlook', url: 'https://outlook.live.com/mail/' });
    expect(mailboxFor('a@hotmail.com.br', SENDER)?.name).toBe('Outlook');
    expect(mailboxFor('a@live.com', SENDER)?.name).toBe('Outlook');
    expect(mailboxFor('a@yahoo.com.br', SENDER)).toEqual({ name: 'Yahoo Mail', url: 'https://mail.yahoo.com/' });
    expect(mailboxFor('a@icloud.com', SENDER)).toEqual({ name: 'iCloud Mail', url: 'https://www.icloud.com/mail' });
    expect(mailboxFor('a@me.com', SENDER)?.name).toBe('iCloud Mail');
    expect(mailboxFor('a@proton.me', SENDER)).toEqual({ name: 'Proton Mail', url: 'https://mail.proton.me/' });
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
      expect(mailboxFor(email, SENDER), email).toBeNull();
  });
});
