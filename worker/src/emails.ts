/**
 * Emails Fluent sends, in the language of the screen that asked for them (the browser's language, or the one
 * chosen in Settings). Plain text with an HTML version in Fluent's colours: the code first and large, nothing to
 * click, no image to fetch, and Night colours where the mail app follows a dark setting (decision 0107).
 *
 * A sign-in email is written for the mail apps that find a code on their own (decision 0121): Gmail's Copy code on
 * Android and iPhone, and AutoFill of codes from Apple Mail. Neither publishes what it looks for, so the email says
 * "verification code" in its subject, preview and text, and its only code is one run of six digits, also in the
 * HTML, where letter-spacing alone spaces them out.
 */
import { INTERFACE_LANGUAGES, type InterfaceLanguage } from '@fluent/shared/api';
import type { Env } from './env.ts';

interface SignInCopy {
  subject: string;
  heading: string;
  body: string;
  expiry: string;
  ignore: string;
  /** Under the card, as the welcome screen says it */
  tagline: string;
}

const SIGN_IN: Record<InterfaceLanguage, SignInCopy> = {
  en: {
    subject: '{code} is your Fluent verification code',
    heading: 'Your verification code',
    body: 'Enter this verification code in Fluent to sign in.',
    expiry: 'It expires in 10 minutes and works once.',
    ignore:
      'If you didn’t ask for it, you can ignore this email. Nobody can sign in without the code, so never share it.',
    tagline: 'Advanced English, one expression at a time'
  },
  'pt-BR': {
    subject: '{code} é o seu código de verificação do Fluent',
    heading: 'Seu código de verificação',
    body: 'Digite este código de verificação no Fluent para entrar.',
    expiry: 'Ele expira em 10 minutos e só pode ser usado uma vez.',
    ignore:
      'Se você não pediu este código, pode ignorar este email. Ninguém entra sem ele, então não o compartilhe com ninguém.',
    tagline: 'Inglês avançado, uma expressão por vez'
  },
  es: {
    subject: '{code} es tu código de verificación de Fluent',
    heading: 'Tu código de verificación',
    body: 'Escribe este código de verificación en Fluent para iniciar sesión.',
    expiry: 'Caduca en 10 minutos y solo sirve una vez.',
    ignore:
      'Si no lo pediste, puedes ignorar este correo. Nadie puede entrar sin el código, así que no lo compartas con nadie.',
    tagline: 'Inglés avanzado, una expresión a la vez'
  },
  fr: {
    subject: '{code} est votre code de vérification Fluent',
    heading: 'Votre code de vérification',
    body: 'Saisissez ce code de vérification dans Fluent pour vous connecter.',
    expiry: 'Il expire dans 10 minutes et ne sert qu’une fois.',
    ignore:
      'Si vous ne l’avez pas demandé, vous pouvez ignorer cet e-mail. Personne ne peut se connecter sans ce code, alors ne le communiquez à personne.',
    tagline: 'L’anglais avancé, une expression à la fois'
  }
};

/**
 * The email's language: the one the sign-in screen sent, else the browser's first supported language
 * (Accept-Language), else English.
 */
export function emailLanguage(requested: unknown, acceptLanguage: string | null): InterfaceLanguage {
  if (typeof requested === 'string' && (INTERFACE_LANGUAGES as readonly string[]).includes(requested))
    return requested as InterfaceLanguage;
  for (const part of (acceptLanguage ?? '').split(',')) {
    const tag = part.split(';')[0]!.trim().toLowerCase();
    if (tag.startsWith('pt')) return 'pt-BR';
    if (tag.startsWith('es')) return 'es';
    if (tag.startsWith('fr')) return 'fr';
    if (tag.startsWith('en')) return 'en';
  }
  return 'en';
}

/** Top-level names kept for examples and tests (RFC 2606 and 6761): no mail server answers for them */
const RESERVED_TOP = new Set(['example', 'invalid', 'localhost', 'test']);
const RESERVED_DOMAINS = new Set(['example.com', 'example.net', 'example.org']);

/**
 * True for an address on a domain kept for examples and tests, which no email can reach. Emailing one only bounces,
 * and bounces count against the sending domain, so such a code is relayed instead. Staging's test learner,
 * site-check@example.com, signs in this way at every deploy (tools/release/check-site.mjs).
 */
export function unreachableAddress(address: string): boolean {
  const domain = address.slice(address.lastIndexOf('@') + 1).toLowerCase();
  const labels = domain.split('.');
  return RESERVED_TOP.has(labels.at(-1)!) || RESERVED_DOMAINS.has(labels.slice(-2).join('.'));
}

/**
 * How a code reaches the person who asked (decision 0107): emailed through Resend, kept for an administrator to relay
 * (admin-relay mode, or an address no email reaches), or printed in the terminal (local development).
 */
export function codeDelivery(env: Pick<Env, 'OTP_DELIVERY'>, address: string): 'email' | 'relay' | 'log' {
  if (env.OTP_DELIVERY === 'dev-log') return 'log';
  return env.OTP_DELIVERY === 'email' && !unreachableAddress(address) ? 'email' : 'relay';
}

