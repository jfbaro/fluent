# Guia da conta Cloudflare (versão em português)

Cópia para leitura do [guia em inglês](cloudflare.md). Se as duas diferirem, vale o inglês.

Todas as configurações da Cloudflare de que o Fluent depende, com o valor, o motivo em palavras simples, o que dá errado sem
ela e quem a define. Serve para o dono conseguir refazer o Fluent em outra conta Cloudflare, ou conferir esta, sem precisar
lembrar por que cada coisa é do jeito que é. O guia [Deploy and operate](deploy.md) diz o que rodar; este guia diz como a conta
precisa estar.

- **Lido na conta real em 22 de dezembro de 2026**, só com leitura: o painel e a API da Cloudflare como dono já conectado, mais
  `curl` e um navegador nos dois sites. Nada aqui foi copiado de memória sobre como a Cloudflare costuma funcionar.
- **Sem segredos, tokens, ids de conta ou de zona, nem endereços pessoais.** O repositório é público. Os segredos aparecem só
  pelo nome.
- **Plano: Free (gratuito)** na conta, na zona e nos Workers ([0026](../decisions/0026-free-tiers-only.md)). O Fluent fica dentro
  do que é grátis e, se passar, para até o fim do dia UTC em vez de gerar cobrança ([0019](../decisions/0019-cost-ceiling.md)).
  O dono confirmou em 22 de dezembro de 2026 que continua no plano Free.
  [Quando olhar de novo](#o-plano-free-e-quando-olhar-de-novo) diz o que mudaria isso.
- **Mantenha verdadeiro.** Uma mudança numa configuração da Cloudflare atualiza este guia na mesma alteração
  ([0530](../decisions/0530-cloudflare-settings-are-written-down.md)).

## O que fica onde

| Peça | Nome | O que guarda |
| --- | --- | --- |
| Zona (Free) | `barolab.dev` | Os dois endereços, as configurações de TLS e cache, as duas regras de segurança, o DNS, o Email Routing |
| Endereços | `fluent.barolab.dev`, `staging.fluent.barolab.dev` | Um Worker cada, ligado como domínio personalizado de Workers |
| Workers | `fluent` (produção), `fluent-staging` | O app do aluno, o `/admin` e o `/api/v1` ([0001](../decisions/0001-one-worker-at-one-address.md)) |
| D1 | `fluent-core`, `fluent-staging-core` | Contas, sessões, versões, ajustes, totais do Admin |
| R2 (privado) | `fluent-objects`, `fluent-staging-objects` | Arquivos publicados e áudio gravado, endereçados pelo conteúdo |
| Durable Objects | classes `LearnerStore` e `UsageTally`, um namespace de cada por Worker | Um armazenamento privado por aluno ([0234](../decisions/0234-learner-store.md)) e um objeto que soma as estatísticas diárias deles para o Admin ([0570](../decisions/0570-usage-in-the-learners-store.md)) |
| Analytics Engine | `fluent_admin`, `fluent_staging_admin` | Contagens anônimas do Admin ([0237](../decisions/0237-admin-analytics.md)) |
| Registrar (registro do domínio) | `barolab.dev` | O próprio domínio |

A conta também tem outros Workers e bancos D1 do dono, que não têm relação com o Fluent. O Fluent nunca mexe neles, e uma
mudança do Fluent não pode levá-los junto.

**Os dois sites dividem uma zona.** Uma configuração ou regra da zona vale para o staging e para a produção ao mesmo tempo.
Só uma [Configuration Rule](https://developers.cloudflare.com/rules/configuration-rules/) (ou uma configuração do Worker) pode
ser limitada a um endereço. O staging não consegue testar sozinho uma configuração da zona, então a mudança é testada nos dois
ao mesmo tempo e precisa ter um jeito de voltar atrás.

**Quem define.** *Código* quer dizer que `npm run setup:cloudflare` ou `npm run deploy` escreve a configuração toda vez, então
uma conta nova a recebe sem ninguém precisar lembrar. *Mão* quer dizer que uma pessoa define no painel, e uma conta nova precisa
dela na lista de [uma conta nova, passo a passo](#uma-conta-nova-passo-a-passo).

## Domínio e DNS

| Registro | Tipo | Proxy | Para que serve | Quem define |
| --- | --- | --- | --- | --- |
| `fluent`, `staging.fluent` | AAAA `100::` | Ligado | Um endereço de mentira que a Cloudflare cria para um domínio personalizado de Workers. O tráfego vai para o Worker, não para esse endereço. | Código (`--domain`) |
| `send.fluent`, `rsend.fluent` | CNAME para os servidores de e-mail da Resend | Só DNS | Registros que a Resend pediu para verificar o domínio de envio e receber as devoluções | Mão, a partir da Resend |
| `resend._domainkey.fluent` | TXT | Só DNS | A chave pública DKIM que prova que o e-mail do domínio de envio é da Resend | Mão, a partir da Resend |
| `barolab.dev` (três MX), SPF e `cf2024-1._domainkey` | MX, TXT | Só DNS | O Email Routing da Cloudflare, para o endereço pessoal do dono no domínio | Criados pelo Email Routing |
| `_dmarc` (na raiz) | TXT | Só DNS | Política DMARC `none`: os provedores mandam relatórios e nada é rejeitado. É o que os grandes provedores de e-mail pedem de quem envia. | Mão |

Por que importa: os nomes `fluent` e `staging.fluent` não podem ter **nenhum registro próprio** antes de o setup adicionar o
domínio personalizado, senão a Cloudflare recusa. Os registros de e-mail ficam em outros nomes e não são tocados
([deploy.md](deploy.md#own-domain-0123)). Sem os registros de envio, os códigos de acesso não chegam às caixas de entrada. Sem
o proxy nos dois nomes do Fluent, nada do que está aqui (HTTPS, regras, cache) valeria.

A zona é compartilhada: ela também guarda registros de outros projetos, que não são do Fluent e não estão nesta tabela. Nada
aqui mexe neles, mas uma mudança da zona leva esses registros junto.

| Configuração do registrar | Valor | Por quê |
| --- | --- | --- |
| Renovação automática | Ligada, paga com anos de folga | Um domínio vencido leva os dois sites e todas as cópias instaladas junto ([0123](../decisions/0123-fluent-has-its-own-address-and-the-old-one-stays.md)) |
| Trava do registrar | Ligada | Impede uma transferência que ninguém pediu |
| Privacidade do WHOIS | Ligada | Mantém os dados de contato do dono fora do registro público |
| DNSSEC | **Ligado** desde 22 dez 2026, ativo desde 23 dez | Veja [DNSSEC](#dnssec) |

## HTTPS e TLS

| Configuração | Valor | Por quê, em palavras simples | Sem ela | Quem define |
| --- | --- | --- | --- | --- |
| Certificados | Gerenciados pela Cloudflare, um por site, mais o universal da zona | Os navegadores precisam de um certificado válido para cada endereço | O site não abriria | Criados quando o domínio personalizado é adicionado |
| Modo de criptografia (`ssl`) | Full | Não existe servidor de origem separado: o Worker roda dentro da Cloudflare, então este valor não muda nada | Nada | Padrão |
| Always Use HTTPS | **Ligado** (desde 22 dez 2026) | Um endereço digitado ou seguido como `http://` é mandado para `https://` na hora | O `http://` puro abriria a página sem criptografia até o navegador aprender o contrário | Mão |
| Versão mínima do TLS | **1.2** (desde 22 dez 2026) | O TLS 1.0 e o 1.1 são quebrados e nenhum celular que o Fluent atende precisa deles | Quem estivesse na rede poderia forçar uma conexão antiga e fraca | Mão |
| TLS 1.3 | Ligado | Aperto de mão mais rápido e criptografia mais forte em todo celular moderno | Primeira conexão mais lenta | Padrão |
| HSTS | Enviado pelo Worker, por um ano (`strict-transport-security`). A chave de HSTS da própria Cloudflare está desligada. | Um navegador que viu isso uma vez nunca mais tenta `http://` puro. O Worker envia em toda resposta, então não dá para esquecer numa conta nova. | Proteção menor depois da primeira visita | Código |
| Encrypted Client Hello, troca de chaves pós-quântica | Ligados | Escondem o nome do site de quem olha a rede e protegem o tráfego de hoje contra computadores do futuro | Um pouco menos de privacidade | Padrão |
| Opportunistic Encryption, Automatic HTTPS Rewrites | Ligados | Padrões da Cloudflare, inofensivos: o Fluent não tem links `http://` para reescrever | Nada | Padrão |

## Velocidade

| Configuração | Valor | Por quê | Sem ela | Quem define |
| --- | --- | --- | --- | --- |
| HTTP/3 | **Ligado** | Uma conexão leva muitos arquivos, um pacote perdido não trava os outros, e ela sobrevive quando o celular troca de Wi-Fi para dados móveis. O service worker já pede os arquivos em paralelo ([0073](../decisions/0073-getting-the-most-from-http3.md)). A Cloudflare anuncia com `alt-svc`. | Instalações e downloads mais lentos em redes fracas | Padrão, mantido ligado |
| HTTP/2 | Ligado | A alternativa para navegadores que não falam HTTP/3 | Mais lento nesses navegadores | Padrão |
| Compressão | Automática. A Cloudflare escolheu `zstd` para quem aceitou, e Brotli ou gzip nos demais. A chave do Brotli está ligada. As Compression Rules existem no plano Free (10), mas só escolhem o algoritmo, não o quanto comprime, e nenhuma está definida. | Arquivos menores viajam mais rápido e gastam menos dados | Todo arquivo de texto viajaria no tamanho cheio | Padrão |
| Nível de cache, TTL na borda | Standard, 2 horas | A Cloudflare só guarda um arquivo quando os cabeçalhos do próprio Worker permitem. Quem decide é o Worker, não esta configuração ([0238](../decisions/0238-immutable-edge.md)). | Nada | Padrão |
| Browser Cache TTL | 4 horas (padrão da Cloudflare) | Foi visto que não altera os cabeçalhos do Worker: `/` e `/sw.js` continuam chegando como `no-cache, max-age=0, must-revalidate`, então uma versão nova é percebida na hora | Nada | Padrão |
| Workers Cache | Ligado nos dois Workers (`cache.enabled`) | Compartilha os arquivos imutáveis, e a página do aluno por idioma, na borda. Uma publicação limpa a página pela etiqueta ([0306](../decisions/0306-learner-page-at-the-edge.md)). | Toda requisição vai ao R2 e ao D1 de novo: mais lento e mais perto dos limites grátis | Código |

A página do aluno na borda está **só no staging** até a próxima versão de produção: o `/` da produção leva cerca de 230 ms a
partir de São Paulo, o do staging cerca de 25 ms.

## Segurança

| Configuração | Valor | Por quê | Sem ela | Quem define |
| --- | --- | --- | --- | --- |
| Proteção contra DDoS (HTTP, rede, TLS) | Sempre ligada, não dá para mudar no Free | Absorve enxurradas antes de chegarem ao Worker, sem contar nos limites | Uma enxurrada poderia gastar as requisições grátis do dia | Cloudflare |
| Free Managed Ruleset | Ligado | Bloqueia ataques conhecidos a programas comuns | Menos proteção contra varreduras | Padrão |
| **Regra de limite de taxa** "Fluent sign-in: limit /api/v1/auth/ per IP (decision 0014)" | `starts_with(http.request.uri.path, "/api/v1/auth/")`, 20 requisições a cada 10 segundos por IP, bloqueio por 10 segundos. Usa a única regra que o plano Free permite. Testada no staging: 20 passaram, as 40 seguintes receberam `429` (erro 1015), e o site voltou depois de 12 segundos. | A primeira camada da [0014](../decisions/0014-open-sign-up-and-abuse-protection.md): um script não consegue martelar o acesso antes de os limites do próprio Worker entrarem | Enxurradas de pedidos de acesso chegariam ao Worker e gastariam requisições | Mão |
| Regras personalizadas | Nenhuma (0 de 5). Em especial **nenhuma regra WAF Skip** para `x-fluent-scan` | Uma regra Skip tira a proteção do tráfego que casa com ela ([deploy.md](deploy.md#security-scope-and-cloudflare-waf)) | Uma regra Skip seria um buraco | Mão (manter vazio) |
| Nível de segurança | Medium (padrão) | Um equilíbrio: visitantes suspeitos podem ver um desafio | Alto demais desafiaria alunos de verdade | Padrão |
| Browser Integrity Check | Ligado | Recusa pedidos com cabeçalhos obviamente falsos. Um scanner com user agent `sqlmap` recebeu `403` erro 1010. | Mais tráfego lixo | Padrão |
| **Bot Fight Mode**, bloqueio de bots de IA, AI Labyrinth | **Desligados, de propósito** | No plano Free o Bot Fight Mode não pode ser pulado por uma regra e pode desafiar os pedidos de fundo do próprio app (sincronização de progresso, busca do service worker, verificações da versão). Não foi testado no staging. | Não se perde nada: o limite de taxa e os limites do Worker cobrem o acesso | Mão (manter desligado) |
| Email obfuscation, Server-side excludes, Replace insecure JS libraries | Ligados (padrões) | Reescrevem o HTML na borda só quando acham um e-mail, etiquetas `<!--sse-->` ou uma biblioteca antiga. As páginas do Fluent não têm nada disso, então hoje não fazem nada. Não testado com uma página que tenha. | Nada | Padrão |
| Notificações | **HTTP DDoS Attack Alert** por e-mail, mais o alerta de orçamento padrão | Avisa o dono por e-mail quando um ataque começa ou qualquer cobrança aparece. O alerta de orçamento só avisa, não consegue parar o gasto. | O dono descobriria pelos alunos | Mão |
| Turnstile (verificação humana) | **Não existe nenhum widget**, então a verificação está desligada nos dois sites | A [0014](../decisions/0014-open-sign-up-and-abuse-protection.md) prevê; é grátis, e veja [vale mudar](#vale-mudar-e-não-foi-feito) | Pedidos de código para endereços novos dependem dos outros limites e do teto diário | Mão, depois as opções do `setup:cloudflare` |
| DNSSEC | Ligado desde 22 dez 2026, ativo desde 23 dez | Veja [DNSSEC](#dnssec) | Uma resposta de DNS falsa poderia apontar o nome para outro lugar | Mão |

O Worker põe a própria proteção na frente de tudo isso: os bindings `AUTH_LIMITER` (20 pedidos de acesso por minuto por rede) e
`REQUEST_LIMITER` (600 outros pedidos por minuto por rede), os limites de código por endereço, por rede e por navegador, e o teto
diário de endereços novos ([0014](../decisions/0014-open-sign-up-and-abuse-protection.md)). O código escreve os dois limitadores
do mesmo jeito nos dois sites, então eles não se afastam.

## Regras da zona

| Regra | O que faz | Por quê |
| --- | --- | --- |
| Configuration Rule "Fluent - no Web Analytics (both sites)": o endereço é `staging.fluent.barolab.dev` ou `fluent.barolab.dev` | Desliga o Real User Monitoring | Quando a configuração automática do Web Analytics está ligada numa zona, a Cloudflare põe `static.cloudflareinsights.com/beacon.min.js` em toda página. A Content Security Policy do Fluent deixa esse script de fora de propósito, então o Chrome registra uma recusa e a verificação externa a contaria. Está na [0456](../decisions/0456-staging-beacon.md), ampliada para os dois sites em 22 de dezembro de 2026. |
| Regra de limite de taxa | Veja [Segurança](#segurança) | |

Não existem regras de Redirect, URL Rewrite, Origin, Header Transform, Cache, Compression nem Page rules. O Fluent define os
cabeçalhos no Worker.

## Os Workers

| Configuração | `fluent` (produção) | `fluent-staging` | Por quê |
| --- | --- | --- | --- |
| Data de compatibilidade | 2026-12-10 | 2026-12-10 | Fixa qual comportamento dos Workers o código espera. Uma data nova pode mudar o comportamento, então ela anda junto com uma versão. |
| Domínio | `fluent.barolab.dev` | `staging.fluent.barolab.dev` | Um endereço por site ([0500](../decisions/0500-each-site-has-one-address.md)) |
| Endereço `workers.dev` | Ligado até o próximo deploy desligar | Desligado | A produção abre mão dele na próxima publicação |
| Gatilhos agendados | a cada 10 minutos | a cada 10 minutos e a cada minuto | O toque de cada minuto envia os lembretes de estudo ([0572](../decisions/0572-reminders-every-minute.md)) e resgata e-mail travado ([0240](../decisions/0240-paced-mail.md)); o outro faz a manutenção. Cada deploy escreve os dois, e a produção recebe o de cada minuto com a versão. |
| Logs | Workers Logs ligado, 10% das requisições guardadas | igual | O bastante para achar uma falha, pequeno o bastante para a cota grátis de logs |
| Minificar | Ligado (`minify: true`) | Ligado | O script enviado fica um terço menor, então a Cloudflare lê e inicia mais cedo, sem custo. O `setup:cloudflare` e cada deploy escrevem isso, e um arquivo de site que não tinha recebe no próximo deploy ([0531](../decisions/0531-the-worker-is-minified.md)). O Wrangler envia um mapa de código junto; ainda não se viu um erro nos Workers Logs com os nomes originais, porque nenhum erro de script foi registrado desde então. |
| Código de certificados | Fora (`alias`) a partir do próximo deploy | igual | Seis pacotes da biblioteca de chaves de acesso leem certificados que o Fluent nunca pede. Sem eles, uma cópia nova começa mais cedo ([0536](../decisions/0536-the-worker-leaves-certificates-out.md)). Os mesmos comandos do Minify escrevem essa lista. |
| Smart Placement | Desligado | Desligado | Toda requisição passaria pelo Worker reposicionado (a [0306](../decisions/0306-learner-page-at-the-edge.md) mantém a página na borda em vez disso) |
| Bindings | `ASSETS`, `DB`, `OBJECTS`, `AUTH_LIMITER`, `REQUEST_LIMITER` | os mesmos, mais `LEARNERS`, `ADMIN_ANALYTICS`; os dois sites recebem `USAGE_TALLY` no próximo deploy | A produção recebe os três últimos com a versão |
| Variáveis simples | `OTP_DELIVERY`, `OWNER_EMAIL`, `SENDER_EMAIL`, `PUBLIC_ORIGIN`, `VAPID_PUBLIC_KEY`, `GOOGLE_CLIENT_ID` | as mesmas, mais `ADMIN_DATASET`, `MAIL_SLOTS` | Nenhuma é secreta |
| Segredos (só os nomes) | `OTP_PEPPER`, `SESSION_PEPPER`, `PUBLISH_TOKEN`, `VAPID_PRIVATE_KEY`, `RESEND_API_KEY`, `GOOGLE_CLIENT_SECRET` | os mesmos | O setup gera os quatro primeiros e pergunta os outros |

**Segredos que hoje não estão definidos em nenhum dos dois sites** (cada recurso fica desligado ou usa uma alternativa até
definir): `TURNSTILE_SECRET_KEY` (verificação humana), `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID` (alertas pelo Telegram),
`ANALYTICS_ACCOUNT_ID` e `ANALYTICS_TOKEN` (o Admin lê os totais do Analytics Engine; sem eles lê do D1), `KOFI_VERIFICATION_TOKEN`.
`GITHUB_PROMOTE_TOKEN` pertence só ao staging e ainda não foi definido, então o botão Publish to production não está configurado.

A [paridade](deploy.md#staging-decision-0063) (`npm run check:parity`) compara os arquivos do Wrangler, os nomes dos segredos e dois
ajustes do Admin. **Ela não enxerga a zona, o registrar nem as notificações**, então este guia é onde essas coisas são mantidas
iguais.

## Dados

| Recurso | Configuração | Por quê |
| --- | --- | --- |
| D1 `fluent-core`, `fluent-staging-core` | Região ENAM (leste da América do Norte), réplica de leitura desligada | Não existe região na América do Sul. Cada consulta a partir de São Paulo custa cerca de 124 ms. |
| R2 `fluent-objects`, `fluent-staging-objects` | Localização automática, **sem endereço público, sem domínio personalizado, sem URL `r2.dev`** | Todo objeto é lido pelo Worker, no máximo duas vezes por requisição, e só a publicação escreve ([0019](../decisions/0019-cost-ceiling.md)). Um bucket público quebraria o teto de custo. |
| Durable Objects | Classe `LearnerStore`, etiqueta de migração `learner-v1`, no staging; classe `UsageTally`, etiqueta `usage-v1`, a partir do próximo deploy | Nunca apague nenhuma das duas: uma guarda os armazenamentos privados dos alunos ([deploy.md](deploy.md#learner-stores-0234)), a outra as estatísticas a caminho do Admin. A produção recebe as duas com a versão. |
| Analytics Engine | Um conjunto de dados por site | Precisa dos segredos `ANALYTICS_*` para ser lido de volta |

## E-mail

- **Os códigos de acesso** saem pela Resend, de um subdomínio reservado para o Fluent ([0107](../decisions/0107-resend-emails-sign-in-codes.md)).
  Mantenha desligado o rastreio de abertura e de cliques da Resend, porque o e-mail do código não promete nenhum dos dois.
- **O Email Routing** está ligado no domínio raiz: uma regra encaminha um endereço de `barolab.dev` para a caixa de e-mail do
  dono, e a regra de captura geral existe mas está desligada. É o e-mail do dono, não do Fluent. Mudar o domínio de lugar leva isso junto.

## Fora da Cloudflare, mas necessário para mudar

| Onde | O que precisa bater | Por quê |
| --- | --- | --- |
| Google Cloud, cliente OAuth | URIs de redirecionamento `https://fluent.barolab.dev/api/v1/auth/google/callback` e a do staging; domínio autorizado `barolab.dev` | Sem elas o login com Google (e o Admin inteiro) falha ([google-sign-in.md](google-sign-in.md)) |
| Resend | O domínio de envio verificado e uma chave de API limitada a enviar | Códigos por e-mail |
| GitHub | Ambiente `production` (só a main, o dono aprova), ambiente `staging-security`, segredos do repositório citados em `.github/workflows/` | A trava da versão e as verificações semanais. Não dá para ler da nuvem: confira no GitHub. |
| O Mac do dono | `.fluent/` (arquivos do Wrangler, registros de deploy, tokens de publicação) e a pasta de áudio | O setup e o deploy leem. O Git não guarda. |

## O plano Free e quando olhar de novo

O dono decidiu em 22 de dezembro de 2026 continuar no plano Free da Cloudflare. Nada no Fluent precisa de mais hoje. Olhe de novo
quando acontecer uma destas coisas (os números e o custo de cada mudança estão em [scale.md](scale.md), seção 6 e a tabela da 9.8):

- **Antes de um lançamento público** (imprensa, uma publicação que pode se espalhar): deixe o Workers Paid pronto para ligar, e
  defina o teto diário de cadastros em Admin > Overview como freio.
- **Cerca de 4.000 alunos por dia**, metade das 100.000 requisições diárias grátis, ou qualquer dia que termine em erro 1027.
- **D1 com 250 MB**, cerca de 250.000 contas, agora que o progresso e as estatísticas diárias ficam no armazenamento de cada aluno.
- **Abuso que uma regra de limite de taxa e cinco regras personalizadas não cobrem**, ou a necessidade de um limite maior que 20
  por 10 segundos.
- **Cobrança.** O alerta de orçamento é o único aviso. O R2 é o único produto que cobra além da cota grátis (10 GB-mês, 1 milhão de
  escritas, 10 milhões de leituras) quando há um cartão cadastrado ([0019](../decisions/0019-cost-ceiling.md)).

Uma vez por mês, enquanto o Fluent for pequeno, confira quatro números no painel: requisições do Workers por dia, tamanho do D1,
linhas escritas no D1 por dia e o tempo de CPU do cron de lembretes ([0043](../decisions/0043-scale-measure-before-changing.md)).
Passar para o Workers Paid precisa de uma decisão própria.

## DNSSEC

O DNSSEC assina a zona, para que um resolvedor consiga distinguir uma resposta verdadeira de uma falsa sobre
`fluent.barolab.dev`. É grátis. O dono concordou em 22 de dezembro de 2026 em ligar quando o staging fosse verificado, para
que um problema de nome não seja confundido com uma falha da versão.

**Situação.** Ligado às 19:09 UTC de 22 de dezembro de 2026, em DNS > Settings. A zona está assinada (algoritmo 13, digest tipo 2) e o
Cloudflare Registrar coloca a chave no registro do `.dev` sozinho, o que leva de um a dois dias. Até lá o estado fica *pendente*, o resolvedor
não acha chave no nível de cima e responde como antes, então nada pode quebrar. As primeiras conferências, logo depois de ligar: os dois
sites, as opções de acesso, os registros MX, SPF, DKIM e DMARC e o estado do Email Routing (pronto) responderam pelos resolvedores do Google
e da Cloudflare.

**Validado em 23 de dezembro de 2026 às 12:00 UTC.** O estado era *ativo* e o registro DS estava no nível de cima. Os resolvedores do
Google e da Cloudflare, que conferem as assinaturas, responderam com a marca de dados autenticados e sem erro para os endereços dos dois
sites e para os registros MX, SPF, DKIM, DMARC e de envio. Os dois sites e as opções de acesso responderam, e o Email Routing continuava
*pronto*. Nada precisou ser desfeito.

- **Onde.** O domínio está registrado no Cloudflare Registrar, então a Cloudflare adiciona o registro DS (delegation signer) por
  você: em Domain Registration > Manage Domains > `barolab.dev` > Configuration > Enable DNSSEC (ou DNS > Settings > DNSSEC). O
  registrar percebe a chave nova em um a dois dias, e o estado passa de pendente para ativo.
- **Antes.** Anote os registros (a tabela de [Domínio e DNS](#domínio-e-dns): os dois nomes com proxy, os registros de e-mail, o MX,
  o SPF e o DKIM do Email Routing, os três registros da Resend e o DMARC).
- **Depois.** Em dois resolvedores públicos (por exemplo 1.1.1.1 e 8.8.8.8, pelas páginas de DNS sobre HTTPS deles), peça `A` ou
  `AAAA` dos dois sites e os registros `MX` e `TXT`, e veja as respostas validadas (a marca `AD`). Abra os dois sites. Mande um
  e-mail para o endereço do Email Routing.
- **Desfazer, nesta ordem.** Primeiro desligue o DNSSEC no registrar, o que remove o registro DS. Deixe a Cloudflare continuar
  assinando a zona até o DS expirar em todo lugar: espere uma vez e meia o TTL dele (`dig DS barolab.dev` mostra; para um TTL de
  24 horas, 36 horas). Só então as chaves podem ser removidas. Parar de assinar antes faria todo resolvedor que valida responder
  com erro para o domínio inteiro: os dois sites e o e-mail.

## O que fica desligado de propósito

| Opção | Por que não |
| --- | --- |
| 0-RTT | Um pedido enviado antes do aperto de mão pode ser repetido por outra pessoa. Alguns GETs mudam estado (a renovação da sessão em `/api/v1/me`, o retorno do Google). O ganho é de uns 25 a 30 ms. |
| Auto Minify, Rocket Loader, Polish, Mirage | Os arquivos do Fluent têm o nome dos próprios bytes e são conferidos contra ele. Qualquer mudança na borda faria uma cópia falhar na conferência, e a Content Security Policy recusa scripts que a Cloudflare injeta. |
| Early Hints | Precisa de cabeçalhos `Link` e ajuda só na primeira visita; o service worker e a página na borda já cobrem as aberturas do app. É uma configuração da zona, então não dá para testar só no staging. |
| Speed Brain | Busca a próxima página antes. O Fluent troca de tela dentro de uma página só, então não há o que buscar, e cada requisição a mais gasta o dia grátis. |
| Smart Placement | Veja [Os Workers](#os-workers). |
| Smart Tiered Cache, Argo, Cache Reserve | Pouco ou nada a ganhar: a página está na borda e os arquivos são imutáveis e pequenos. Argo e Cache Reserve são pagos. |
| `cross_version_cache` | Manteria o `/sw.js` e a página vivos entre deploys, o que quebra a saída de emergência ([0306](../decisions/0306-learner-page-at-the-edge.md)). |
| Bot Fight Mode | Veja [Segurança](#segurança). |

## Vale mudar, e não foi feito

- **Turnstile.** Grátis. Ligue se aparecer abuso nos cadastros ou antes de um lançamento público: crie um widget Managed para os
  dois endereços e dê as chaves a cada site com `setup:cloudflare` (`--turnstile-site-key`, `--turnstile-secret`).
- **Tokens da conta.** Dê a cada token só o que o trabalho dele precisa, e uma validade. O `setup:promote` pede o modelo Edit
  Cloudflare Workers mais D1 Edit, que é o padrão a seguir ([deploy.md](deploy.md#publish-to-production-from-staging-decision-0081)).
- **Segredos que existem só na Cloudflare.** O setup gera `OTP_PEPPER`, `SESSION_PEPPER` e `VAPID_PRIVATE_KEY` e nunca os grava
  em disco, e a Cloudflare não mostra um segredo de novo. Numa conta nova eles são novos, então todo aluno sai da sessão uma vez e
  as inscrições de notificação precisam ser refeitas. O progresso não se perde ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)).

## Onde os registros e a conta discordam

| Registro | Diz | A conta em 22 dez 2026 |
| --- | --- | --- |
| [0456](../decisions/0456-staging-beacon.md), [deploy.md](deploy.md#own-domain-0123) | Desligar o Web Analytics só no staging | Desligado nos dois endereços, ampliado em 22 dez (a mesma Content Security Policy recusa o script na produção) |
| [0014](../decisions/0014-open-sign-up-and-abuse-protection.md) | Existe uma regra WAF de limite de taxa em `/api/v1/auth/*` | Não existia nenhuma. Criada em 22 dez. |
| [0014](../decisions/0014-open-sign-up-and-abuse-protection.md), [deploy.md](deploy.md#protection-against-abuse-decision-0014) | O Turnstile protege as telas de e-mail | Nenhum widget; a verificação humana está desligada nos dois sites |
| [deploy.md](deploy.md#own-domain-0123) | Os registros do remetente são `send.fluent`, `resend._domainkey.fluent` e `_dmarc.fluent` | `send.fluent`, `rsend.fluent` e `resend._domainkey.fluent`; o DMARC é `_dmarc` na raiz |
| [0073](../decisions/0073-getting-the-most-from-http3.md) | HTTP/3, 0-RTT, Early Hints e regras de compressão precisam de um domínio personalizado | Agora existe um. HTTP/3 e compressão automática estão ligados; os outros foram pesados e deixados desligados (veja acima). |
| [0237](../decisions/0237-admin-analytics.md), [0242](../decisions/0242-owner-alerts.md) | O Admin lê o Analytics Engine; alertas pelo Telegram | Os segredos `ANALYTICS_*` e `TELEGRAM_*` não estão definidos em nenhum dos dois sites |
| [0306](../decisions/0306-learner-page-at-the-edge.md) | A página do aluno fica na borda | Só no staging, até a versão de produção |

## Uma conta nova, passo a passo

Nunca foi feito de ponta a ponta. Ensaie numa conta Cloudflare sobressalente antes de confiar nisto.

1. **Domínio.** Adicione o domínio à conta nova (ou transfira o registro), espere ficar ativo e refaça os registros de e-mail
   (Email Routing, Resend) e as regras de e-mail do dono. Mantenha os mesmos endereços: um celular guarda o app sob o endereço de
   onde ele veio, e não consegue seguir uma mudança para outro ([0123](../decisions/0123-fluent-has-its-own-address-and-the-old-one-stays.md)).
2. **Configurações da zona, à mão**, nesta ordem: Always Use HTTPS ligado, TLS mínimo 1.2, a regra de limite de taxa, a
   Configuration Rule que desliga o Real User Monitoring, o alerta de DDoS e o de orçamento, Bot Fight Mode desligado, nenhuma
   regra personalizada.
3. **Ferramentas no Mac.** `npm ci`, `npx wrangler login` na conta nova.
4. **Produção, depois staging**, num commit da main que passou no Full: `npm run setup:cloudflare -- --owner <dono> --domain <endereço>`,
   depois o mesmo com `--staging` e `--domain <endereço do staging>`. Cada execução cria D1 e R2, aplica as migrações, faz o deploy,
   define os segredos gerados e publica. Acrescente `--sender`, `--google-json`, `--turnstile-*` conforme precisar. Espere cada
   endereço responder.
5. **Serviços de fora**: URIs de redirecionamento do Google, o domínio e a chave da Resend, ambientes e segredos do GitHub
   (`npm run setup:promote` com um token da conta nova), Telegram se for usado.
6. **Conferir.** `npm run check:parity`, `npm run check:headers`, `npm run check:site -- --staging`, depois um acesso de verdade e
   uma sessão de estudo num celular, depois as tabelas deste guia contra a conta nova.
7. **Dados, só quando for levar alunos de verdade.** O D1 pode ser exportado e importado com o Wrangler. Os arquivos publicados e o
   áudio são refeitos publicando a partir do Mac, que guarda o áudio. Os armazenamentos dos alunos nos Durable Objects não têm
   ferramenta de exportação. Os celulares guardam o próprio progresso e a conta guarda os lotes salvos
   ([0114](../decisions/0114-progress-is-kept-in-the-learners-account.md)), então o plano é uma janela curta em que os celulares
   salvam de novo. Todo o passo 7 nunca foi testado.

O que os alunos percebem: com os mesmos endereços, entrar de novo uma vez e dar a permissão de notificações de novo. Com outro
endereço, uma cópia instalada continua abrindo sem internet mas nunca atualiza ([0500](../decisions/0500-each-site-has-one-address.md)).

## Conferir a conta

```bash
npm run check:parity                     # arquivos do Wrangler, nomes dos segredos, ajustes do Admin em comum
npm run check:headers                    # cabeçalhos de segurança, contra npm run dev
curl -sI https://staging.fluent.barolab.dev/ | grep -iE 'alt-svc|content-encoding|strict-transport'
curl -sI http://staging.fluent.barolab.dev/ | head -1                      # 301 para https
```

Para a zona, abra as páginas do painel citadas em cada tabela e compare. Security rules mostra o limite de taxa, Rules > Overview a
Configuration Rule, Notifications os dois alertas, SSL/TLS > Edge Certificates os valores de HTTPS e TLS, Network a chave do HTTP/3.
