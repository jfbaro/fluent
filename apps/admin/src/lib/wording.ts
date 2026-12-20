/**
 * The admin's sentences for checks and failures, in the admin's language.
 */

/** The addresses a question names: the first eight, one a line, and how many more */
const LISTED = 8;
function listed(emails: readonly string[], more: (n: number) => string): string {
  const shown = emails.slice(0, LISTED);
  return [...shown, ...(emails.length > LISTED ? [more(emails.length - LISTED)] : [])].join('\n');
}

const messages = {
  en: {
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
    daily: `Reviews per day`,
    arrows: `Use the arrow keys to read each day`,
    resetProgress: 'Reset progress',
    resetQuestion: (emails: readonly string[]) =>
      `${emails.length === 1 ? `Reset the progress of ${emails[0]}?` : `Reset the progress of ${emails.length} accounts?\n\n${listed(emails, (n) => `and ${n} more`)}`}\n\nTheir answers, card schedules, hidden cards, own expressions and Progress are erased from the server now, and from each of their phones the next time it connects. The account, its sign-in and the learner’s preferences stay. This cannot be undone.`,
    resetDone: (emails: readonly string[]) =>
      emails.length === 1 ? `Progress reset for ${emails[0]}.` : `Progress reset for ${emails.length} accounts.`,
    resetPartly: (done: number, total: number) =>
      `Progress reset for ${done} of ${total} accounts. The others are still selected.`,
    resetting: (done: number, total: number) => `Resetting ${done} of ${total}…`,
    picked: (n: number) => (n ? `${n} selected` : 'None selected'),
    pick: (email: string) => `Select ${email}`,
    pickAll: 'Select all shown',
    unpick: 'Clear selection'
  },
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
    daily: `Revisões por dia`,
    arrows: `Use as setas para consultar cada dia.`,
    resetProgress: 'Zerar progresso',
    resetQuestion: (emails: readonly string[]) =>
      `${emails.length === 1 ? `Zerar o progresso de ${emails[0]}?` : `Zerar o progresso de ${emails.length} contas?\n\n${listed(emails, (n) => `e mais ${n}`)}`}\n\nAs respostas, a agenda dos cartões, os cartões ocultos, as expressões próprias e o Progresso são apagados do servidor agora e de cada celular da pessoa na próxima vez que ele se conectar. A conta, o acesso e as preferências continuam. Não é possível desfazer.`,
    resetDone: (emails: readonly string[]) =>
      emails.length === 1 ? `Progresso de ${emails[0]} zerado.` : `Progresso zerado em ${emails.length} contas.`,
    resetPartly: (done: number, total: number) =>
      `Progresso zerado em ${done} de ${total} contas. As outras continuam selecionadas.`,
    resetting: (done: number, total: number) => `Zerando ${done} de ${total}…`,
    picked: (n: number) => (n === 0 ? 'Nenhuma selecionada' : n === 1 ? '1 selecionada' : `${n} selecionadas`),
    pick: (email: string) => `Selecionar ${email}`,
    pickAll: 'Selecionar todas as exibidas',
    unpick: 'Limpar seleção'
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
    daily: `Repasos por día`,
    arrows: `Usa las flechas para consultar cada día.`,
    resetProgress: 'Reiniciar progreso',
    resetQuestion: (emails: readonly string[]) =>
      `${emails.length === 1 ? `¿Reiniciar el progreso de ${emails[0]}?` : `¿Reiniciar el progreso de ${emails.length} cuentas?\n\n${listed(emails, (n) => `y ${n} más`)}`}\n\nLas respuestas, la programación de las tarjetas, las tarjetas ocultas, las expresiones propias y el Progreso se borran del servidor ahora y de cada teléfono de la persona la próxima vez que se conecte. La cuenta, el acceso y las preferencias se mantienen. No se puede deshacer.`,
    resetDone: (emails: readonly string[]) =>
      emails.length === 1
        ? `Se reinició el progreso de ${emails[0]}.`
        : `Se reinició el progreso de ${emails.length} cuentas.`,
    resetPartly: (done: number, total: number) =>
      `Se reinició el progreso de ${done} de ${total} cuentas. Las demás siguen seleccionadas.`,
    resetting: (done: number, total: number) => `Reiniciando ${done} de ${total}…`,
    picked: (n: number) => (n === 0 ? 'Ninguna seleccionada' : n === 1 ? '1 seleccionada' : `${n} seleccionadas`),
    pick: (email: string) => `Seleccionar ${email}`,
    pickAll: 'Seleccionar todas las mostradas',
    unpick: 'Quitar la selección'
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
    daily: `Révisions par jour`,
    arrows: `Parcourez les jours avec les flèches.`,
    resetProgress: 'Réinitialiser la progression',
    resetQuestion: (emails: readonly string[]) =>
      `${emails.length === 1 ? `Réinitialiser la progression de ${emails[0]} ?` : `Réinitialiser la progression de ${emails.length} comptes ?\n\n${listed(emails, (n) => `et ${n} autres`)}`}\n\nLes réponses, le calendrier des cartes, les cartes masquées, les expressions personnelles et les Progrès sont effacés du serveur dès maintenant, et de chaque téléphone de la personne à sa prochaine connexion. Le compte, la connexion et les préférences sont conservés. Cette action est irréversible.`,
    resetDone: (emails: readonly string[]) =>
      emails.length === 1
        ? `Progression réinitialisée pour ${emails[0]}.`
        : `Progression réinitialisée pour ${emails.length} comptes.`,
    resetPartly: (done: number, total: number) =>
      `Progression réinitialisée pour ${done} comptes sur ${total}. Les autres restent sélectionnés.`,
    resetting: (done: number, total: number) => `Réinitialisation de ${done} sur ${total}…`,
    picked: (n: number) => (n === 0 ? 'Aucun sélectionné' : n === 1 ? '1 sélectionné' : `${n} sélectionnés`),
    pick: (email: string) => `Sélectionner ${email}`,
    pickAll: 'Tout sélectionner',
    unpick: 'Effacer la sélection'
  }
} as const;
const language = typeof document === 'undefined' ? 'en' : document.documentElement.lang;
export const wording = messages[language as keyof typeof messages] ?? messages.en;
