# Login por código de e-mail (decisão 50)

Sem senha: a pessoa digita o e-mail corporativo (de qualquer domínio, decisão 148), recebe um código de 6 dígitos por e-mail, digita o código e entra. A sessão dura 6 horas. Só entra quem um administrador cadastrou em **Pessoas e acessos**. Segue a especificação do login do Atylux, já com as correções da auditoria de 06/11/2026.

## Como funciona

| Parte | Faz |
|---|---|
| Servidor (`lib/server/login.ts`) | gera o código, guarda só o hash (sha256 de e-mail + código + segredo), valida, controla validade (10 min), tentativas (5), carência (60 s), uso único e limites por IP e por e-mail, e emite a sessão |
| Banco (`supabase/migrations/0018_login.sql`) | `pessoas`, `login_codigos`, `login_limites` e as funções atômicas `login_gravar_codigo`, `login_consumir_tentativa`, `login_usar_codigo` e `login_contar` (só o servidor pode chamá-las) |
| Carteiro (`lib/server/carteiro.ts` e `lib/server/emails.ts`, decisão 273) | confere o e-mail e o formato do código, monta a mensagem e entrega por SMTP numa caixa do Outlook; não gera, não valida o código e não guarda nada |
| Porteiro (`proxy.ts`) | antes de toda página e rota: sem cookie válido, página vai para `/login?next=…` e API responde 401; escrita na API só vinda do próprio site (senão 403); sem `INC_AUTH_SECRET` em produção, 503 em tudo |
| Rotas | toda rota de dados confere a sessão de novo, agora com o banco (a pessoa ainda existe? a sessão não foi revogada?) |
| Sessão (`lib/auth/sessao.ts`) | cookie `inc_sessao` (HttpOnly, Secure em produção, SameSite=Lax, 6 h) com o token `payload.assinatura` (HMAC-SHA256) |

Rotas: `POST /api/auth/solicitar` `{ email }`, `POST /api/auth/validar` `{ email, codigo }`, `GET /api/auth/eu`, `POST /api/auth/sair`. Abertas sem login: `/login`, `/api/auth/*`, as páginas públicas (`/p/`, `/f/`, `/pr/`, `/api/publico/*`) e os arquivos estáticos por extensão.

Detalhes de segurança:
- E-mail sem cadastro recebe 404 com "Este e-mail não está cadastrado no INCFlow…" (decisão 147; antes a resposta era igual à de quem tem cadastro). Os limites por IP (5 a cada 10 min) e por e-mail (5 por hora) valem antes da consulta, o que freia quem tentar descobrir e-mails cadastrados.
- A tentativa é consumida antes de comparar, num comando só: com pedidos em paralelo, no máximo 5 passam (testado no banco com 20 em paralelo).
- Comparações em tempo constante; código com gerador criptográfico; o código de uma pessoa não vale para outra.
- "Sair", remover a pessoa ou mudar o nível dela incrementa `versao_sessao`: os tokens antigos param de valer.
- O destino depois do login (`next`) só aceita caminhos do próprio site.
- Trocar o `INC_AUTH_SECRET` derruba todas as sessões (botão de pânico).

## Configuração (antes de promover para produção)

Sem isso, em produção o app inteiro responde 503 e ninguém consegue entrar.

> Desde 18/12/2026 (decisão 273) o e-mail sai direto do servidor, por SMTP, com usuário e senha de uma caixa do Outlook. O Pipedream, que fazia esse papel desde 09/11/2026, foi descontinuado.

1. **Gerar o segredo das sessões**, por exemplo com `openssl rand -base64 48`: `INC_AUTH_SECRET`. Nunca sai do servidor.
2. **Preparar a caixa que envia** (de preferência uma caixa de serviço, como `nao-responda@…`), no Microsoft 365:
   - a caixa precisa ter o **SMTP AUTH** ligado (centro de administração do Microsoft 365 → Usuários → a caixa → Email → Gerenciar aplicativos de email → "SMTP autenticado");
   - o tenant não pode estar bloqueando o SMTP AUTH para todos, e a conta não pode exigir MFA no login por senha (os "Padrões de segurança" do Entra bloqueiam);
   - **atenção:** a Microsoft desliga por padrão a autenticação básica do SMTP no fim de dezembro de 2026. O administrador ainda pode religar, e a remoção definitiva será anunciada para o 2º semestre de 2027. Quando parar de vez, o envio passa para o Graph API (a troca fica só em `lib/server/carteiro.ts`).
