/** Labels for Health and Usage, in the document language. */
const labels = {
  en: {
    usage: 'Usage',
    sessions: 'Sessions',
    other: 'Other records',
    cleanup: 'Last cleanup',
    pending: 'No cleanup has finished yet.',
    late: 'Over 48 hours since the last cleanup.',
    removed: 'Rows removed',
    recent: 'Account details, phone counts and exports cover the last 30 days.',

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
    usage: 'Uso',
    sessions: 'Sessões',
    other: 'Outros registros',
    cleanup: 'Última limpeza',
    pending: 'A primeira limpeza ainda não terminou.',
    late: 'A última limpeza terminou há mais de 48 horas.',
    removed: 'Registros removidos',
    recent: 'Os dados das contas, a contagem de aparelhos e as exportações abrangem os últimos 30 dias.',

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
    usage: 'Uso',
    sessions: 'Sesiones',
    other: 'Otros registros',
    cleanup: 'Última limpieza',
    pending: 'La primera limpieza aún no ha terminado.',
    late: 'Han pasado más de 48 horas desde la última limpieza.',
    removed: 'Registros eliminados',
    recent: 'Los datos de las cuentas, el recuento de dispositivos y las exportaciones abarcan los últimos 30 días.',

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
    usage: 'Utilisation',
    sessions: 'Sessions',
    other: 'Autres données',
    cleanup: 'Dernier nettoyage',
    pending: 'Le premier nettoyage n’est pas encore terminé.',
    late: 'Le dernier nettoyage remonte à plus de 48 heures.',
    removed: 'Lignes supprimées',
    recent: 'Les informations de compte, le nombre de téléphones et les exports couvrent les 30 derniers jours.',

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
