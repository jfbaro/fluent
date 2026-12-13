/**
 * A language's name, written in another language: languageNameIn('pt-BR', 'en') is "Brazilian Portuguese" and
 * languageNameIn('pt-BR', 'fr') is "portugais (Brésil)". Undefined where the browser cannot name it, so each app
 * picks its own fallback.
 */
export function languageNameIn(code: string, inLanguage: string): string | undefined {
  try {
    return new Intl.DisplayNames([inLanguage], { type: 'language' }).of(code);
  } catch {
    return undefined;
  }
}
