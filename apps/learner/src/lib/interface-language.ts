/** The interface languages (decision 0036), and the one a phone's own languages ask for */
export type InterfaceLanguage = 'en' | 'pt-BR' | 'es' | 'fr';

/** The first of the phone's languages Fluent speaks, in its order of preference; English when none */
export function interfaceFor(languages: readonly string[]): InterfaceLanguage {
  for (const lang of languages) {
    const l = lang.toLowerCase();
    if (l.startsWith('pt')) return 'pt-BR';
    if (l.startsWith('es')) return 'es';
    if (l.startsWith('fr')) return 'fr';
    if (l.startsWith('en')) return 'en';
  }
  return 'en';
}
