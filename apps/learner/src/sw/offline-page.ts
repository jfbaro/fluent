/**
 * What the service worker shows when the phone has no copy of Fluent yet and no connection (R85). The app's copy
 * (lib/strings*.ts) cannot load here, so this one sentence is kept in the four interface languages beside it, and
 * the phone's own languages choose, as they do for the app's first screen.
 */
import { interfaceFor, type InterfaceLanguage } from '../lib/interface-language.ts';

const NEEDS_CONNECTION: Record<InterfaceLanguage, string> = {
  en: 'Fluent needs a connection to finish setting up. Connect and open it again.',
  'pt-BR': 'O Fluent precisa de conexão para terminar de se preparar. Conecte-se e abra de novo.',
  es: 'Fluent necesita conexión para terminar de prepararse. Conéctate y ábrelo de nuevo.',
  fr: 'Fluent a besoin d’une connexion pour finir de se préparer. Connectez-vous et rouvrez-le.'
};

/** The page for no connection, in the first of `languages` Fluent speaks */
export function needsConnectionPage(languages: readonly string[]): string {
  const lang = interfaceFor(languages);
  return (
    // nosemgrep: javascript.lang.security.html-in-template-string -- fixed copy and one of four language codes
    `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
    '<title>Fluent</title><body style="font:18px system-ui;padding:48px 28px;background:#eef0f5;color:#141622">' +
    // nosemgrep: javascript.lang.security.html-in-template-string -- one of the four fixed sentences above
    `${NEEDS_CONNECTION[lang]}</body></html>`
  );
}
