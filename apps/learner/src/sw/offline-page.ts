/**
 * What the service worker shows when the phone has no copy of Fluent yet and no connection (R85). The app's copy
 * (lib/strings*.ts) cannot load here, so this page's two lines are kept in the four interface languages beside it,
 * and the phone's own languages choose, as they do for the app's first screen.
 *
 * Decision 0191: the page stands on its own, with no file to load. It follows the phone's light or dark look with the
 * app's Day and Night colours, keeps clear of the notch and the Home indicator, and offers Try again, a 44 pt link
 * to the same address: an installed app shows no address bar to reload from. The worker only answers with this page
 * when it has no copy to open, so it never asks for a connection a ready copy would not need.
 */
import { interfaceFor, type InterfaceLanguage } from '../lib/i18n/interface-language.ts';

const COPY: Record<InterfaceLanguage, { needsConnection: string; tryAgain: string }> = {
  en: {
    needsConnection: 'Connect to the internet so Fluent can finish preparing your library.',
    tryAgain: 'Try again'
  },
  'pt-BR': {
    needsConnection: 'Conecte-se à internet para o Fluent terminar de preparar sua biblioteca.',
    tryAgain: 'Tentar de novo'
  },
  es: {
    needsConnection: 'Conéctate a internet para que Fluent termine de preparar tu biblioteca.',
    tryAgain: 'Reintentar'
  },
  fr: {
    needsConnection: 'Connectez-vous à internet pour que Fluent finisse de préparer votre bibliothèque.',
    tryAgain: 'Réessayer'
  }
};

/** Day and Night from packages/shared/src/tokens.css (--page, --ink, --accent, --accent-ink), by the phone's look */
const STYLE =
  ':root{color-scheme:light dark;--page:#eef0f5;--ink:#141622;--accent:#4858ca;--accent-ink:#fff}' +
  '@media (prefers-color-scheme:dark){:root{--page:#0b0b10;--ink:#fff;--accent:#a5b3fc;--accent-ink:#10131f}}' +
  'body{margin:0;min-height:100vh;box-sizing:border-box;background:var(--page);color:var(--ink);' +
  'font:18px/1.45 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;-webkit-text-size-adjust:100%;' +
  'padding:max(56px,env(safe-area-inset-top)) max(28px,env(safe-area-inset-right)) ' +
  'max(28px,env(safe-area-inset-bottom)) max(28px,env(safe-area-inset-left))}' +
  'p{margin:0 0 24px;max-width:30em}' +
  'a{display:inline-flex;align-items:center;min-height:44px;padding:0 22px;border-radius:22px;' +
  'background:var(--accent);color:var(--accent-ink);font-weight:600;text-decoration:none}';

/** The page for no connection, in the first of `languages` Fluent speaks */
export function needsConnectionPage(languages: readonly string[]): string {
  const lang = interfaceFor(languages);
  const copy = COPY[lang];
  return (
    // nosemgrep: javascript.lang.security.html-in-template-string -- one of four fixed language codes
    `<!doctype html><html lang="${lang}"><meta charset="utf-8">` +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<meta name="theme-color" content="#eef0f5" media="(prefers-color-scheme: light)">' +
    '<meta name="theme-color" content="#0b0b10" media="(prefers-color-scheme: dark)">' +
    // nosemgrep: javascript.lang.security.html-in-template-string -- the fixed style above
    `<title>Fluent</title><style>${STYLE}</style><body>` +
    // nosemgrep: javascript.lang.security.html-in-template-string -- fixed copy above; href="" is this same address
    `<p>${copy.needsConnection}</p><a href="">${copy.tryAgain}</a></body></html>`
  );
}
