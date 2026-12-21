/**
 * The admin's sentences for checks and failures, in the admin's language.
 */
import { ADMIN_LANGUAGE } from './language.ts';

const english = {
  missing: `Enter a daily cap.`,
  whole: `The daily cap is a whole number from 0 to 100,000.`,
  zero: `Set the daily cap to 0?\n\nNew email addresses get no sign-in codes until you raise it. Existing accounts and Google sign-in are not affected.`,
  powers: `They will see every account, pass on sign-in codes, block people, pause sign-ups, decide on submissions and republish releases.`,
  promote: (email: string, ADMIN_CAN: string) => `Make ${email} an administrator?\n\nNow: learner. ${ADMIN_CAN}`,
  demote: (email: string) =>
    `Make ${email} a learner?\n\nNow: administrator. They lose access to the admin at once and keep studying as before.`,
  invite: (email: string, ADMIN_CAN: string) => `Invite ${email} as an administrator?\n\n${ADMIN_CAN}`,
  offline: `You are offline. The admin needs a connection.`,
  noAnswer: `The server did not answer. Check the connection and try again.`,
  uncertain: `We could not confirm the change. Reload to check it before trying again.`,
  accept: (term: string) =>
    `Accept “${term}”?\n\nThe learner’s phone shows it as accepted. It joins the catalog only when you add it to content/catalog, record its audio and publish a release.`,
  reject: (term: string) =>
    `Reject “${term}”?\n\nThe learner’s phone shows it was not accepted. Their own expression stays on their phone.`,
  republish: (generation: number) =>
    `Republish generation ${generation} as the live release?\n\nIts files go live again as a new generation; nothing published is changed. Phones take it at their next launch.`,
  noReleases: 'No releases have been published yet.',
  until: 'Until',
  joined: 'Joined',
  generation: 'Generation',
  findPerson: 'Search people by email',
  findCard: 'Search catalog by expression, meaning or ID',
  email: 'Email address',
  noAccounts: 'No accounts match these filters.',
  noSubmissions: 'No submissions in this list.',
  reload: `Reload`,
  signOut: 'Sign out',
  signingOut: 'Signing out…',
  checkFailed: 'We couldn’t check your session. Make sure you’re online and try again.',
  signOutFailed: 'You may still be signed in. Check your connection and sign out again.',
  daily: `Reviews per day`,
  arrows: `Use the arrow keys to read each day`
} as const;

