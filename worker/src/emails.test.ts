import { describe, expect, it } from 'vitest';
import { INTERFACE_LANGUAGES } from '@fluent/shared/api';
import { codeDelivery, emailLanguage, otpTokenHeaders, signInEmail } from './emails.ts';

describe('sign-in email', () => {
  it('is written in every interface language, with the code in the subject, text and HTML', () => {
    const subjects = new Set<string>();
    for (const language of INTERFACE_LANGUAGES) {
      const mail = signInEmail(language, '482916');
      expect(mail.subject).toContain('482916');
      expect(mail.text).toContain('482916');
      expect(mail.html).toContain('482916');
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

describe('where a code goes', () => {
  it('is emailed in email mode, except to a domain kept for examples and tests, which no email reaches', () => {
    const email = { OTP_DELIVERY: 'email' } as const;
    expect(codeDelivery(email, 'ana@gmail.com')).toBe('email');
    expect(codeDelivery(email, 'ana@exemplo.com.br')).toBe('email');
    expect(codeDelivery(email, 'ana@example.community')).toBe('email');
    for (const address of [
      'site-check@example.com',
      'a@mail.example.org',
      'b@fluent.test',
      'c@x.invalid',
      'd@EXAMPLE.NET'
    ])
      expect(codeDelivery(email, address), address).toBe('relay');
  });

  it('is relayed by an administrator in admin-relay mode, and printed in local development', () => {
    expect(codeDelivery({ OTP_DELIVERY: 'admin-relay' }, 'ana@gmail.com')).toBe('relay');
    expect(codeDelivery({ OTP_DELIVERY: 'dev-log' }, 'ana@example.com')).toBe('log');
  });
});

describe('the sign-in email’s look', () => {
  it('leads the inbox preview with what to do, follows a dark setting and has nothing to click or fetch', () => {
    const { html } = signInEmail('pt-BR', '482916');
    expect(html).toMatch(/<div style="display:none[^"]*">Seu código de verificação: 482916\. Ele expira em 10 minutos/);
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('@media (prefers-color-scheme: dark)');
    expect(html).not.toMatch(/<a\s|<img\s|https?:\/\//);
  });
});

describe('the sign-in email for mail apps that find codes (decision 0121)', () => {
  const VERIFICATION: Record<string, RegExp> = {
    en: /verification code/i,
    'pt-BR': /código de verificação/i,
    es: /código de verificación/i,
    fr: /code de vérification/i
  };
  /** What a reader sees: the HTML without its style block and tags (colours in it are digits too) */
  const shown = (html: string) => html.replace(/<style[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');

  it('says "verification code" in the subject, the preview, the text and the HTML of every language', () => {
    for (const language of INTERFACE_LANGUAGES) {
      const { subject, text, html } = signInEmail(language, '482916');
      const words = VERIFICATION[language]!;
      expect(subject).toMatch(words);
      expect(text.split('\n')[0]).toMatch(words);
      expect(html.match(/<div style="display:none[^"]*">([^<]*)<\/div>/)?.[1]).toMatch(words);
      expect(shown(html)).toMatch(words);
    }
  });

  it('has one code, six digits in a row, as its only long number, with letter-spacing to space them', () => {
    for (const language of INTERFACE_LANGUAGES) {
      const { subject, text, html } = signInEmail(language, '482916');
      expect(subject.match(/\d{3,}/g)).toEqual(['482916']);
      expect(text.match(/\d{3,}/g)).toEqual(['482916']);
      // The preview and the code box; the brand's tick is the character itself, not a numbered entity
      expect(shown(html).match(/\d{3,}/g)).toEqual(['482916', '482916']);
      expect(text.split('\n')[0]).toMatch(/: 482916$/);
      expect(html).toMatch(/<td class="code"[^>]*letter-spacing:[^>]*>482916<\/td>/);
      expect(html).not.toMatch(/482[\s\u00a0-]916/);
    }
  });
});

describe('the OTP-Token header (decision 0147)', () => {
  it('binds the code to the address it is typed at, as the draft writes it', () => {
    expect(otpTokenHeaders('482916', 'https://fluent.barolab.dev')).toEqual({
      'OTP-Token': '"482916"; origin="https://fluent.barolab.dev"'
    });
    expect(signInEmail('pt-BR', '482916', 'https://fluent.jfbaro.workers.dev').headers).toEqual({
      'OTP-Token': '"482916"; origin="https://fluent.jfbaro.workers.dev"'
    });
  });

  it('is left out unless the address is exactly an https origin and the code is only digits', () => {
    for (const origin of [
      undefined,
      '',
      'http://fluent.barolab.dev',
      'http://127.0.0.1:8787',
      'https://fluent.barolab.dev/',
      'https://fluent.barolab.dev/study',
      'https://Fluent.barolab.dev',
      'https://fluent.barolab.dev:443',
      'https://user@fluent.barolab.dev',
      'null',
      'not a url'
    ])
      expect(otpTokenHeaders('482916', origin), String(origin)).toEqual({});
    for (const code of ['', '12', '48291a', '482916"; origin="https://evil.example', '482916\r\nBcc: a@b.example'])
      expect(otpTokenHeaders(code, 'https://fluent.barolab.dev'), code).toEqual({});
    expect(signInEmail('en', '482916').headers).toBeUndefined();
    expect(signInEmail('en', '482916', 'http://127.0.0.1:8787').headers).toBeUndefined();
  });

  it('keeps the code in the subject, text and HTML, and adds no link or image for it', () => {
    const mail = signInEmail('es', '482916', 'https://fluent.barolab.dev');
    expect(mail.subject).toContain('482916');
    expect(mail.text).toContain('482916');
    expect(mail.html).not.toMatch(/OTP-Token|<a\s|<img\s|https?:\/\//);
    expect(mail.text).not.toMatch(/OTP-Token|https?:\/\//);
  });
});
