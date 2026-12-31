# Vários clientes (multitenant): levantamento

Levantamento de 02/12/2026, pedido pelo Rafael para quando o INCFlow for vendido a várias empresas. **Só levantamento: nada foi mudado.** A migração fica para depois (ver "Em aberto" em `docs/decisoes.md`).

## Resumo

Hoje o INCFlow funciona para **vários usuários de uma empresa**, mas não para **várias empresas isoladas entre si**. A base foi pensada para isso desde o início (decisões 3 e 9): todas as tabelas têm `tenant_id` e os arquivos ficam em pastas por cliente. O que falta é usar o cliente da pessoa logada em vez de um cliente fixo, ligar o isolamento no banco e criar o cadastro de clientes.

Uma segunda empresa cadastrada hoje veria e alteraria os dados da primeira.

## O que já está pronto

| Item | Situação |
|---|---|
| `tenant_id` nas tabelas | Em todas as 22 tabelas de dados, com chave estrangeira para `tenants` |
| Índices | Os principais começam por `tenant_id` (`processos (tenant_id, codigo)`, `organizacoes (tenant_id, nome)`) |
| Arquivos | Storage organizado em `tenants/<tenant_id>/…` (gravações, telas, anexos, áudio das entrevistas) |
| Pessoa ligada ao cliente | `pessoas.tenant_id` existe e a sessão carrega a pessoa (`pessoaLogada`) |
| Níveis de acesso | admin, gestor e comum, por pessoa |
| Row Level Security | Ligado nas tabelas, mas **sem políticas**: bloqueia o acesso anônimo e deixa passar a chave de serviço (ver abaixo) |

## O que falta

### 1. O cliente fixo no servidor (o maior trabalho)

`lib/server/supabase.ts` define `TENANT_PADRAO` (variável `FLUXI_TENANT_ID` ou um UUID fixo) e **todo o servidor usa esse valor**: 213 ocorrências em 22 arquivos.

| Arquivo | Ocorrências |
|---|---|
| `lib/server/pops.ts` | 20 |
| `lib/server/regras.ts` | 19 |
| `lib/server/entrevistas.ts` | 19 |
| `lib/server/processos.ts` | 18 |
| `lib/server/gravacoes.ts` | 15 |
| `lib/server/conexoes.ts` | 14 |
| `lib/server/anexos.ts` | 12 |
| `lib/server/referencias.ts`, `publicacao.ts` | 10 cada |
| `lib/server/organizacoes.ts`, `areas.ts` | 9 cada |
| `lib/server/telas.ts`, `pessoas.ts`, `fluxogramas.ts` | 8 cada |
| `lib/server/perfil.ts`, `exclusao.ts` | 7 cada |
| `lib/server/previa.ts` (5), `versoes.ts` (4), `transcricao.ts` (3), `reparo.ts` (3), `criador.ts` (2), `contexto-do-processo.ts` (2) | 19 |

**Como mudar:** cada função do servidor passa a receber o cliente (ou a pessoa logada) e filtra por ele. A forma mais segura é um "contexto do cliente" criado na rota a partir da pessoa logada (`pessoa.tenant_id`) e passado adiante, em vez de cada função buscar sozinha. `TENANT_PADRAO` deixa de existir (o compilador aponta tudo o que esquecer).

**Rotas que hoje não leem a pessoa logada:** 59 das 96 rotas de API confiam só no porteiro (`proxy.ts`, que confere o cookie) e não chamam `pessoaLogada`. Elas vão precisar chamar, para saber o cliente. Entre elas: processos, POPs, áreas, organizações, fluxogramas, gravações, telas, referências, transcrições e IA.

**Pontos de atenção:**
- **Páginas públicas** (`/p/`, `/f/`, `/pr/`, `/api/publico/…`): não têm pessoa logada. O cliente vem do próprio link: o `link_publico` já é único no banco inteiro, então basta ler o `tenant_id` da linha encontrada e usar nas consultas seguintes (versões, arquivos, conexões, Mapa de conexões).
- **IDs vindos da URL:** hoje uma consulta por `id` também filtra por `TENANT_PADRAO`. Trocando pelo cliente da sessão, um ID de outro cliente passa a dar "não encontrado", que é o comportamento certo. Conferir em especial: mover ou copiar (processo e POP), referências entre processos, Mapa de conexões (vincular processo de outro cliente tem de falhar), anexos e arquivos.
- **Storage:** os caminhos usam `TENANT_PADRAO` (`tenants/<tenant>/…`). Trocar pelo cliente da sessão. Conferir que a URL assinada só é gerada para arquivo da pasta do próprio cliente.
- **Rotinas sem pessoa:** reanálise da entrevista, reparo de dados, convites por e-mail. Usam o `tenant_id` da própria linha.

### 2. Isolamento no banco (segunda trava)

A decisão 9 previa Row Level Security com `SET LOCAL app.tenant_id` em cada transação. Hoje o servidor usa a **chave de serviço** do Supabase (`SUPABASE_SERVICE_ROLE_KEY`), que passa por cima do RLS. As tabelas têm o RLS ligado, mas nenhuma política.

Opções, da mais simples para a mais forte:
1. **Só na aplicação** (passo 1) e testes automáticos que tentam ler e alterar dados de outro cliente e precisam falhar. É o mínimo para vender.
2. **Políticas por cliente com um papel próprio:** criar políticas `tenant_id = current_setting('app.tenant_id')::uuid` e acessar o banco com um papel sem `bypassrls`, definindo `app.tenant_id` em cada pedido (por função no Postgres ou conexão direta). O cliente JS do Supabase não define variáveis de sessão por pedido; isso pede uma mudança no jeito de acessar o banco.
3. **Login do Supabase (JWT) com o `tenant_id` no token** e políticas lendo o token. Seria trocar o login próprio (decisão 50).

