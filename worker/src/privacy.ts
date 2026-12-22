/**
 * The public privacy policy at `/privacy` (decision 0028), in the reader's language, from fixed strings only.
 */
import { requestLanguage } from './sign-in/request-language.ts';

// The public page works before installation and sign-in. Only these fixed strings enter the HTML.
const pages = {
  en: {
    title: 'Fluent privacy policy',
    updated: 'Updated 22 December 2026',
    open: 'Open Fluent',
    sections: [
      [
        'Your progress',
        'Your study progress lives on your phone first. You can study offline. By default, your account also saves your answers, schedule, hidden cards, progress estimates, personal expressions and private notes, along with four settings for new cards, topics, retention and the longest interval. Only your own phones receive this copy. It stays out of Admin and the editor never sees it. If you share an expression, the editor receives the expression and meaning without your note and records whether it was accepted.',
        'Your phone keeps its history. After a successful save, it can summarise answers older than 35 days for your account. Fluent checks the summary before removing any answers it covers. It keeps what your other phones need for study and Undo. Without a verified summary the answers stay. During the move to new storage, the old copy remains for 30 days after verification.',
        'In Settings, under Account & data, turn off Save automatically to stop sending changes until you tap Save now. What is already saved stays until you delete your account. You keep any backup file you make. Signing out leaves your study data on your phone.'
      ],
      [
        'Your account and sign-in',
        'Fluent keeps your email, role, account status, sign-up country, creation date and last visit. Google shares just your email and whether it is verified. Fluent uses it to sign you in. Codes and session keys are stored as one-way fingerprints. If you create a passkey, Fluent keeps its public half, the name of the app that holds it and the dates you created and last used it. The private half and the way you unlock your phone never reach Fluent. Sign-in challenges expire quickly and are cleared after a day. Your cookie identifies the account. Each session lasts up to 180 days after use. Ended sessions are cleared after 30 days. Short-lived limits use fingerprints of addresses and networks. Daily security counts contain no identity.',
        'If you join by invitation, your inviter and administrators can see your email and when you joined. Only administrators see invitation notes. We use up to 90 days of signed-in visits to calculate invitations even when usage sharing is off. No study data is needed. Old visits drop off when you return. A temporary network fingerprint limits seats. Unused codes are removed 90 days after they end. Deleting either account removes the link.'
      ],
      [
        'Usage statistics',
        'You can turn off sharing in Account & data. Unsent statistics then stay on your phone. When sharing is on, Fluent receives daily counts and timings, including which screens you open, in what order, and which buttons you tap, general settings, device type, browser and system versions and any fault type, name and location in our code. These summaries contain no card identifiers, card text, private notes or typed text.',
        'When something fails, the first report of each fault in a day arrives at once: the places in our code, the error message with quoted text, addresses, links and numbers removed, and the names of your last 20 actions in the app, such as which screen opened. Administrators see these reports with your account. Scheduled cleanup deletes them after 7 days.',
        'The upload window is 30 days. The phone keeps local summaries for 90 days for your profile. After an extra day for late uploads, scheduled cleanup removes server records older than 31 days. Anonymous daily totals stay for 13 months. The account keeps the dates you first returned after one, seven and 30 days, your latest reported study day and the number of study days.'
      ],
      [
        'Reporting an issue',
        'Fluent records a tap on Report an issue even if you send nothing. A random key prevents duplicate counts. With sharing on, Fluent sends usage statistics right away. Administrators see your account, the time, version, language, device, browser and up to five recent faults when diagnostics are on. With sharing off, the tap is an anonymous daily count. In either case, choosing Send report shares your message and account email privately with Fluent administrators. You can attach one screenshot, which goes only with that report; with sharing on, the report also names your app version and device. Cloudflare keeps a sent report for 13 months and a tap for three calendar months. A screenshot is deleted after 60 days. Deleting your account removes its linked reports.'
      ],
      [
        'Other services and your choices',
        'Cloudflare handles requests, technical logs and the Turnstile human check. Resend delivers your sign-in code, receives your email and code and keeps delivery logs. Google handles Google sign-in. For a Ko-fi tip, Fluent keeps the amount, the name you gave and any public message. It discards your email from Ko-fi. Fluent has no ads and does not sell your information.',
        'To delete your account and its data, contact the support address on Google’s sign-in screen for Fluent or ask the person who invited you. We complete the request within 30 days.'
      ]
    ]
  },
  'pt-BR': {
    title: 'Política de privacidade do Fluent',
    updated: 'Atualizada em 22 de dezembro de 2026',
    open: 'Abrir o Fluent',
    sections: [
      [
        'Seu progresso',
        'Seu progresso fica primeiro no celular. Você pode estudar sem internet. Por padrão, a conta também guarda suas respostas, revisões, cartões ocultos, estimativas de progresso, expressões pessoais e notas privadas, além dos ajustes de cartões novos, temas, retenção e intervalo máximo. Só seus aparelhos recebem essa cópia. Ela fica fora do painel de administração e o editor não tem acesso a ela. Se você compartilhar uma expressão, o editor recebe a expressão e o significado sem a nota e registra se a aceitou.',
        'O histórico fica no celular. Depois de salvar os dados, o aparelho pode resumir as respostas de mais de 35 dias para a conta. O Fluent confere o resumo antes de apagar as respostas que ele abrange. Fica guardado o que os outros aparelhos precisam para estudar e desfazer ações. Sem um resumo verificado, as respostas ficam na conta. Na mudança de armazenamento, a cópia anterior fica guardada por 30 dias após a verificação.',
        'Nos ajustes de conta e dados, desative o salvamento automático para interromper os envios até tocar em Salvar agora. O que já foi salvo permanece até a exclusão da conta. Os arquivos de backup ficam com você. Sair da conta mantém os dados de estudo no celular.'
      ],
      [
        'Conta e acesso',
        'O Fluent guarda seu e-mail, perfil de acesso, situação da conta, país de cadastro, data de criação e última visita. O Google informa apenas seu e-mail e se ele foi confirmado. Usamos esses dados para dar acesso à conta. Guardamos apenas identificadores irreversíveis dos códigos e das chaves de sessão. Se você criar uma chave de acesso, o Fluent guarda a parte pública, o nome do app que a mantém e as datas de criação e do último uso. A parte secreta e a forma como você desbloqueia o celular nunca chegam ao Fluent. Os pedidos de acesso expiram logo e são removidos após um dia. O cookie identifica a conta. Cada sessão dura até 180 dias após o último uso. Sessões encerradas são removidas após 30 dias. Limites temporários usam identificadores de endereços e redes. As contagens diárias de segurança não identificam ninguém.',
        'Se você entrar por convite, quem convidou você e a administração verão seu e-mail e a data de entrada. Só a administração vê as notas do convite. Usamos até 90 dias de visitas com a conta conectada para calcular os convites, mesmo com o compartilhamento desativado. Não usamos dados de estudo. Ao voltar, as visitas antigas deixam de contar. Um identificador temporário de rede limita as vagas. Códigos sem uso são apagados 90 dias após o fim da validade. A exclusão de uma das contas desfaz o vínculo.'
      ],
      [
        'Estatísticas de uso',
        'Você pode desativar o compartilhamento nos ajustes de conta e dados. As estatísticas ainda não enviadas ficam no celular. Com o compartilhamento ativo, o Fluent recebe contagens e tempos diários, inclusive quais telas você abre, em que ordem e quais botões toca, ajustes gerais, tipo de aparelho, versões do navegador e do sistema e, se houver falha, o tipo, o nome e o local no código. Os resumos não incluem os cartões, seus identificadores, notas ou textos digitados.',
        'Quando algo falha, o primeiro relatório de cada falha no dia chega na hora: os locais no nosso código, a mensagem de erro sem textos entre aspas, endereços, links e números, e os nomes das suas últimas 20 ações no app, como qual tela abriu. Os administradores veem esses relatórios com a sua conta. A limpeza programada os apaga depois de 7 dias.',
        'O prazo de envio é de 30 dias. Para compor seu perfil, o aparelho guarda resumos locais por 90 dias. Após um dia extra para envios atrasados, a limpeza automática remove do servidor os registros com mais de 31 dias. Os totais diários anônimos ficam por 13 meses. A conta guarda a primeira data de retorno depois de um, sete e 30 dias, o último dia de estudo informado e o número de dias de estudo.'
      ],
      [
        'Relatar um problema',
        'O Fluent registra o toque em Relatar um problema mesmo sem envio. Uma chave aleatória evita duplicações. Com o compartilhamento ativo, o Fluent envia as estatísticas na hora. A administração vê sua conta, horário, versão, idioma, aparelho, navegador e, se o diagnóstico estiver ativo, até cinco falhas recentes. Com o compartilhamento desativado, só o toque entra na contagem diária anônima. Em ambos os casos, ao escolher Enviar relato, você compartilha a mensagem e o e-mail da conta em particular com a administração do Fluent. Você pode anexar uma captura de tela, que vai só com esse relato; com o compartilhamento ativo, o relato também informa a versão do app e o aparelho. A Cloudflare guarda cada relato enviado por 13 meses e cada toque por três meses. A captura de tela é apagada após 60 dias. Excluir a conta apaga os relatos vinculados a ela.'
      ],
      [
        'Outros serviços e suas escolhas',
        'A Cloudflare processa as solicitações, mantém registros técnicos e faz a verificação humana com o Turnstile. A Resend recebe seu e-mail e o código de acesso, faz o envio e mantém registros de entrega. O Google cuida do acesso pela conta Google. Se você contribuir pelo Ko-fi, guardamos o valor, o nome informado e a mensagem pública. Descartamos o e-mail enviado pelo Ko-fi. O Fluent não exibe anúncios nem vende seus dados.',
        'Para excluir a conta e os dados associados, escreva para o endereço de suporte na tela de acesso do Google para o Fluent ou peça a quem convidou você. Atendemos ao pedido em até 30 dias.'
      ]
    ]
  },
  es: {
    title: 'Política de privacidad de Fluent',
    updated: 'Actualizada el 22 de diciembre de 2026',
    open: 'Abrir Fluent',
    sections: [
      [
        'Tu progreso',
        'Tu progreso se guarda primero en el teléfono. Puedes estudiar sin conexión. De forma predeterminada, la cuenta también guarda tus respuestas, repasos, tarjetas ocultas, estimaciones de progreso, expresiones personales y notas privadas, junto con los ajustes de tarjetas nuevas, temas, retención e intervalo máximo. Solo tus dispositivos reciben esta copia. Ni el editor ni la administración tienen acceso a ella. Si compartes una expresión, el editor recibe la expresión y el significado sin tu nota y registra si la ha aceptado.',
        'El historial se queda en el teléfono. Tras guardar los datos, el dispositivo puede resumir para tu cuenta las respuestas de hace más de 35 días. Fluent comprueba el resumen antes de borrar las respuestas que abarca. Conserva lo que necesitan tus otros dispositivos para estudiar y deshacer acciones. Sin un resumen verificado, las respuestas permanecen en la cuenta. Al cambiar de almacenamiento, conservamos la copia anterior durante 30 días tras verificarla.',
        'En los ajustes de cuenta y datos, desactiva el guardado automático para detener los envíos hasta que pulses Guardar ahora. Lo que ya has guardado permanece hasta que elimines la cuenta. Tú conservas los archivos de copia de seguridad. Al cerrar sesión, los datos de estudio se quedan en el teléfono.'
      ],
      [
        'Cuenta e inicio de sesión',
        'Fluent guarda tu correo, función, estado de la cuenta, país de registro, fecha de creación y última visita. Google solo comparte tu correo e indica si lo ha verificado. Lo usamos para iniciar sesión. De los códigos y las claves de sesión solo guardamos huellas irreversibles. Si creas una llave de acceso, Fluent guarda su parte pública, el nombre de la app que la conserva y las fechas de creación y de último uso. La parte privada y la forma en que desbloqueas el teléfono nunca llegan a Fluent. Las solicitudes de acceso caducan pronto y se eliminan al cabo de un día. La cookie identifica tu cuenta. Cada sesión dura hasta 180 días desde el último uso. Las sesiones terminadas se eliminan a los 30 días. Los límites temporales usan huellas de direcciones y redes. Los recuentos diarios de seguridad no identifican a nadie.',
        'Si te unes por invitación, quien te invitó y los administradores pueden ver tu correo y cuándo te uniste. Solo los administradores ven las notas de la invitación. Para calcular las invitaciones, usamos hasta 90 días de visitas con la sesión iniciada, incluso si no compartes estadísticas. No usamos datos de estudio. Al volver, las visitas antiguas dejan de contar. Una huella temporal de red limita las plazas. Los códigos sin usar se eliminan 90 días después de su vencimiento. Eliminar cualquiera de las dos cuentas borra el vínculo.'
      ],
      [
        'Estadísticas de uso',
        'Si desactivas el envío en los ajustes de cuenta y datos, las estadísticas pendientes se quedan en el teléfono. Si lo activas, Fluent recibe recuentos y tiempos diarios, incluidas las pantallas que abres, en qué orden y qué botones tocas, ajustes generales, tipo de dispositivo, versiones del navegador y del sistema y el tipo, nombre y ubicación de los fallos en nuestro código. Estos resúmenes no incluyen identificadores ni textos de tarjetas, notas ni texto que escribas.',
        'Cuando algo falla, el primer informe de cada fallo del día llega al momento: los lugares de nuestro código, el mensaje de error sin texto entre comillas, direcciones, enlaces ni números, y los nombres de tus últimas 20 acciones en la app, como qué pantalla se abrió. Los administradores ven estos informes con tu cuenta. La limpieza programada los elimina a los 7 días.',
        'El plazo de envío es de 30 días. El teléfono guarda resúmenes locales durante 90 días para tu perfil. Tras un día adicional para envíos pendientes, la limpieza automática elimina del servidor los registros de más de 31 días. Conservamos los totales diarios anónimos durante 13 meses. La cuenta guarda las fechas de tu primera vuelta tras uno, siete y 30 días, el último día de estudio comunicado y el número de días de estudio.'
      ],
      [
        'Informar de un problema',
        'Fluent registra el toque en Informar de un problema aunque no envíes nada. Una clave aleatoria evita duplicados. Si compartes estadísticas, Fluent las envía al instante. Los administradores ven tu cuenta, hora, versión, idioma, dispositivo, navegador y hasta cinco fallos recientes si el diagnóstico está activo. Si no compartes estadísticas, el toque solo se suma al recuento diario anónimo. En ambos casos, al pulsar Enviar informe compartes tu mensaje y el correo de tu cuenta en privado con los administradores de Fluent. Puedes adjuntar una captura de pantalla, que va solo con ese informe; si compartes estadísticas, el informe también indica la versión de la app y el dispositivo. Cloudflare guarda cada informe enviado durante 13 meses y cada toque durante tres meses. La captura se borra a los 60 días. Al eliminar tu cuenta se borran los informes asociados.'
      ],
      [
        'Otros servicios y tus opciones',
        'Cloudflare procesa las solicitudes, conserva registros técnicos y realiza la verificación humana con Turnstile. Resend recibe tu correo y el código de acceso, te lo envía y conserva registros de entrega. Google gestiona el acceso con Google. Si haces una aportación a través de Ko-fi, Fluent guarda el importe, el nombre indicado y cualquier mensaje público. Descarta el correo que envía Ko-fi. Fluent no muestra anuncios ni vende tus datos.',
        'Para eliminar la cuenta y sus datos, escribe a la dirección de asistencia que aparece en la pantalla de acceso a Fluent con Google o pídeselo a quien te invitó. Atendemos la solicitud en un plazo de 30 días.'
      ]
    ]
  },
  fr: {
    title: 'Politique de confidentialité de Fluent',
    updated: 'Mise à jour le 22 décembre 2026',
    open: 'Ouvrir Fluent',
    sections: [
      [
        'Votre progression',
        'Votre progression est d’abord enregistrée sur votre téléphone. Vous pouvez étudier hors ligne. Par défaut, votre compte conserve aussi vos réponses, vos révisions, les cartes masquées, les estimations de progression, vos expressions et notes privées, ainsi que les réglages des nouvelles cartes, des thèmes, de la rétention et de l’intervalle maximal. Seuls vos appareils reçoivent cette copie. Ni l’équipe éditoriale ni les administrateurs n’y ont accès. Si vous partagez une expression, l’équipe reçoit l’expression et son sens sans votre note et indique si elle l’a retenue.',
        'L’historique reste sur votre téléphone. Après une sauvegarde, celui-ci peut résumer pour votre compte les réponses de plus de 35 jours. Fluent vérifie le résumé avant d’effacer les réponses correspondantes. Les autres appareils disposent toujours des données nécessaires pour étudier et annuler une action. Sans résumé vérifié, les réponses sont conservées. Lors du changement de stockage, l’ancienne copie reste disponible pendant 30 jours après vérification.',
        'Dans les réglages du compte et des données, désactivez la sauvegarde automatique pour suspendre les envois jusqu’à ce que vous choisissiez de sauvegarder à nouveau. Les données déjà enregistrées restent dans votre compte jusqu’à sa suppression. Vous gardez vos fichiers de sauvegarde. Se déconnecter laisse les données d’étude sur le téléphone.'
      ],
      [
        'Compte et connexion',
        'Fluent conserve votre adresse e-mail, votre rôle, l’état de votre compte, le pays et la date d’inscription et la dernière visite. Google transmet uniquement votre adresse et précise si elle a été vérifiée. Elle sert à vous connecter. Seules des empreintes irréversibles des codes et des clés de session sont conservées. Si vous créez une clé d’accès, Fluent garde sa partie publique, le nom de l’app qui la conserve et les dates de création et de dernière utilisation. La partie privée et la façon dont vous déverrouillez le téléphone ne parviennent jamais à Fluent. Les demandes de connexion expirent vite et sont effacées après un jour. Le cookie identifie le compte. Une session dure jusqu’à 180 jours après sa dernière utilisation. Les sessions terminées sont supprimées au bout de 30 jours. Les limites temporaires utilisent des empreintes d’adresses et de réseaux. Les décomptes quotidiens de sécurité ne permettent pas de vous identifier.',
        'Si vous acceptez une invitation, la personne qui vous invite et les administrateurs voient votre adresse et la date d’inscription. Seuls les administrateurs voient les notes de l’invitation. Pour calculer les invitations, nous utilisons jusqu’à 90 jours de visites avec connexion, même si vous ne partagez pas vos statistiques. Aucune donnée d’étude n’intervient. Les anciennes visites cessent de compter à votre retour. Une empreinte réseau temporaire limite les places. Les codes inutilisés sont supprimés 90 jours après leur expiration. La suppression de l’un des comptes efface le lien.'
      ],
      [
        'Statistiques d’utilisation',
        'Si vous désactivez le partage dans les réglages du compte et des données, les statistiques en attente restent sur votre téléphone. Sinon, Fluent reçoit des décomptes et des durées par jour, y compris les écrans ouverts, leur ordre et les boutons touchés, les réglages généraux, le type d’appareil, les versions du navigateur et du système, ainsi que le type, le nom et l’emplacement des erreurs dans notre code. Les résumés ne contiennent ni identifiant ni texte de carte, ni note, ni saisie.',
        'En cas d’erreur, le premier rapport de chaque erreur de la journée arrive aussitôt : les emplacements dans notre code, le message d’erreur sans texte entre guillemets, adresses, liens ni nombres, et le nom de vos 20 dernières actions dans l’app, par exemple l’écran ouvert. Les administrateurs voient ces rapports avec votre compte. Le nettoyage programmé les supprime au bout de 7 jours.',
        'Le délai d’envoi est de 30 jours. Le téléphone garde les résumés 90 jours pour votre profil. Après un jour supplémentaire pour les envois tardifs, le nettoyage automatique efface du serveur les données de plus de 31 jours. Les totaux quotidiens anonymes sont conservés 13 mois. Le compte garde les dates de votre premier retour après un, sept et 30 jours, la dernière journée d’étude signalée et le nombre de jours d’étude.'
      ],
      [
        'Signaler un problème',
        'Fluent compte les appuis sur Signaler un problème, même sans envoi. Une clé aléatoire évite les doublons. Si le partage est activé, les statistiques partent immédiatement. Les administrateurs voient votre compte, l’heure, la version, la langue, l’appareil, le navigateur et jusqu’à cinq erreurs récentes si le diagnostic est activé. Sinon, sans partage, seul le total quotidien anonyme des appuis est visible. Dans les deux cas, avec Envoyer le signalement, vous transmettez votre message et l’adresse e-mail du compte en privé aux administrateurs de Fluent. Vous pouvez joindre une capture d’écran, qui part seulement avec ce signalement ; si le partage est activé, le signalement indique aussi la version de l’app et l’appareil. Cloudflare conserve chaque signalement envoyé 13 mois et chaque appui trois mois. La capture est supprimée après 60 jours. La suppression du compte efface ses signalements.'
      ],
      [
        'Autres services et vos choix',
        'Cloudflare traite les demandes, tient des journaux techniques et vérifie avec Turnstile que vous êtes une personne. Resend reçoit votre adresse et le code de connexion, vous l’envoie et garde des traces de la livraison. Google gère la connexion avec Google. Si vous faites un don sur Ko-fi, Fluent garde le montant, le nom indiqué et votre éventuel message public. L’adresse fournie par Ko-fi est supprimée. Fluent ne diffuse aucune publicité et ne vend pas vos données.',
        'Pour supprimer votre compte et les données associées, écrivez à l’adresse d’assistance indiquée sur l’écran de connexion à Fluent avec Google ou demandez à la personne qui vous a invité de nous contacter. Nous traitons votre demande sous 30 jours.'
      ]
    ]
  }
};

