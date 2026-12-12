import { describe, expect, it } from 'vitest';
import { INTERFACE_LANGUAGES } from '@fluent/shared/api';
import { emailLanguage, signInEmail } from './emails.ts';

describe('sign-in email', () => {
  it('is written in every interface language, with the code in the subject, text and HTML', () => {
    const subjects = new Set<string>();
    for (const language of INTERFACE_LANGUAGES) {
      const mail = signInEmail(language, '482916');
      expect(mail.subject).toContain('482916');
      expect(mail.text).toContain('482916');
      expect(mail.html).toContain('482 916');
      expect(mail.html).toContain(`lang="${language}"`);
      expect(`${mail.subject}${mail.text}${mail.html}`).not.toMatch(/—/);
      subjects.add(mail.subject);
    }
    expect(subjects.size).toBe(INTERFACE_LANGUAGES.length);
  });

  it('follows the sign-in screen, then the browser, then English', () => {
    expect(emailLanguage('fr', 'pt-BR,pt;q=0.9')).toBe('fr');
    expect(emailLanguage(undefined, 'pt-BR,pt;q=0.9,en;q=0.8')).toBe('pt-BR');
    expect(emailLanguage('de', 'de-DE,es;q=0.8')).toBe('es');
    expect(emailLanguage(null, 'de-DE')).toBe('en');
    expect(emailLanguage(undefined, null)).toBe('en');
  });
});