3. **Na Vercel** (Settings → Environment Variables, em *Production* e *Preview*): `INC_AUTH_SECRET`, `SMTP_USUARIO` (o endereço da caixa) e `SMTP_SENHA` (a senha dela, marcada como *Sensitive*). Opcionais: `SMTP_REMETENTE` (outro endereço no "De", se a caixa tiver "Enviar como" nele), `SMTP_HOST` (padrão `smtp.office365.com`) e `SMTP_PORTA` (padrão 587, com STARTTLS obrigatório). As antigas `AUTH_MAILER_URL`, `AUTH_MAILER_SECRET`, `CONVITE_MAILER_URL` e `CONVITE_MAILER_SECRET` não são mais lidas e podem ser apagadas.
4. **Cadastrar o primeiro administrador** no banco (depois disso, os outros pela tela "Pessoas e acessos"):
   ```sql
   insert into pessoas (tenant_id, nome, email, nivel)
   values ('00000000-0000-4000-8000-000000000001', 'Nome Sobrenome', 'nome.sobrenome@meuinc.com.br', 'admin');
   ```

O e-mail do código segue o modelo da INC (`docs/login-email-codigo.html`, para visualizar): gradiente da INC, código em destaque, à prova do Outlook desktop e sem link. Vai também em texto simples, para quem lê e-mail sem HTML. Diferente do envio pelo Graph API, o SMTP não tem como pedir "sem cópia nos Itens Enviados": a cópia pode ficar na caixa de serviço. O código vale 10 minutos e uma vez só, então a cópia não serve para entrar depois; mesmo assim, deixe a caixa só com quem administra a plataforma.

Se o envio falhar, o log do servidor diz a causa provável: usuário ou senha recusados, SMTP AUTH desligado na caixa ou no tenant, autenticação básica recusada pela Microsoft (`5.7.30`) ou falta de "Enviar como" no remetente.

Os convites para entrevista com a Maia saem pela mesma caixa: veja `docs/convites.md`.

## Desenvolvimento

- `npm run dev` sem `INC_AUTH_SECRET`: o app abre sem login (só em desenvolvimento).
- Com `INC_AUTH_SECRET` e sem `SMTP_USUARIO`/`SMTP_SENHA`: o código sai no log do servidor (nunca na resposta). Em produção isso é proibido (503).
- Carteiro fora do ar (decisão 191): o código continua valendo e sai no log do servidor (Vercel → Logs, linha `[login] falha ao enviar o código`), com o e-mail da pessoa. A tela avisa para pedir o código a um administrador. Com o e-mail funcionando, o código nunca vai para o log.

## Testes (09/11/2026)

- Funções do banco no Postgres de verdade (dados de teste, apagados no fim): carência, cinco tentativas, 20 validações em paralelo (só 5 consumiram), uso único, vencimento, limites por janela, e a recusa para quem não é o servidor.
- Servidor (43 verificações, banco simulado): os critérios de aceite 1 a 17 da especificação, os limites por IP e por e-mail e as regras do cadastro de pessoas.
- Porteiro com o app em modo produção (19): 503 sem segredo, redirecionamento com o destino, 401 na API, estáticos e páginas públicas abertos, "/api/x/qualquer.svg" bloqueado, Origin de outro site 403, cookie adulterado, de outro segredo ou vencido.
- Telas (25): login em duas etapas, erros, carência do reenviar, destino, "Trocar e-mail", destino para fora, menu com nome e Sair, "Pessoas e acessos" só para administrador, cadastro, mudança de nível e remoção com confirmação, sessão que acaba no meio, celular.