const translations = {
  'pt-BR': {
    missing: `Informe o limite diário.`,
    whole: `Use um número inteiro de 0 a 100.000.`,
    zero: `Definir o limite diário como zero? Novos endereços só voltarão a receber códigos quando você aumentar o limite. Contas existentes e o acesso pelo Google continuam funcionando.`,
    powers: `Poderá ver todas as contas, repassar códigos, bloquear pessoas, suspender cadastros, avaliar sugestões e republicar versões.`,
    promote: (email: string, ADMIN_CAN: string) => `Dar acesso de administrador a ${email}? Hoje é aluno. ${ADMIN_CAN}`,
    demote: (email: string) =>
      `Mudar ${email} de administrador para aluno? O acesso ao painel termina agora. Os estudos continuam normalmente.`,
    invite: (email: string, ADMIN_CAN: string) => `Convidar ${email} como administrador? ${ADMIN_CAN}`,
    offline: `Você está offline. O painel precisa de conexão.`,
    noAnswer: `O servidor não respondeu. Confira a conexão e tente de novo.`,
    uncertain: `Não foi possível confirmar a alteração. Recarregue para conferir antes de tentar de novo.`,
    accept: (term: string) =>
      `Aceitar “${term}”? O aluno verá que a sugestão foi aceita. Para incluí-la no catálogo, adicione o texto, grave o áudio e publique uma versão.`,
    reject: (term: string) => `Recusar “${term}”? O aluno verá a decisão e manterá a expressão no celular.`,
    republish: (generation: number) =>
      `Republicar a geração ${generation}? Os mesmos arquivos entrarão no ar em uma nova geração na próxima abertura do app.`,
    noReleases: 'Nenhuma versão foi publicada ainda.',
    until: 'Válido até',
    joined: 'Cadastro',
    generation: 'Geração',
    findPerson: 'Buscar pessoas pelo e-mail',
    findCard: 'Buscar no catálogo por expressão, significado ou ID',
    email: 'E-mail',
    noAccounts: 'Nenhuma conta corresponde a esses filtros.',
    noSubmissions: 'Não há sugestões nesta lista.',
    reload: `Recarregar`,
    signOut: 'Sair',
    signingOut: 'Saindo…',
    checkFailed: 'Não foi possível verificar sua sessão. Confira a conexão e tente de novo.',
    signOutFailed: 'Sua sessão pode continuar aberta. Confira a conexão e tente sair de novo.',
    daily: `Revisões por dia`,
    arrows: `Use as setas para consultar cada dia.`
  },
  es: {
    missing: `Introduce el límite diario.`,
    whole: `Usa un número entero de 0 a 100.000.`,
    zero: `¿Fijar el límite diario en cero? Las direcciones nuevas no recibirán códigos hasta que subas el límite. Las cuentas existentes y el acceso con Google seguirán funcionando.`,
    powers: `Podrá ver todas las cuentas, facilitar códigos, bloquear usuarios, suspender registros, evaluar propuestas y volver a publicar versiones.`,
    promote: (email: string, ADMIN_CAN: string) =>
      `¿Dar permisos de administrador a ${email}? Actualmente es estudiante. ${ADMIN_CAN}`,
    demote: (email: string) =>
      `¿Cambiar a ${email} de administrador a estudiante? Perderá el acceso al panel de inmediato y podrá seguir estudiando.`,
    invite: (email: string, ADMIN_CAN: string) => `¿Invitar a ${email} como administrador? ${ADMIN_CAN}`,
    offline: `No tienes conexión. El panel necesita acceso a internet.`,
    noAnswer: `El servidor no respondió. Comprueba la conexión e inténtalo de nuevo.`,
    uncertain: `No se pudo confirmar el cambio. Recarga la página para comprobarlo antes de repetirlo.`,
    accept: (term: string) =>
      `¿Aceptar «${term}»? El estudiante verá la aprobación. Para incluirla en el catálogo, añade el texto, graba el audio y publica una versión.`,
    reject: (term: string) =>
      `¿Rechazar «${term}»? El estudiante verá la decisión y conservará la expresión en el teléfono.`,
    republish: (generation: number) =>
      `¿Volver a publicar la generación ${generation}? Los mismos archivos se publicarán en una nueva generación al abrir la aplicación de nuevo.`,
    noReleases: 'Aún no se ha publicado ninguna versión.',
    until: 'Válido hasta',
    joined: 'Alta',
    generation: 'Generación',
    findPerson: 'Buscar personas por correo electrónico',
    findCard: 'Buscar en el catálogo por expresión, significado o ID',
    email: 'Correo electrónico',
    noAccounts: 'Ninguna cuenta coincide con estos filtros.',
    noSubmissions: 'No hay sugerencias en esta lista.',
    reload: `Recargar`,
    signOut: 'Cerrar sesión',
    signingOut: 'Cerrando sesión…',
    checkFailed: 'No pudimos comprobar tu sesión. Revisa la conexión y vuelve a intentarlo.',
    signOutFailed: 'Es posible que tu sesión siga abierta. Revisa la conexión e intenta cerrarla de nuevo.',
    daily: `Repasos por día`,
    arrows: `Usa las flechas para consultar cada día.`
  },
  fr: {
    missing: `Saisissez un plafond quotidien.`,
    whole: `Saisissez un entier de 0 à 100 000.`,
    zero: `Fixer le plafond quotidien à zéro ? Les nouvelles adresses ne recevront plus de codes tant que vous ne relèverez pas ce plafond. Les comptes existants et la connexion Google restent disponibles.`,
    powers: `Cette personne pourra consulter tous les comptes, transmettre les codes, bloquer des utilisateurs, suspendre les inscriptions, traiter les suggestions et republier des versions.`,
    promote: (email: string, ADMIN_CAN: string) =>
      `Donner les droits d’administration à ${email} ? Ce compte est actuellement un compte élève. ${ADMIN_CAN}`,
    demote: (email: string) =>
      `Passer le compte administrateur de ${email} au statut élève ? L’accès au panneau prendra fin immédiatement. Les études pourront continuer.`,
    invite: (email: string, ADMIN_CAN: string) => `Inviter ${email} à administrer Fluent ? ${ADMIN_CAN}`,
    offline: `Vous êtes hors ligne. Le panneau nécessite une connexion.`,
    noAnswer: `Le serveur ne répond pas. Vérifiez votre connexion et réessayez.`,
    uncertain: `Impossible de confirmer la modification. Rechargez la page pour vérifier avant de réessayer.`,
    accept: (term: string) =>
      `Accepter « ${term} » ? L’élève verra que sa proposition est acceptée. Pour l’inclure dans le catalogue, ajoutez le texte, enregistrez le son et publiez une version.`,
    reject: (term: string) =>
      `Refuser « ${term} » ? L’élève verra la décision et gardera son expression sur son téléphone.`,
    republish: (generation: number) =>
      `Republier la génération ${generation} ? Les mêmes fichiers seront disponibles dans une nouvelle génération à la prochaine ouverture de l’application.`,
    noReleases: 'Aucune version publiée pour le moment.',
    until: 'Valable jusqu’au',
    joined: 'Inscription',
    generation: 'Génération',
    findPerson: 'Rechercher une personne par adresse e-mail',
    findCard: 'Rechercher dans le catalogue par expression, sens ou identifiant',
    email: 'Adresse e-mail',
    noAccounts: 'Aucun compte ne correspond à ces filtres.',
    noSubmissions: 'Aucune suggestion dans cette liste.',
    reload: `Recharger`,
    signOut: 'Se déconnecter',
    signingOut: 'Déconnexion en cours…',
    checkFailed: 'Impossible de vérifier votre session. Vérifiez votre connexion et réessayez.',
    signOutFailed:
      'Votre session est peut-être encore ouverte. Vérifiez votre connexion et réessayez de vous déconnecter.',
    daily: `Révisions par jour`,
    arrows: `Parcourez les jours avec les flèches.`
  }
} as const;

export const wording = ADMIN_LANGUAGE === 'en' ? english : translations[ADMIN_LANGUAGE];
