/**
 * Emails Fluent sends, in the language of the screen that asked for them (the browser's language, or the one
 * chosen in Settings). Plain text with a simple HTML version: the code first and large, nothing to click.
 */
import { INTERFACE_LANGUAGES, type InterfaceLanguage } from '@fluent/shared/api';

interface SignInCopy {
  subject: string;
  heading: string;
  body: string;
  expiry: string;
  ignore: string;
}

const SIGN_IN: Record<InterfaceLanguage, SignInCopy> = {
  en: {
    subject: '{code} is your Fluent code',
    heading: 'Your sign-in code',
    body: 'Enter this code in Fluent to sign in.',
    expiry: 'It expires in 10 minutes and works once.',
    ignore: 'If you didn’t ask for it, you can ignore this email. Nobody can sign in without the code.'
  },
  'pt-BR': {
    subject: '{code} é o seu código do Fluent',
    heading: 'Seu código de acesso',
    body: 'Digite este código no Fluent para entrar.',
    expiry: 'Ele expira em 10 minutos e só pode ser usado uma vez.',
    ignore: 'Se você não pediu este código, pode ignorar este email. Ninguém entra sem ele.'
  },
  es: {
    subject: '{code} es tu código de Fluent',
    heading: 'Tu código de acceso',
    body: 'Escribe este código en Fluent para iniciar sesión.',
    expiry: 'Caduca en 10 minutos y solo sirve una vez.',
    ignore: 'Si no lo pediste, puedes ignorar este correo. Nadie puede entrar sin el código.'
  },
  fr: {
    subject: '{code} est votre code Fluent',
    heading: 'Votre code de connexion',
    body: 'Saisissez ce code dans Fluent pour vous connecter.',
    expiry: 'Il expire dans 10 minutes et ne sert qu’une fois.',
    ignore: 'Si vous ne l’avez pas demandé, vous pouvez ignorer cet e-mail. Personne ne peut se connecter sans le code.'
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

export function signInEmail(
  language: InterfaceLanguage,
  code: string
): { subject: string; text: string; html: string } {
  const c = SIGN_IN[language];
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const text = `${c.heading}: ${code}\n\n${c.body} ${c.expiry}\n\n${c.ignore}\n\nFluent`;
  // nosemgrep: javascript.lang.security.html-in-template-string -- fixed copy, a language code and digits only
  const html = `<!doctype html>
<html lang="${language}">
<body style="margin:0;padding:0;background:#eef0f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f5;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#ffffff;border-radius:24px;padding:32px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141622;">
<tr><td style="font-size:20px;font-weight:700;letter-spacing:-0.02em;color:#4858ca;padding-bottom:24px;">Fluent</td></tr>
<tr><td style="font-size:26px;font-weight:800;letter-spacing:-0.025em;line-height:1.15;padding-bottom:12px;">${c.heading}</td></tr>
<tr><td style="font-size:17px;line-height:1.45;color:#535a6c;padding-bottom:24px;">${c.body}</td></tr>
<tr><td style="font-size:40px;font-weight:700;letter-spacing:0.12em;font-variant-numeric:tabular-nums;padding:18px 0;text-align:center;background:#f1f3f7;border-radius:16px;" aria-label="${code.split('').join(' ')}">${spaced}</td></tr>
<tr><td style="font-size:15px;line-height:1.45;color:#535a6c;padding-top:24px;">${c.expiry}</td></tr>
<tr><td style="font-size:15px;line-height:1.45;color:#535a6c;padding-top:12px;">${c.ignore}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  return { subject: c.subject.replace('{code}', code), text, html };
}