/** Light colours from the Day tokens and dark ones from Night (packages/shared/src/tokens.css) */
const DAY = {
  page: '#eef0f5',
  surface: '#ffffff',
  ink: '#141622',
  ink2: '#535a6c',
  line: '#e6e8ee',
  accent: '#4858ca',
  accentText: '#4050c0',
  accentSoft: '#e8ebfc'
};
const NIGHT = {
  page: '#0b0b10',
  surface: '#171921',
  ink: '#ffffff',
  ink2: '#bebec6',
  line: '#34353c',
  accentText: '#a9b6fd',
  accentSoft: '#23252d'
};
const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

/**
 * The OTP-Token header of draft-goto-otp-token-01 (decision 0147): the code and the one address it is typed at, which a
 * mail app or browser that reads the header could use to fill the code in there and nowhere else. No mail app reads it
 * yet (December 2026), so it changes nothing today; the code stays in the subject and the body for everything else.
 * Nothing is sent unless the address is exactly an https origin (lowercase, no path, no default port) and the code
 * is only digits, so a bad value can never reach Resend. At most one header, as the draft requires.
 */
export function otpTokenHeaders(code: string, origin: string | undefined): Record<string, string> {
  if (!origin || !/^\d{4,8}$/.test(code)) return {};
  let canonical: string;
  try {
    canonical = new URL(origin).origin;
  } catch {
    return {};
  }
  return canonical === origin && canonical.startsWith('https://')
    ? { 'OTP-Token': `"${code}"; origin="${canonical}"` }
    : {};
}

/** @param origin the address the learner asked for the code at, which is where they type it (see otpTokenHeaders) */
export function signInEmail(
  language: InterfaceLanguage,
  code: string,
  origin?: string
): { subject: string; text: string; html: string; headers?: Record<string, string> } {
  const c = SIGN_IN[language];
  const text = `${c.heading}: ${code}\n\n${c.body} ${c.expiry}\n\n${c.ignore}\n\nFluent\n${c.tagline}`;
  // nosemgrep: javascript.lang.security.html-in-template-string -- fixed copy, colours, a language code and digits only
  const html = `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${c.heading}</title>
<style>
@media (prefers-color-scheme: dark) {
  .page { background: ${NIGHT.page} !important; }
  .card { background: ${NIGHT.surface} !important; }
  .ink { color: ${NIGHT.ink} !important; }
  .ink2 { color: ${NIGHT.ink2} !important; }
  .code { background: ${NIGHT.accentSoft} !important; color: ${NIGHT.accentText} !important; }
  .rule { border-color: ${NIGHT.line} !important; }
}
</style>
</head>
<body class="page" style="margin:0;padding:0;background:${DAY.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${c.heading}: ${code}. ${c.expiry}</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:${DAY.page};padding:32px 12px;font-family:${FONT};">
<tr><td align="center">
<table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:${DAY.surface};border-radius:24px;padding:32px 28px;color:${DAY.ink};">
<tr><td style="padding-bottom:28px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="32" height="32" align="center" valign="middle" style="width:32px;height:32px;background:${DAY.accent};border-radius:9px;color:#ffffff;font-size:19px;font-weight:800;line-height:32px;">✓</td>
<td class="ink" style="padding-left:10px;font-size:21px;font-weight:800;letter-spacing:-0.026em;color:${DAY.ink};">Fluent</td>
</tr></table>
</td></tr>
<tr><td class="ink" style="font-size:26px;font-weight:800;letter-spacing:-0.025em;line-height:1.15;padding-bottom:10px;color:${DAY.ink};">${c.heading}</td></tr>
<tr><td class="ink2" style="font-size:17px;line-height:1.45;color:${DAY.ink2};padding-bottom:24px;">${c.body}</td></tr>
<tr><td class="code" align="center" style="font-size:40px;font-weight:700;letter-spacing:0.25em;font-variant-numeric:tabular-nums;padding:20px 0 20px 0.25em;background:${DAY.accentSoft};color:${DAY.accentText};border-radius:16px;">${code}</td></tr>
<tr><td class="ink2" style="font-size:15px;line-height:1.45;color:${DAY.ink2};padding-top:20px;">${c.expiry}</td></tr>
<tr><td style="padding-top:24px;"><div class="rule" style="border-top:1px solid ${DAY.line};"></div></td></tr>
<tr><td class="ink2" style="font-size:14px;line-height:1.45;color:${DAY.ink2};padding-top:20px;">${c.ignore}</td></tr>
</table>
<p class="ink2" style="margin:20px 0 0;font-size:13px;line-height:1.4;color:${DAY.ink2};">Fluent · ${c.tagline}</p>
</td></tr>
</table>
</body>
</html>`;
  const headers = otpTokenHeaders(code, origin);
  return {
    subject: c.subject.replace('{code}', code),
    text,
    html,
    ...(headers['OTP-Token'] ? { headers } : {})
  };
}

/** The owner's note, once a UTC day, when the cap on codes to new addresses is reached (decision 0014) */
export function capReachedEmail(): { subject: string; text: string } {
  return {
    subject: 'Fluent: new sign-ups paused for today',
    text:
      'Fluent reached its daily cap on sign-in codes to new addresses, so new sign-ups wait until midnight UTC.\n' +
      'People who already have an account are not affected.\n\n' +
      'If this is a real wave of new learners, raise the cap under Overview in /admin. If it looks like abuse, pause sign-ups there.'
  };
}