Recomendação: (1) agora; (2) antes de ter muitos clientes ou dados sensíveis de terceiros.

### 3. Pessoas e login

- `pessoas.email` é **único no banco inteiro**: uma pessoa só pode estar em um cliente. A decisão 3 previa uma pessoa em vários clientes (tabela de vínculos). Decidir: (a) manter um cliente por e-mail (mais simples; a pessoa usa outro e-mail em outro cliente) ou (b) vínculo pessoa–cliente e escolha do cliente após o login.
- A sessão (`lib/auth/sessao.ts`) guarda só e-mail, versão e validade. O cliente vem da pessoa, consultada a cada pedido (`pessoaDaSessao`). Com (b), a sessão precisa guardar o cliente escolhido.
- Níveis: hoje "admin" é admin do único cliente. Com vários clientes, separar **admin do cliente** de **admin da plataforma** (quem cria clientes, vê o Painel da Maia de todos, mexe em limites).
- Limite de tentativas de login (`login_limites`) é por e-mail e IP; continua valendo.

### 4. Cadastro de clientes

Não existe. Falta:
- criar o cliente (nome, identificação) e o primeiro administrador, que recebe o convite por e-mail;
- tela da plataforma para listar clientes, suspender e ver uso;
- o que acontece com os dados quando um cliente sai (exportar e apagar: as tabelas já têm `on delete cascade` para `tenants`; o Storage precisa ser apagado à parte).

### 5. Custos, limites e chaves de IA

- As chaves da OpenAI (voz da Maia) e da Anthropic (análise, supervisor, fluxograma, consultas) são **únicas** para a plataforma. O custo de cada entrevista já é medido (métricas), mas não é somado por cliente.
- A tabela `uso_ia` existe (com `tenant_id` e créditos), mas **não é usada** pelo código hoje.
- Falta: registrar o uso por cliente, cota por cliente (minutos de voz, análises, fluxogramas) e bloqueio ao estourar.
- A OpenAI limita as **sessões de voz simultâneas** por conta (cada versão do GPT-Live tem limite próprio). Com muitos clientes ao mesmo tempo, medir e pedir aumento; avisar a pessoa quando não houver vaga, em vez de falhar.

### 6. Textos e configurações presos à INC

O produto precisa falar o nome de cada cliente. Encontrado no código:

| Onde | O que |
|---|---|
| `lib/server/entrevistas.ts` | `COM_QUEM = 'com o Rafael Brasil, na área de processos da Ínqui'` (a Maia se apresenta assim para todos) |
| `lib/server/entrevistas.ts` | "O nome da empresa é Ínqui…" na instrução de voz; `comoSeFala` troca INC por Ínqui |
| `lib/server/entrevistas.ts`, `lib/server/regras.ts`, `lib/server/ia.ts` | "O nome da empresa se escreve INC (na transcrição pode aparecer Ínqui)" nas análises e no fluxograma |
| `lib/server/ia.ts`, `lib/drawio.ts` | "Biblioteca de Processos da INC", "Elementos de fluxograma da INC" |
| `components/EditorDrawio.tsx` | "Refazer no padrão INC" |
| `lib/regras/pdf.ts` | autor do PDF: `'INC'` quando não há organização |
| `app/app/maia/page.tsx` | "O nome da empresa é dito como se fala: Ínqui" |

**Como mudar:** dados do cliente no cadastro (nome escrito, como se fala, quem a Maia representa, área de processos, nome da biblioteca de elementos) e o texto montado a partir deles. Vale o princípio da decisão 167: nada fixo de um cliente ou de um segmento.

Também: as variáveis `INC_AUTH_SECRET`, `INC_APP_URL` e `INCFLOW_*` e as chaves `incflow:` no navegador têm "INC" no nome; não atrapalham o funcionamento, só a marca. A marca INCFlow (logos) é do produto e continua.

## Plano proposto (quando formos fazer)

1. **Contexto do cliente no servidor:** a rota lê a pessoa logada e passa o cliente para as funções; páginas públicas leem o cliente do link; rotinas usam o da linha. Remover `TENANT_PADRAO`. *Maior parte do trabalho.*
2. **Testes de isolamento:** dois clientes de teste no banco; para cada rota, tentar ler, alterar, mover, vincular e baixar arquivo do outro cliente, e esperar 404 ou 403.
3. **Pessoas e login:** decidir um cliente por e-mail ou vínculo pessoa–cliente; separar admin do cliente e admin da plataforma.
4. **Cadastro de clientes** e primeiro administrador.
5. **Textos presos à INC** viram dados do cliente.
6. **Uso e limites de IA por cliente** (usar `uso_ia`).
7. **Isolamento no banco** (políticas com papel próprio), opção 2 acima.

Migrações (passos 3, 4, 6 e 7) são aplicadas pelo Rafael no SQL editor do Supabase.

## Riscos

- **Esquecer um filtro:** o risco principal. O compilador ajuda ao remover `TENANT_PADRAO`, e os testes de isolamento (passo 2) são obrigatórios antes do primeiro cliente novo.
- **Dados atuais:** tudo está no cliente padrão (`00000000-0000-4000-8000-000000000001`), que passa a ser a INC. Nada precisa ser movido.
- **Links públicos já publicados** continuam valendo (o link já identifica a linha).