const STYLE = `
:root { color-scheme: light dark; }
body { margin: 0 auto; max-width: 40rem; padding: 32px 20px 64px; font: 1.0625rem/1.55 system-ui, -apple-system, sans-serif; overflow-wrap:anywhere; hyphens:auto; }
h1 { font-size: 1.75em; line-height: 1.15; margin: 0 0 4px; text-wrap:balance; }
h2 { font-size: 1.2em; line-height:1.3; margin: 2em 0 0.4em; }
.muted { color: GrayText; margin-top: 0; }
a { color: LinkText; }
`;
function escapeHtml(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
export function privacyPage(request: Request): Response {
  const lang = requestLanguage(new URL(request.url).searchParams.get('lang'), request.headers.get('Accept-Language'));
  const page = pages[lang];
  const content = [
    '<!doctype html><html lang="',
    escapeHtml(lang),
    '"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1"><title>',
    escapeHtml(page.title),
    '</title><style>',
    STYLE,
    '</style></head><body><main><h1>',
    escapeHtml(page.title),
    '</h1><p class="muted">',
    escapeHtml(page.updated),
    '</p>'
  ];
  for (const [heading, ...paragraphs] of page.sections) {
    content.push('<h2>', escapeHtml(heading!), '</h2>');
    for (const line of paragraphs) content.push('<p>', escapeHtml(line), '</p>');
  }
  content.push('<p><a href="/">', escapeHtml(page.open), '</a></p></main></body></html>');
  return new Response(content.join(''), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'Content-Language': lang,
      'Cache-Control': 'public, max-age=3600',
      Vary: 'Accept-Language'
    }
  });
}
