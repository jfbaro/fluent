/** Labels for the issue list in Health, in the document language. */
const labels = {
  en: {
    title: 'Issue report attempts',
    note: 'Taps on Report an issue, even if no GitHub issue was submitted. Latest 100 rows.',
    user: 'Account',
    device: 'Device and browser',
    release: 'Release',
    language: 'Language',
    faults: 'Recent faults',
    anonymous: 'Anonymous',
    installed: 'Home Screen',
    tab: 'Browser tab'
  },
  'pt-BR': {
    title: 'Tentativas de relatar um problema',
    note: 'Toques em Relatar um problema, mesmo sem envio no GitHub. Últimas 100 linhas.',
    user: 'Conta',
    device: 'Aparelho e navegador',
    release: 'Versão',
    language: 'Idioma',
    faults: 'Falhas recentes',
    anonymous: 'Anônimo',
    installed: 'Tela de Início',
    tab: 'Aba do navegador'
  },
  es: {
    title: 'Intentos de informar de un problema',
    note: 'Toques en Informar de un problema, aunque no se haya enviado nada a GitHub. Últimas 100 filas.',
    user: 'Cuenta',
    device: 'Dispositivo y navegador',
    release: 'Versión',
    language: 'Idioma',
    faults: 'Fallos recientes',
    anonymous: 'Anónimo',
    installed: 'Pantalla de inicio',
    tab: 'Pestaña del navegador'
  },
  fr: {
    title: 'Tentatives de signalement',
    note: 'Appuis sur Signaler un problème, même sans envoi sur GitHub. Les 100 dernières lignes.',
    user: 'Compte',
    device: 'Appareil et navigateur',
    release: 'Version',
    language: 'Langue',
    faults: 'Erreurs récentes',
    anonymous: 'Anonyme',
    installed: 'Écran d’accueil',
    tab: 'Onglet du navigateur'
  }
};
export const issues = labels[document.documentElement.lang as keyof typeof labels] ?? labels.en;
