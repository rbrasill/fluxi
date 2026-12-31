# Fluxi — Registro de Decisões

Registro das decisões de arquitetura e produto tomadas durante o planejamento.

| # | Data | Tema | Decisão | Status |
|---|---|---|---|---|
| 1 | 2026-09-28 | Back-end | Node.js com TypeScript | Aceita |
| 2 | 2026-09-28 | Framework da API | Express | Aceita |
| 3 | 2026-09-28 | Arquitetura | Plataforma multitenant desde o início | Aceita |
| 4 | 2026-09-28 | Transcrição | AssemblyAI | Aceita |
| 5 | 2026-09-28 | Fluxogramas | draw.io em modo embed via `embed.diagrams.net` | Aceita |
| 6 | 2026-09-28 | POP | Modelo POP v3 como padrão da plataforma (ver `docs/modelo-pop.md`) | Aceita |
| 7 | 2026-09-30 | LLM de extração | Claude Sonnet 5.5 (`claude-sonnet-5-5`) via API da Anthropic (antes: Sonnet 5). Desde 16/12/2026 o fluxograma usa o Opus 5.5 com esforço alto (decisão 255) | Aceita |
| 8 | 2026-09-28 | Fluxograma | XML do draw.io gerado direto, com a biblioteca de estilos BPMN (ver `docs/fluxograma.md`) | Aceita |
| 9 | 2026-09-28 | Banco de dados | ~~MySQL~~ → PostgreSQL 17 na Absam (absam.io) | Aceita |
| 10 | 2026-09-28 | Fluxograma | Todo fluxograma gerado é editável antes de publicar: editor draw.io, ajuste por instrução e versões (ver `docs/fluxograma.md`) | Aceita |
| 11 | 2026-09-28 | Infra do MVP | Supabase (Postgres + Storage) para MVP e testes; Postgres 17 na Absam fica para produção | Aceita |
| 12 | 2026-09-29 | Front-end e hospedagem | Next.js (React + TypeScript) no front; back em Node.js (Express); Vercel para front e API, worker à parte | Aceita |
| 13 | 2026-09-29 | MVP: API e IA | API do MVP em rotas do Next.js (sem login, tenant padrão); IA por créditos, com criação manual sempre disponível | Aceita |
| 14 | 2026-09-29 | Gravação de tela | Gravação no navegador com janela flutuante (Document PiP) e botão "Incluir esta tela no POP" (ver `docs/gravacao-tela.md`) | Aceita |
| 15 | 2026-09-29 | POP | Editor de POP e geração do DOCX no Modelo POP v3 (docxtemplater), com as telas da gravação como passos ilustrados | Aceita |

---

## 1. Back-end em Node.js
Uma linguagem só (TypeScript) no front e no back, com tipos compartilhados entre eles.

## 2. Express como framework da API
Escolhido por ser familiar. Complementos: `multer` (uploads), Zod (validação), `helmet`, `cors`, `express-rate-limit`, `pino-http`.

## 3. Multitenant desde o início
- Banco compartilhado com coluna `tenant_id` em todas as tabelas de dados. Isolamento na aplicação e reforçado por Row Level Security no Postgres (ver decisão 9).
- Usuário pode pertencer a vários tenants (tabela `Membership`).
- Arquivos, jobs de fila, integrações e limites de uso sempre separados por tenant.

## 4. Transcrição com AssemblyAI
- Recursos: `speaker_labels`, `language_code: 'pt'`, timestamps, `word_boost` por tenant, redação de PII.
- Fluxo assíncrono via webhook, validado por segredo.
- Uso contabilizado por tenant; a transcrição é apagada no AssemblyAI depois de salva no Fluxi.

## 5. draw.io via `embed.diagrams.net`
- Editor em iframe (`embed=1&proto=json`), com comunicação por `postMessage`.
- Fluxo: `init` → `load(xml)` → `autosave`/`save` → `export(png/svg)` para o POP.
- O XML fica no banco do Fluxi (PostgreSQL) (com `tenant_id` e versão); o draw.io não armazena nada.
- Licença Apache 2.0.
- **Futuro:** migrar para draw.io auto-hospedado (`jgraph/docker-drawio`) quando clientes exigirem que os diagramas não saiam da infraestrutura do Fluxi.

## 7. Claude Sonnet 5.5 via API da Anthropic
- Modelo `claude-sonnet-5-5` pelo SDK oficial `@anthropic-ai/sdk` (US$ 2 / US$ 10 por MTok de entrada/saída, mesmo preço do Sonnet 5, que era a escolha anterior).
- Comparação (set/2026): Haiku 4.5 US$ 1/5 (mais barato, erra mais em reuniões longas); Opus 5.5 US$ 4/20 (desnecessário). Custo estimado por fluxograma de uma reunião de 1 h: ~US$ 0,09.
- Fallback no servidor (`fallbacks: "default"`) para recusas indevidas do filtro de segurança.
- Chave com workspace: `ANTHROPIC_API_KEY` + `ANTHROPIC_WORKSPACE_ID`.
- Descartado o LLM Gateway do AssemblyAI: não oferece o Sonnet 5, e o Sonnet 4.6 de lá custa US$ 3 / US$ 15.
- Saída estruturada (`output_config.format`) com o `PopSchema`, validada com Zod.
- Batch API (-50%) para extrações sem urgência; cache de prompt para instruções e schema fixos.
- Extração isolada em `packages/ai` (`extrairPop(transcricao)`) para permitir troca de modelo/fornecedor.
- Estimativa: ~US$ 0,08 de LLM + ~US$ 0,23 de transcrição por hora de reunião.
- LGPD: Anthropic passa a ser processadora de dados (incluir nos termos).

## 9. Banco de dados PostgreSQL 17 (Absam)
- **Troca:** o MySQL da HostGator (5.7.44, fora de suporte desde 2023, sem RLS/CTEs/`CHECK`) foi descartado. O banco do Fluxi será **PostgreSQL 17 hospedado na Absam** (absam.io), com dados no Brasil (bom para a LGPD).
- Credenciais **somente** por variáveis de ambiente (`DATABASE_URL` ou `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`), nunca com valor padrão no código nem versionadas. `.env` fica no `.gitignore`. Conexão sempre com SSL.
- Usuários separados: um dono do schema (migrações) e um da aplicação, **sem** `BYPASSRLS` e sem ser dono das tabelas, com permissões mínimas.
- **Multitenant com duas travas:**
  - toda tabela de dados tem `tenant_id` + índice composto começando por `tenant_id`;
  - camada de repositório que exige o `tenantId` em toda consulta;
  - **Row Level Security** em todas as tabelas de tenant: a aplicação abre a transação com `SET LOCAL app.tenant_id = '...'` e as políticas filtram por `tenant_id = current_setting('app.tenant_id')::uuid`;
  - testes automáticos que tentam ler/alterar dados de outro tenant e precisam falhar.
- Recursos usados: `uuid` (`gen_random_uuid()`), `JSONB` para FluxoSchema/PopSchema, `CHECK` para regras simples, `timestamptz`, busca textual com dicionário `portuguese`. Futuro: `pgvector` para busca semântica, se a Absam permitir a extensão.
- ORM: a definir (Prisma ou Drizzle; Drizzle facilita o `SET LOCAL` por transação para o RLS).
- Pontos a verificar na Absam: se é banco gerenciado ou VPS, backups automáticos (e retenção), limite de conexões (usar pool/PgBouncer se for baixo), acesso remoto com SSL, extensões disponíveis.
- Arquivos (áudio, vídeo, imagens) não ficam no banco: vão para um storage de objetos, com o caminho salvo no Postgres.

## 11. Supabase no MVP e nos testes
- Banco (Postgres, com RLS) e arquivos (Supabase Storage) do MVP ficam no Supabase. A produção segue prevista no Postgres 17 da Absam (decisão 9); o schema é Postgres puro, então a migração é direta.
- Evitar prender o código ao Supabase: migrações em SQL versionadas no repo, acesso ao banco pelo ORM via connection string e storage atrás de uma interface (`packages/core/storage`), para trocar por S3/Absam depois.
- Storage: buckets privados, caminho `tenants/{tenant_id}/...`, acesso só por URLs assinadas geradas pela API.
- A chave `service_role` fica só no back-end (API/worker), nunca no front-end.
- Configuração pelo conector Supabase (MCP) ou pela Management API (HTTPS); a porta 5432 não é acessível do ambiente de desenvolvimento em nuvem.

## 12. Next.js no front, Node.js + Express no back
- **Motivo:** o Fluxi será um produto com páginas públicas (landing, preços, cadastro de empresas, links públicos de POP/fluxograma), que precisam de SEO e carregamento rápido. O Next.js atende o site público e o app no mesmo projeto. Vite foi considerado e descartado por esse motivo.
- **Front-end:** Next.js (App Router) com React e TypeScript, usado **só como front**:
  - páginas públicas renderizadas no servidor (SEO);
  - área logada (`/app/...`) com componentes de cliente; o editor draw.io e o gravador de tela/áudio carregam só no navegador (`"use client"` + import dinâmico);
  - login com Supabase Auth via `@supabase/ssr` (sessão em cookie httpOnly, rotas protegidas no middleware).
- **Sem API Routes/Server Actions para regra de negócio:** toda regra fica na API Express, para não haver duas APIs. O Next pode usar rotas próprias só para coisas de front (ex.: callback do login).
- **Back-end:** Node.js + Express (decisão 2); tipos e schemas compartilhados em `packages/core`.
- **Variáveis do front** usam o prefixo `NEXT_PUBLIC_` (só URL e chave `anon` do Supabase). As secretas ficam só no back.
- **Hospedagem no MVP:**
  - Vercel: Next.js e API Express (como funções);
  - uploads de áudio e vídeo vão direto do navegador para o Supabase Storage, com URL assinada gerada pela API (a Vercel limita requisições a ~4,5 MB);
  - worker (fila, ffmpeg, IA, geração de POP e fluxograma) roda fora da Vercel, num processo contínuo (Railway, Render ou Fly.io). Fila a definir: BullMQ + Redis ou `pgmq` no Supabase.

## 13. MVP: API nas rotas do Next.js, sem login, IA por créditos
- **API:** no MVP, as rotas ficam em `app/api/*` (Next.js, funções na Vercel), para um único deploy. A regra de negócio fica em `lib/server/*`, sem depender do Next, para ser movida para o Express (decisão 2) quando o worker e a API separada entrarem.
- **Sem login por enquanto:** tudo usa um tenant padrão (INC). O acesso ao Supabase é só pelo servidor, com a chave `service_role`; RLS ligado e sem políticas, então a chave pública não lê nada. Login e RLS por membro entram depois.
- **Fluxogramas no Supabase:** tabela `fluxogramas` (XML, FluxoSchema, origem `manual`/`ia`/`modelo`, miniatura). Migração em `supabase/migrations/0001_fluxogramas.sql`.
- **IA por créditos** (suspenso pela decisão 20)**:** cada empresa tem `creditos_ia`. Gerar fluxograma custa 1 crédito; transcrever áudio, 1. Débito atômico no banco (`debitar_creditos`) e registro em `uso_ia`. Sem créditos, a IA fica bloqueada e o usuário continua **criando manualmente**.
- **Três jeitos de gerar com IA:** descrição do processo, transcrição colada/arquivo (.txt, .vtt, .srt) e áudio/vídeo (vai para o Storage, é transcrito pelo AssemblyAI e segue para a IA).
- **Geração:** Claude Sonnet 5 devolve o FluxoSchema (saída estruturada) e o código monta o XML com os estilos da biblioteca BPMN INC (`lib/fluxo/`), já editável no draw.io.

## 14. Gravação → POP + fluxograma (AssemblyAI barato)
- **Modelo de transcrição:** `universal-3-5-pro` com fallback `universal-2` (padrão do AssemblyAI para arquivo gravado). US$ 0,21/h, português com sotaque brasileiro. Diarização (`speaker_labels`) +US$ 0,02/h. Nenhum outro add-on pago (PII, entidades, keyterms, resumo).
- **Universal-3.6 Pro não serve aqui:** é só para streaming (tempo real), a US$ 0,45/h. Como a gravação já existe, o arquivo gravado sai por menos da metade do preço.
- **LGPD:** depois de salvar o texto no Fluxi, a transcrição é apagada no AssemblyAI (`DELETE /v2/transcript/{id}`). No plano pago, configurar TTL e opt-out de treino em Data Controls.
- **Fluxo:** um job de transcrição por segmento de 3 min (tempos somados ao início do segmento). O navegador consulta a cada 5 s e cada consulta avança o processamento (sem fila). Quando tudo está transcrito, uma trava atômica no banco garante que só uma requisição chama o Claude, que devolve **POP + fluxograma + instrução de cada tela numa chamada só**, para enviar a transcrição uma vez.
- **Custo:** 3 créditos (transcrição, fluxograma, POP). Numa nova tentativa, as partes já transcritas são reaproveitadas. Custo real aproximado por 1 h de gravação: ~US$ 0,23 de transcrição + ~US$ 0,10 a 0,20 de Claude.

## 15. Processo como pasta
- **Processo** (`processos`) é a unidade de navegação: cada um tem código, nome e área, e reúne as gravações (com a transcrição), os fluxogramas e os POPs dele. A tela inicial é a lista de processos.
- Os itens têm `processo_id`. Quem é criado dentro do processo já nasce nele; o POP herda o processo do fluxograma ou da gravação de origem, e a geração com IA a partir de uma gravação coloca POP e fluxograma no mesmo processo.
- Excluir o processo exclui só a pasta: os itens continuam nas listas de "Todos os itens", sem processo. Assim nada se perde por engano.
- Os itens que já existiam foram migrados: um processo por fluxograma, com o mesmo código e nome, junto dos POPs e gravações ligados a ele (`0005_processos.sql`).

## 16. Organização → Área → Processo → itens
- A navegação (e, com o login, o acesso) segue: **Organização → Área → Processos da área → gravações, fluxogramas e POPs do processo**. A tela inicial passou a ser o Início, centrado no POP (decisão 21).
- **Conta (tenant) ≠ organização:** a conta é quem usa o Fluxi (créditos de IA e, depois, usuários); a organização é a empresa cujos processos são modelados. Uma conta modela várias organizações (`0007_organizacoes.sql`). Nome de área é único dentro da organização; organização só é excluída sem áreas. As áreas que existiam foram para "INC Empreendimentos".
- Todo processo pertence a uma área (`processos.area_id`, obrigatório). O processo pode ser movido de área; a área só pode ser excluída vazia. Nome de área é único por empresa.
- O POP criado num processo já vem com a área preenchida.
- **Acesso (quando entrar o login):** cada pessoa recebe as organizações e/ou áreas que pode ver ou editar (membros por organização e por área), e as consultas e o RLS filtram por elas. Hoje, sem login, todos veem tudo.
- Os processos que já existiam foram para a área "Geral" (`0006_areas.sql`). A coluna texto `processos.area` ficou só por compatibilidade.

## 17. Contas, pessoas e convites
- **Conta (tenant)** é de quem usa o Fluxi; a pessoa que cria a conta é a **dona**. Os créditos de IA são da conta.
- A conta **convida pessoas por e-mail**. Quem convida escolhe o papel (admin vê tudo; membro vê só o liberado) e **quais organizações** o convidado enxerga e pode editar (`membros`, `membro_organizacoes`, `convites`, em `0008_membros_convites.sql`).
- **Uma pessoa pode estar em várias contas:** a própria (com suas organizações) e as em que foi convidada. Ao entrar, escolhe a conta em que vai trabalhar, e tudo (organizações, áreas, processos, créditos) é dessa conta.
- Isso depende do **login**. Recomendação: Supabase Auth (e-mail com link mágico e Google), pois já é o MVP no Supabase e o RLS passa a filtrar por membro. Enquanto não há login, tudo usa a conta padrão INC.

## 18. Marcações na tela (caixa, seta, número, texto, recorte)
- Em cada tela marcada dá para desenhar **caixa, seta, número (ordem dos cliques) e texto**, e **recortar**. Cor padrão vermelha (#E5252A), com amarelo, verde, azul e preto como alternativas. Desfoque ficou de fora por decisão do produto.
- **Onde:** na página da gravação (botão "Marcar" ou clique na imagem) e no passo do POP ("Marcar tela"). A marcação é **da tela da gravação**: editar num lugar muda nos dois e em todo POP que usa a tela.
- **Sem estragar o original:** o print fica intacto; as formas ficam em `gravacao_marcacoes.anotacoes` (pixels da imagem original), para reabrir e editar. Ao salvar, o navegador gera a imagem final (desenhada e recortada, na resolução original) e envia ao Storage; o POP e o DOCX usam essa versão (`imagem_anotada_caminho`, com largura e altura próprias por causa do recorte). A versão anterior é apagada a cada salvamento (`0009_marcacao_anotacoes.sql`).
- **Biblioteca:** react-konva (MIT), carregada só quando o editor abre. Descartado o marker.js (linkware/licença paga).
- **Não é possível** capturar onde a pessoa clicou durante a gravação: o navegador não informa cliques em outros programas. A **sugestão automática da caixa pela IA** (Claude localiza o elemento citado na instrução, ~US$ 0,005 por tela, sempre editável) fica para depois.

## 19. Modelo POP v3 (27/10/2026), PDF e fim dos exemplos
- **Modelo novo:** título "POP - Procedimento Operacional Padrão", ícones nas seções, faixa decorativa, "Históricos de Revisões" e procedimentos só como **print + caixa "Passo N:"** (sem a tabela de nome × tópicos). O template é regenerado do `.docx` original pelo script; trocar o modelo = trocar o arquivo e rodar `npm run modelo-pop`.
- **Campo novo "Elaborado por"** (`pops.autor`): quem criou o POP. Hoje a pessoa preenche; com o login, vem do usuário. Preenche as linhas do histórico sem nome.
- **PDF gerado pelo sistema** com pdfmake (MIT, JavaScript puro), e não por conversão do DOCX: na Vercel não há LibreOffice, e um serviço externo de conversão custaria por arquivo e dependeria de terceiro. O PDF reproduz o modelo (fonte Roboto no lugar da Aptos, que é proprietária). Os dois formatos saem do mesmo conteúdo (`DadosPop`), então mudanças de layout são feitas nos dois geradores.
- **Exemplos removidos:** o fluxograma de amostra ("Exemplo EmCash") e seus arquivos, e os textos de exemplo com nomes de empresa e área nas telas. O que fica são dicas genéricas ("Nome da área").

## 20. Créditos de IA suspensos
- **Por enquanto não há contagem nem limite de créditos.** A IA (gerar fluxograma, transcrever, gerar POP e fluxograma a partir da gravação) funciona sem verificar saldo e sem debitar. Saiu da tela o contador de créditos e os textos de custo.
- O controle de gasto fica nos painéis da Anthropic e do AssemblyAI (limites de uso por conta/workspace).
- **No banco nada foi apagado:** `tenants.creditos_ia`, a tabela `uso_ia` e a função `debitar_creditos` continuam lá, sem uso pelo app, para voltar com a cobrança por créditos quando entrar o plano comercial (substitui a parte de créditos da decisão 13).

## 21. Navegação centrada no POP
- **O produto final é o POP e a gestão dos POPs.** Gravações e fluxogramas são materiais de apoio para chegar ao POP, e a navegação passou a refletir isso; antes, era organizada pela estrutura (organizações, gravações, fluxogramas).
- **Início** (`/app/inicio`, a tela de entrada): números de POPs publicados, em rascunho e processos sem POP; "Continue de onde parou" (rascunhos recentes); processos sem POP, com atalho para documentar; botão "Documentar um processo".
- **Menu:** Início e POPs no topo; "Estrutura" (Organizações, que inclui áreas e processos); "Materiais de apoio" (Gravações, Fluxogramas); "Conta". No celular o menu vira uma barra no topo (antes sumia e não havia navegação).
- **POPs (gestão dos documentos):** busca por nome, identificação, código, área ou processo; filtro por status com contagem; cada linha mostra onde o POP está (organização · área · processo), versão, data, status e download em PDF e DOCX. Todo POP novo nasce num processo: o "Novo POP" pede o processo.
- **Status do POP:** rascunho ou publicado (`pops.status`), com o botão "Publicar" / "Voltar para rascunho" no editor. Ainda não gera versão nova ao publicar.
- **Página do processo começa pelo POP:** sem POP, mostra três caminhos (gravar a tela, recomendado; escrever o POP; começar pelo fluxograma); com POP, o POP em destaque com status e downloads. Gravações e fluxogramas ficam abaixo, como materiais de apoio.
- **Editor do POP:** trilha Organização › Área › Processo (POP sem processo pode ser vinculado ali) e o fluxograma só lista os do mesmo processo.
- **Gravação:** "Nova gravação" a partir do processo já vem com o processo escolhido. Com áudio pronto, a ação principal é gerar o POP com IA; "Criar POP sem IA" fica como secundária.

## 22. Layout do fluxograma gerado pela IA
- **Problema:** o fluxograma gerado pela IA saía embaralhado. Cada nó ia para a coluna da menor distância desde o início, então havia setas voltando para trás e cruzando caixas, textos cortados dentro dos círculos de início e fim e anotações por cima das raias. A biblioteca de estilos já era a da INC (`templates/drawio/biblioteca-estilos.xml`, a mesma do arquivo "instruções drawio"); o problema era o posicionamento.
- **Decisão:** layout em camadas próprio, pensado para raias horizontais (detalhes em `docs/fluxograma.md`): laços separados, coluna pela maior distância, trilhas dentro da raia e setas roteadas pelos corredores. Bibliotecas genéricas de layout (ELK, dagre) não tratam raias e ficariam pesadas no navegador; a do próprio draw.io também ignora raias.
- **Mais fiel à biblioteca:** etiqueta roxa da área, seta com losango na saída, Indicador de Caminho Sim/Não, pergunta do gateway como Caixa de Texto de Condição, "Início"/"Fim" no círculo com o texto embaixo, nota e alerta com os estilos da biblioteca.
- **IA:** o prompt passou a trazer o glossário da biblioteca (quando usar cada tipo de início, fim, link e gateway).
- **Fluxogramas já gerados:** "Refazer no padrão INC" no editor recria o diagrama a partir da estrutura original da IA, com confirmação (perde as edições manuais).

## 23. Pausar e retomar (gravação e POP) e prints anexados no POP
- **Gravação pausável entre sessões.** "Pausar" fecha a parte do vídeo em andamento e a envia na hora (antes, a pausa só segurava o MediaRecorder e a parte ficava na memória até encerrar). Com isso, o que foi gravado até a pausa está salvo mesmo que a aba feche. Na pausa aparece "continuar outro dia": libera a tela e deixa a gravação com status `pausada`.
- **Continuar de onde parou:** `/app/gravacoes/nova?continuar=<id>` reabre a tela e o gravador recebe o tempo já gravado e o índice da próxima parte; o relógio, as partes (`inicio_ms`) e as telas marcadas (`tempo_ms`) seguem em sequência, e o player toca tudo junto. Vale para gravação pausada, não finalizada (aba fechada no meio: status `gravando` sem aba aberta) e até pronta ("Continuar gravando", para acrescentar). A transcrição reaproveita as partes já transcritas. "Finalizar assim" marca como pronta sem compartilhar a tela de novo.
- **Telas novas no POP existente:** quando a gravação já tem POP (gerado pela IA ou criado "com estas telas") e ganha telas depois, a página da gravação oferece "Levar as telas para o POP": entram como passos de um procedimento novo no fim, sem gerar outro POP. Cada tela mostra o selo "No POP".
- **POP retomável no ponto exato.** O editor guarda onde a pessoa está (`pops.posicao`: `{ chave, rotulo }`, ex.: "Passo 3 do procedimento 2"), salvo 2 s depois de mudar de campo e ao sair da página, separado do autosave do conteúdo. "Pausar e sair" salva tudo, guarda a posição e volta ao processo. Os links "Continuar" (processo e Início) abrem com `?retomar=1`: a página rola até o campo, foca e destaca. Sem `?retomar`, um chip "Você parou em…" leva até lá. O Início lista também as gravações pausadas ou não finalizadas.
- **Prints anexados direto no POP.** Em qualquer passo: "Anexar print" / "Trocar print" / "Adicionar passo com print", com três caminhos: capturar uma janela agora (`getDisplayMedia` de um quadro só, encerrado em seguida), colar (botão com `clipboard.read()` ou Ctrl+V com o passo focado) ou escolher arquivo (PNG/JPG/WebP, convertido para PNG). O print pode ser marcado (caixa, seta, número, texto, recorte) como as telas da gravação.
- **Modelo de dados:** a tela do POP fica na mesma tabela das telas marcadas (`gravacao_marcacoes`), agora com dono `gravacao_id` **ou** `pop_id` (`tempo_ms` só nas da gravação) e arquivo em `tenants/<tenant>/pops/<pop>/`. As rotas de anotação e exclusão existem nas duas famílias (`/api/gravacoes/:id/marcacoes/:mid` e `/api/pops/:id/telas/:tid`) sobre o mesmo código (`lib/server/telas.ts`). Remover a imagem de um passo apaga o print do POP (o da gravação fica na gravação); excluir o POP apaga a pasta.

## 24. PDF fiel ao DOCX do modelo
- **Problema:** o PDF não seguia o DOCX. A faixa do topo saía laranja (no Word ela é cinza: o modelo aplica um efeito duotone com a cor do tema e 85% de opacidade); o espaçamento era cerca de 20% mais apertado (os parágrafos vazios que o modelo usa como espaçadores, a entrelinha de 1,5 do cabeçalho, as alturas mínimas e as margens das células não eram reproduzidos); o "negrito" era a Roboto Medium; a numeração dos envolvidos, as bordas e as faixas do histórico diferiam. (O DOCX que parecia "certo" na comparação era de antes do Modelo v3.)
- **Por que continua pdfmake e não conversão do DOCX:** converter com o Word ou o LibreOffice exigiria um servidor com esses programas (a Vercel não tem) ou um serviço pago de terceiro. Em vez disso, o gerador passou a seguir o modelo parágrafo por parágrafo, com as regras do Word medidas no PDF que o próprio Word exporta: linha de 1,222 × fonte × entrelinha, texto no topo da linha, espaçadores, margens de célula (108 twips), alturas mínimas e alinhamento vertical, deslocamentos das âncoras (ícones, réguas, faixa), moldura de 4 pt da logo, listas "1."/"A." com os recuos do modelo, Plain Table 1/2 e Table Grid Light. Conferido contra o DOCX renderizado: posições a poucos pontos e as mesmas quebras de página.
- **Efeitos de imagem do Word** (duotone, opacidade) são "assados" no PNG por `npm run modelo-pop`, lendo os parâmetros do próprio DOCX; se o modelo mudar, o PDF acompanha ao rodar o script.
- **Fonte:** Roboto (OFL), a fonte livre de largura mais próxima da Aptos (3% mais larga; a Inter, que o LibreOffice usa, é 9%). Negrito agora com a Roboto Bold.
- **Se um dia precisar ser idêntico ao Word:** converter o DOCX pelo Microsoft Graph (o Word da própria conta Microsoft 365 da INC gera o PDF) ou por um serviço de conversão; exige configuração no Azure ou custo por arquivo.

## 25. Mover o POP para outra área
- **Decisão:** a área do POP é a do processo dele, então mover o POP leva o **processo inteiro**, com tudo o que tem (os outros POPs, as gravações e os fluxogramas). A janela mostra o que vai junto antes de confirmar. Não há "só este POP": separar um POP do processo deixaria a gravação e o fluxograma dele para trás.
- **Onde:** botão "Mover" no editor do POP e na lista de POPs (`POST /api/pops/:id/mover`). A área pode ser de qualquer organização; o seletor de área da página do processo, que faz a mesma coisa, passou a listar também as áreas das outras organizações.
- **Substituída pela decisão 36** (04/11/2026): o "Mover" do POP passou a levar o POP para **outro processo**; mover para outra área é feito pelo processo (seletor de área ou "Mover ou copiar" na página dele).
- **POP sem processo:** entra num processo da área escolhida, existente ou criado na hora.
- **Campo "Área" do documento:** acompanha a área nova quando estava em branco ou com o nome da área antiga; se a pessoa escreveu outra coisa, fica como está. Vale para todos os POPs do processo, também quando a área muda pela página do processo.

## 26. Confirmações e avisos no próprio site
- **Decisão:** nada de `confirm()`/`alert()` do navegador (mostram "fluxi-khaki.vercel.app diz", fogem do visual e travam a página). `confirmar({ titulo, mensagem, acao, perigo })` e `avisar(titulo, mensagem)` (`components/Dialogos.tsx`) abrem um diálogo do site e devolvem uma Promise; `<Dialogos />` fica no layout raiz e mostra um pedido de cada vez.
- **Comportamento de diálogo nativo:** o foco vai para o botão de ação e volta para quem pediu ao fechar; Esc cancela; Tab circula entre os botões; os atalhos da tela por baixo não recebem teclas (ex.: Delete no editor de marcação). Ações destrutivas têm o botão vermelho. Em tela cheia (editor de fluxograma), o diálogo é desenhado dentro do elemento em tela cheia.
- **Única exceção:** o aviso de "sair da página com alterações não salvas" continua sendo o do navegador; por segurança, nenhum site pode trocar esse.

## 27. Partes da gravação ilegíveis ("Transcoding failed")
- **Defeito:** na troca de parte (a cada 3 min), o gravador fechava o recorder antigo e abria o novo na hora, mas o último pedaço do antigo (até 1 s) só chega depois do `stop()`. Como os dois usavam a mesma lista de pedaços, esse pedaço entrava no começo da parte nova, antes do cabeçalho. Toda parte depois da primeira começava no meio do vídeo: nenhum programa abria (o AssemblyAI respondia "Transcoding failed... application/octet-stream (data)"), e a parte anterior perdia o último segundo. As partes depois de uma pausa não tinham o defeito (entre fechar e abrir há tempo para o pedaço chegar).
- **Correção do gravador:** cada recorder guarda os pedaços na própria lista. Conferido com o gravador de verdade no Chromium: todas as partes começam com o cabeçalho WebM e o ffmpeg lê todas.
- **Gravações já feitas:** antes de mandar para a transcrição ("Gerar POP" ou "Tentar de novo"), o Fluxi confere o começo de cada parte (1 MB). Se há uma sobra antes do cabeçalho, ela volta para o fim da parte anterior (de onde veio), e a parte ganha a duração no cabeçalho (`lib/gravacao/reparo.ts`). Os arquivos são substituídos no Storage, então o player também volta a tocar essas partes. Se o conserto parar no meio, rodar de novo não duplica nada.
- **Mensagem de erro:** diz qual parte falhou e a partir de que minuto, em português.

## 28. Borrar dados sensíveis nos prints
- **Decisão:** ferramenta **Borrar** (tecla B) no editor de marcação: a pessoa arrasta sobre nomes, CPF, e-mails etc. e a área vira um quadriculado. É manual, feito por quem elabora o POP; a IA não identifica nem borra nada.
- **Como:** o borrão é uma marcação como as outras (`tipo: 'borrar'`, em pixels da imagem original), então dá para mover, redimensionar, desfazer e reabrir depois. O quadriculado reduz a área a um pixel por quadrado (média das cores) e amplia sem suavizar; o quadrado tem 1/96 da largura do print (20 px num print de 1920 px), maior que uma letra. Os borrões ficam logo acima do print, e setas, caixas e números continuam visíveis por cima.
- **Onde vale:** na imagem marcada, que é a usada no editor do POP, no DOCX e no PDF. O print original continua guardado (para reabrir e editar as marcações) e não aparece no POP; o vídeo da gravação também não é alterado.

## 29. Formatação de texto no POP (objetivo e passos)
- **Decisão:** o objetivo e o texto de cada passo ganham uma barra de formatação no editor do POP (aparece por cima do campo enquanto se edita): negrito, itálico, sublinhado, tachado, cor do texto (6 cores), marca-texto (5 cores), lista com marcadores, lista numerada, tabela, limpar formatação, desfazer e refazer. Atalhos: Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+Shift+S, Ctrl+Z; Tab passa para a próxima célula (na última, cria uma linha).
- **Tabela:** inserida pela grade (até 6 × 6), com a primeira linha como cabeçalho; o menu da tabela insere e exclui linhas e colunas, liga/desliga o cabeçalho e exclui a tabela. Colunas de largura igual e sem células mescladas (tabela colada de outro lugar entra sem mesclas): é o que sai igual nos dois formatos. No DOCX e no PDF: borda cinza fina (a mesma dos envolvidos), cabeçalho com fundo cinza e negrito, repetido no topo de cada página, e linhas que não se dividem entre páginas.
- **Fora, de propósito:** fonte, tamanho, títulos, emoji, links, imagens, vídeo e alinhamento. O modelo do POP define fonte e tamanho; prints entram pelo "Anexar print"; o resto não tem como sair igual no DOCX e no PDF.
- **Editor:** Tiptap 3 (ProseMirror), só com as extensões acima. O que se cola de outro lugar passa pelo mesmo filtro: o que não está na lista vira texto simples.
- **Formato salvo:** HTML restrito no mesmo campo de texto (`objetivo`, `passos[].texto`), sem mudar o banco: `<p>`, `<ul>`/`<ol>`/`<li>`, `<table>`/`<tr>`/`<th>`/`<td>`, `<br>`, `<strong>`, `<em>`, `<u>`, `<s>`, `<span style="color">` e `<mark data-color>`. Texto sem HTML (o que a IA escreve e os POPs antigos) continua valendo, uma linha por parágrafo. `lib/pop/texto-rico.ts` lê esse formato sem depender do navegador; tags e atributos fora da lista são descartados (só o texto fica) e cor só vale em `#rrggbb`/`rgb()`.
- **DOCX:** parágrafos e listas de verdade do Word (numeração própria no `numbering.xml`; cada lista numerada recomeça em 1), marca-texto como sombreamento do trecho. O objetivo passou a ser `{@objetivo}` no modelo (`npm run modelo-pop`). **PDF:** os mesmos trechos e listas no pdfmake (Roboto com itálico e negrito-itálico). Conferido lado a lado com o DOCX renderizado.

## 30. Melhorar os textos do POP com IA (Groq)
- **Decisão:** botão de IA (ícone de brilho, roxo) ao lado de cada passo e no título do objetivo. A IA corrige ortografia, gramática e pontuação e deixa o texto mais claro (imperativo, frases curtas, uma ação por frase), **sem inventar** passos, campos, valores ou nomes e mantendo nomes de sistemas, botões e telas como estão. A pessoa vê o texto atual e a sugestão lado a lado, com a lista do que mudou, e escolhe "Usar sugestão", "Manter o meu" ou "Gerar outra"; o "X" no canto e o Esc fecham a qualquer momento, até durante a revisão (a resposta que chegar depois é ignorada). Nada muda sem a escolha; depois de usar, Ctrl+Z no texto volta ao anterior.
- **Modelos:** Groq (API compatível com a da OpenAI, `https://api.groq.com/openai/v1/chat/completions`), `openai/gpt-oss-120b`; se falhar, `openai/gpt-oss-20b`. Conta como falha: limite de uso (429), Groq fora do ar (5xx, 498), demora acima de 25 s, resposta cortada ou fora do formato. Chave recusada (401/403) não tenta o reserva (é a mesma chave). Foi a Groq e não o Claude (que segue para POP e fluxograma) por ser uma tarefa curta, frequente e que pede resposta em 1 a 2 s.
- **Pedido:** uma mensagem só (a Groq recomenda não usar system prompt nos modelos de raciocínio), `reasoning_effort: low`, `include_reasoning: false`, `temperature` 0,3 e resposta em JSON com schema estrito (`texto` e `mudancas`). Vão como contexto o nome do POP, o do procedimento, o número do passo e o texto dos passos vizinhos (só para manter a coerência e a forma verbal).
- **Prompt ajustado aos POPs reais** (9 POPs, 110 passos, lidos em produção): os autores escrevem no imperativo ("Acesse") ou no infinitivo ("Acessar") e os dois aparecem em POPs publicados, então a IA **mantém a forma do autor** e só converte texto narrado ("acessamos", "seguimos") ou na voz passiva; números nos textos ("1 -", "4.") apontam os números marcados no print ou continuam a lista do passo anterior, então a IA **não renumera, não junta nem divide itens**; títulos dentro do passo ficam em linha própria (o primeiro em negrito); ficam como estão nomes de sistemas (RM, TOTVS, Fluig, Agidesk, eSocial…), códigos (S-2220, B31, NR-7), rótulos de tela em MAIÚSCULAS ou entre aspas, links e caminhos de pasta e de menu; textos que são só referência ao print ("2", "caminho pasta") voltam iguais; o objetivo não é encurtado. Três exemplos curtos (antes → depois) vão no prompt. Texto acima de 1.200 caracteres usa raciocínio médio.
- **Conferência dos termos:** mesmo instruída, a IA às vezes deforma um nome (num teste real, "Fluig" virou "FluFlig"). Por isso o servidor confere toda sugestão antes de mostrar (`lib/pop/termos-protegidos.ts`): links, textos entre aspas, códigos com números (S-2220, B31), palavras em MAIÚSCULAS e com maiúscula no meio (eSocial) precisam continuar no texto, e nenhuma palavra nova pode ser uma versão deformada desses termos ou de um nome com inicial maiúscula no meio da frase (Fluig, Agidesk, Salvar): uma letra trocada, letras a mais ou a menos. Acento corrigido, plural e frases juntadas (o nome aparecer menos vezes) não contam. Sugestão reprovada é descartada e o modelo reserva tenta; se os dois errarem, a pessoa vê o motivo (ex.: "“Fluig” virou “FluFlig”") e pode tentar de novo. Testado com 117 textos dos POPs reais e 12 respostas reais da IA, sem alarme falso.
- **Formatação:** o texto vai em HTML do editor (decisão 29) e a IA devolve no mesmo formato. A resposta passa pelo mesmo filtro do editor (`normalizarHtml`): só as tags e cores permitidas entram, então negrito, listas e tabelas se mantêm e nada perigoso passa.
- **Configuração:** `GROQ_API_KEY` nas variáveis de ambiente (Vercel). Sem ela, o botão avisa que a IA de texto não está configurada. No plano gratuito da Groq, os gpt-oss têm 30 pedidos e 8 mil tokens por minuto (cada revisão usa ~1 a 2 mil): o reserva tem limites próprios e ajuda nos picos.
- **Descrição do processo** (05/11/2026, pedido do Rafael): o mesmo botão "Melhorar com IA" fica no título do cartão "Descrição do processo", na página do processo (não aparece com o processo arquivado). O pedido usa `campo: "descricao"`, com o nome do processo, a área e a organização como contexto, e regras próprias: descrever o processo (o que é, onde começa e termina, sistemas e áreas, resultado) em frases completas, sem virar lista de passos e sem resumir. Ao usar a sugestão, a descrição é salva como numa edição normal.
- **Referências na revisão** (vale para passos, objetivo e descrição): as referências a outros documentos (decisão 35) não passam pela IA. Antes do pedido, cada uma vira um marcador `[[REF1]]`, `[[REF2]]`…; na volta, o marcador dá lugar à referência original (tipo, id e relação). Se a IA perder, repetir ou inventar um marcador, a sugestão é descartada e vai para o modelo seguinte; se nenhum acertar, a pessoa vê "A IA mexeu nas referências a outros documentos…" e o texto não muda.

## 31. Modelo da plataforma: duas frentes por processo, arquivar, gravação do POP (03/11/2026)
- **O modelo, nas palavras do Rafael:** o Fluxi documenta e organiza o conhecimento operacional de uma empresa, da estrutura da organização até a instrução detalhada de cada tarefa. A estrutura é hierárquica: organização → áreas (setores) → processos. O **processo é a unidade central**; tudo o que vem abaixo pertence a um processo. Cada processo tem **duas frentes que convivem lado a lado**: os **recursos do processo** (visão macro: o fluxograma, desenhado à mão ou com IA, publicado online para consulta) e a **gestão dos POPs** (visão micro: cada POP ensina a executar uma atividade, com gravações de tela, publicação online, PDF/DOCX e IA de apoio). O fluxograma e os POPs **não se ligam etapa a etapa**: só coexistem no mesmo processo. Cada POP **pertence a uma única área**, pelo processo em que foi criado (responsável por elaborar e manter), mas **pode ser consultado por toda a empresa**.
- **Um fluxograma por processo** (índice único em `fluxogramas.processo_id`). "Gerar de novo com IA" substitui o desenho atual mantendo id e código; não há versões de fluxograma. Sai o "duplicar". O POP não escolhe mais fluxograma: o documento (PDF/DOCX) aponta sozinho para o fluxograma do processo. O editor do POP mostra esse fluxograma só como informação (bloco "Fluxograma do processo": nome, origem, data e onde ele aparece) ou avisa que o processo ainda não tem um. O código do POP e o do fluxograma novos são o código do processo; os que já existiam ficaram como estavam (o código está nos documentos já emitidos).
- **Gravação de tela pertence ao POP** (`gravacoes.pop_id`; o processo vem do POP). É feita só a partir do POP, e um POP pode ter várias. **A gravação não gera mais POP nem fluxograma com IA** (decisão 14 fica superada nessa parte): o POP é escrito à mão, com a correção de texto da decisão 30; as telas marcadas viram prints dos passos ("Levar telas para os passos" ou "Anexar print → Tela da gravação"). A **transcrição é feita sob demanda** (botão na gravação) e serve para gerar o fluxograma do processo com IA. A IA dentro do POP (escrever a partir da gravação, apoio no uso) fica para depois.
- **Arquivar em vez de excluir**, para processo e POP: some das listas com tudo o que tem dentro, sem apagar; dá para restaurar. Só o que está arquivado pode ser **excluído definitivamente**, com confirmação, e aí vai tudo junto (POPs, gravações com vídeo e telas, fluxograma). Nunca sobra item sem processo (a regra "excluir só a pasta" da decisão 15 fica superada).
- **Página do processo em duas frentes** (Recursos do processo; POPs do processo, com "Novo POP" como caminho único). **Menu** sem as listas gerais de gravações e fluxogramas: eles vivem dentro do POP e do processo. Ficam Início, POPs e Organizações.
- **Publicação online (a fazer):** o POP e o fluxograma publicados ganham uma página de consulta com **link público para qualquer pessoa**, com código longo e não adivinhável no endereço. Decisão registrada para quando a plataforma fechar: a mesma página passa a pedir login, com a regra **consultar, toda a organização; editar, só a área dona** (isso muda o modelo de acesso da decisão 16, que previa ver/editar por organização ou área).
- **IA no uso do POP (a fazer, sem data):** apoio a quem consulta o POP (perguntar, resumir, ser guiado passo a passo). Registrada, não implementada.
- **Dados existentes:** POP "Lançamento de Notas Fiscais" foi para um processo novo na área Controladoria Administrativa; a gravação de teste de 29/10 foi excluída; a gravação "Vale transporte" passou a ser a segunda gravação do POP de Cadastro de Vale-Transporte; o fluxograma "Feirão da Casa Própria" vai para um processo próprio (migração `0012_arquivar.sql` e ajustes pela API).

## 32. Publicação online do POP e do fluxograma (03/11/2026)
- **Página pública do POP** em `/p/<link>`: link longo e aleatório (`pops.link_publico`, 32 caracteres), aberto para quem o tiver (decisão 31); quando a plataforma fechar, a mesma página passa a pedir login. Fora do app (sem menu), funciona no celular e não é indexada por buscadores. Mostra a versão publicada: dados do POP, objetivo, envolvidos, procedimentos com os prints (já marcados), histórico de revisões, o **fluxograma do processo** e os botões de PDF e DOCX dessa versão. Só POP publicado e não arquivado; senão, "Este POP não está disponível".
- **Versão publicada** (escolha do Rafael): ao clicar em "Publicar", o Fluxi guarda uma cópia do POP (`pops.publicacao`) e copia os prints para `tenants/<conta>/publicacoes/<pop>/`, então editar, trocar ou marcar um print depois não muda o que está publicado. A página mostra essa cópia até alguém publicar de novo. No editor: "Alterações não publicadas" e "Publicar alterações" quando o conteúdo (inclusive as marcações dos prints) ficou diferente do publicado. ("Tirar do ar", que voltava para rascunho, foi trocado pela chave online/offline da decisão 34.) POP marcado como publicado antes desta decisão ganha a cópia na primeira visita à página pública. O PDF e o DOCX baixados no app continuam saindo do conteúdo atual (o da área); os da página pública saem da versão publicada.
- **"Copiar link público"** no editor do POP e um botão para abrir a página pública (desde a decisão 34, na faixa "Página pública", ao lado da chave online/offline).
- **Fluxograma em SVG:** não há conversor de draw.io para servidor que rode na Vercel (o oficial é o app de computador). O editor embutido (`embed.diagrams.net`) exporta SVG pela ação `export` com `format: 'svg'` e `embedImages: true`: vetor, nítido em qualquer zoom, e **mantém a animação das setas** (Flow Animation), como confirma a documentação do draw.io. O editor gera e salva o SVG (`fluxogramas.svg`) ao abrir e a cada salvamento; "Gerar de novo com IA" apaga o SVG antigo e o editor, que abre em seguida, gera o novo. O fluxograma é do processo e aparece sempre na última versão salva.
- **Página pública só do fluxograma** em `/f/<link>` (`fluxogramas.link_publico`), com "Ajustar à tela", "Tamanho real" e o download do SVG: é para onde o **"Abrir diagrama" do PDF e do DOCX** leva (antes levava ao editor interno). O SVG é servido como imagem (`<img>`) e com política de segurança que só deixa passar estilos: a animação roda e nenhum código embutido no arquivo é executado.


## 33. Fluxograma não vem de gravação de tela (03/11/2026)
- **Regra do Rafael:** "um fluxograma não pode surgir através de gravação de tela". A gravação de tela serve só ao POP: o vídeo com a narração e as telas marcadas, que viram os prints dos passos.
- **Sai a transcrição da gravação** (a parte da decisão 31 que a fazia sob demanda para gerar o fluxograma): a tela da gravação não tem mais "Transcrever a narração" nem o texto transcrito, a página do processo não abre mais o "Gerar com IA" a partir de uma gravação (`?gerar=`) e o diálogo do fluxograma não lista gravações. Saem a rota `POST/GET /api/gravacoes/:id/processar` e `lib/server/processamento.ts`.
- **O "Gerar com IA" do fluxograma continua** com as três fontes que não são gravação de tela: descrição do processo, transcrição de reunião (colada ou em arquivo) e áudio/vídeo de reunião.
- **Banco:** nada foi apagado. As colunas de transcrição (`gravacoes.processamento`, `gravacao_segmentos.transcricao_id`, `transcricao_status`, `falas`) e as transcrições já feitas ficam guardadas, sem uso.


## 34. Excluir gravação e chave online/offline do link público (03/11/2026)
- **Excluir gravação** (pedido do Rafael: excluir de vez, com confirmação, sem arquivar). Botão "Excluir gravação" (vermelho, sem fundo) no topo da tela da gravação: só ali, depois de abrir a gravação (a lista de gravações do editor do POP não tem lixeira, pedido do Rafael). Antes, um pop-up de confirmação diz o nome da gravação, que o vídeo e as telas marcadas são apagados para sempre e quantas telas já estão nos passos do POP.
- **As telas que estão nos passos não se perdem** (138 passos em produção usavam prints de gravações): ao excluir, elas passam a ser do POP (`gravacao_marcacoes.gravacao_id` → `pop_id`), como um print anexado; o arquivo fica onde está, então os passos, a impressão digital da versão publicada e o PDF/DOCX não mudam. Uma tela usada em outro POP do mesmo processo vai para esse POP. O vídeo e as telas que não estão em passo nenhum são apagados. Ao excluir o POP depois, essas telas são apagadas pelo caminho (não só pela pasta do POP). Quando o próprio POP ou o processo é excluído, a gravação vai junto sem preservar nada (`excluir(id, { preservarTelas: false })`).
- **Chave da página pública** (`pops.link_publico_ativo`, migração 0014, já aplicada): faixa "Página pública" logo abaixo do topo do editor do POP, com uma chave ON (verde, "Página pública online") / OFF (vermelha, "Página pública offline"), uma frase que diz o efeito, "Copiar link" e o botão de abrir. Ligar ou desligar é na hora, sem confirmação (dá para voltar), e não mexe na versão publicada nem no link. Offline, a página pública, o PDF e o DOCX públicos respondem "Este POP não está disponível".
- **Publicado continua publicado:** sai o "Tirar do ar" (que voltava para rascunho); a chave faz esse papel. Em rascunho a chave fica travada ("Publique o POP para poder colocar a página pública no ar"); com o POP arquivado também. Publicar alterações com a página offline mantém offline.
- **Listas:** POP publicado com a página desligada aparece com o selo "Publicado · offline" (lista de POPs, Início, página do processo e topo do editor).


## 35. Referências entre POPs e processos e página pública do processo (04/11/2026)
- **O que é:** dentro do texto de um POP (objetivo e passos) ou da descrição de um processo, a pessoa cita outro POP ou processo com o botão **"Referência"** da barra do texto rico. A referência é um **chip** no texto, com o tipo de relação, e na página pública vira um link para o documento citado. Composição (processo com os POPs dele) continua automática, pela estrutura; não precisa de referência.
- **Tipos de relação** (escolhidos ao inserir; mudam pelo menu do chip), cada um com cor e ícone (Tabler, escolhidos pelo Rafael): **Próxima etapa** (verde, seta tracejada para a direita), **Etapa anterior** (cinza, seta tracejada para a esquerda), **Depende de** (laranja, triângulo de alerta) e **Consulta** (azul, seta curva para cima). No PDF e no DOCX vai só o rótulo, na cor. Em "Referenciado em" aparece o inverso: "Próxima etapa de", "Etapa anterior de", "Pré-requisito de", "Consultado em". As cores e rótulos são os mesmos no editor, nas páginas públicas, no PDF e no DOCX (`lib/referencias.ts`).
- **Formato no texto:** `<a data-ref="pop:<id>" data-rel="proxima">rótulo</a>` dentro do HTML do campo (`lib/pop/texto-rico.ts`). O destino é guardado **por id**; o rótulo guardado é só reserva: o nome, a identificação e a situação são resolvidos ao mostrar, então renomear um POP atualiza as referências a ele. No editor o chip é um nó atômico do TipTap (`components/pop/Referencia.tsx`); clicar abre o menu (tipo, abrir, remover). O seletor (`SeletorReferencia.tsx`) busca por nome, identificação ou código em **todas as áreas e organizações** (todos podem consultar, decisão 31), mostra o tipo, onde fica e se a página pública está no ar (bolinha verde "Online"; vermelha "Não publicado" ou "Offline"), e nunca lista o próprio documento.
- **Índice derivado:** ao salvar, o servidor extrai as referências do texto para a tabela `referencias` (origem, destino, relação, campo). O texto é a fonte; a tabela responde "Referenciado em" (editor e página pública) e o aviso ao arquivar ou excluir ("este POP é referenciado em N documentos"). Excluir de vez tira o documento do índice. Referência a um destino que deixou de existir aparece como "documento excluído", sem link.
- **Página pública:** o chip leva a `/p/<link>` ou `/pr/<link>` com `?de=<p|pr>:<link da origem>`; a página de destino mostra **"← Voltar para …"** (nome atual da origem, só se ela também está no ar). Decisão do Rafael: destino não publicado ou offline **mantém o link**, que abre a página "não disponível" (com o mesmo "Voltar"). Só destino excluído fica sem link.
- **Página pública do processo** (`/pr/<link>`, `processos.link_publico`, migração 0015): nome, código, área, descrição (com as referências), fluxograma (o SVG) e os POPs **publicados e online**, cada um levando à página pública do POP. A publicação de cada POP continua dentro do POP. O processo tem a mesma chave ON/OFF da página pública (`processos.link_publico_ativo`), ligada por padrão. Na página pública do POP, o nome do processo no caminho do topo vira link para ela.
- **Descrição do processo:** o campo `descricao` (existia no banco, sem tela) passa a ser texto rico com o botão de referência, na página do processo, salvo 1 s após a última alteração. Aparece na página pública do processo.
- **PDF e DOCX:** a referência sai como "Relação: POP MKT-002 · Nome" na cor da relação, sublinhada e com link para a página pública do destino quando ela existe (hyperlink no DOCX, anotação de link no PDF). A versão publicada guarda o chip no conteúdo; nome e link são resolvidos na hora de gerar.


## 36. Mover ou copiar POPs e processos (04/11/2026)
- **O que é** (pedido do Rafael): um diálogo **"Mover ou copiar"** (`components/MoverCopiar.tsx`) com duas abas. **POP:** para outro processo, de qualquer área ou organização. **Processo:** para outra área. Fica no editor do POP, na lista de POPs e na página do processo (o seletor de área da página do processo continua fazendo o "mover" rápido). O diálogo mostra onde o item está, lista os destinos agrupados (processos por "Organização › Área"; áreas por organização), marca o destino atual como "(atual)" e resume o que vai acontecer antes de confirmar.
- **Mover o POP** (`POST /api/pops/:id/mover`, agora com `processo_id`): o POP sai do processo atual e entra no escolhido, com as gravações de tela dele (`gravacoes.processo_id`). O código do processo no documento e o campo "Área" (se ainda estava com a área antiga, regra da decisão 25) acompanham; link público, status, versão, histórico e prints não mudam. Não aceita o processo atual (400) nem um processo arquivado (409). Substitui a decisão 25 (mover o POP levava o processo inteiro para outra área): isso agora é o "mover" do processo.
- **Copiar o POP** (`POST /api/pops/:id/copiar`): cria um POP novo no processo escolhido (pode ser o mesmo; aí o nome ganha "(cópia)"), como **rascunho**, versão 1.0, histórico recomeçando na Rev. 01, com os textos, os envolvidos, as referências (que entram no índice) e os **prints**: cada print usado nos passos é copiado para a pasta do POP novo como tela dele (`gravacao_marcacoes.pop_id`), com a marcação desenhada; o mesmo print usado em dois passos é copiado uma vez. A identificação vem igual (a pessoa ajusta se a área usa outra numeração). Gravações de tela e a publicação não vão: a cópia tem link público próprio e começa fora do ar até ser publicada. Se um arquivo não puder ser copiado, o passo fica apontando para o print original (aviso no log) e a cópia é criada mesmo assim.
- **Mover o processo:** é o `PATCH /api/processos/:id` com `area_id` que já existia (o campo "Área" dos POPs acompanha, decisão 25); o diálogo só mostra antes o que vai junto (POPs, gravações, fluxograma) e que os links públicos continuam.
- **Copiar o processo** (`POST /api/processos/:id/copiar`, `lib/server/copia.ts`): processo novo na área escolhida (mesma área: "(cópia)"), com código e link público próprios, a descrição (referências indexadas), o fluxograma (desenho, esquema, miniatura e SVG publicado, com o código do processo novo) e cópias dos **POPs ativos** (arquivados não vão), pela mesma regra da cópia de POP. Gravações de tela não vão.
- **Nome da cópia:** o diálogo sugere o nome atual (ou "Nome (cópia)" no mesmo destino) e a pessoa pode mudar antes de confirmar. Ao terminar, mover recarrega a tela; copiar abre a cópia.


## 37. Nome da plataforma: INCFlow (06/11/2026)
- **Decisão do Rafael:** a plataforma passa a se chamar **INCFlow** (antes Fluxi), escolhido entre sugestões de nomes.
- **O que muda (tudo o que a pessoa vê):** o logo do menu e do topo das páginas públicas (`public/logo-incflow.png`: o mesmo símbolo, com "INCFlow" na mesma fonte do app, a Sora), o título da aba do navegador, "Publicado com INCFlow" no rodapé das páginas públicas do POP e do processo, o título da janela flutuante da gravação, o título do editor de fluxograma e os textos de ajuda que citavam o nome.
- **O que fica (nomes internos, sem efeito para quem usa):** o repositório e o pacote (`fluxi`), a variável `FLUXI_TENANT_ID`, a chave do menu recolhido guardada no navegador (`fluxi:menu-recolhido`, para ninguém perder a preferência), os caminhos no Storage, o id da biblioteca de formas do draw.io e os ids internos do DOCX. Os documentos antigos em `docs/` continuam citando Fluxi; vale ler como INCFlow.
- **Endereço de produção:** `https://incflow.vercel.app` (antes `https://fluxi-khaki.vercel.app`). Os links públicos (`/p`, `/pr`, `/f`) e os links das referências no PDF e no DOCX saem do endereço em que o app está aberto, então os novos já usam o domínio novo; os que foram copiados ou exportados antes continuam com o antigo.
- O nome ainda não foi registrado (INPI, domínio próprio); fica para depois.


## 38. Fontes guardadas no projeto (06/11/2026)
- **Problema:** o deploy de produção na Vercel falhou com "Can't resolve '@vercel/turbopack-next/internal/font/google/font'". O `next/font/google` baixa as fontes do Google na hora do build, e o Turbopack às vezes não consegue ler a resposta: o mesmo código passou no Preview e falhou na produção.
- **Decisão:** (desde a decisão 71, a fonte é a Plus Jakarta Sans, do mesmo jeito) as fontes Sora (títulos) e Manrope (texto) ficam em `app/fontes/` e entram pelo `next/font/local`. O build não depende mais de acesso ao Google, e o navegador também não chama o Google: as fontes saem do próprio site.
- **Arquivos:** versões variáveis (todos os pesos num arquivo só), recorte latino, que cobre o português. Licença SIL Open Font License 1.1, que permite guardar e distribuir junto com o app; o texto está em `app/fontes/LICENCA.txt`.

---

## 39. Entrevista por voz com a IA (06/11/2026) — protótipo
- **Ideia do Rafael:** a IA entrevista, por voz e ao vivo, quem executa o processo, como um consultor faria: pergunta, aprofunda, identifica etapas, responsáveis, ferramentas, entradas, saídas, regras, exceções e dificuldades. Nada precisa aparecer na tela durante a conversa; o resultado é processado quando a chamada termina. Primeiro dentro do INCFlow; Google Meet e Teams ficam para depois (serviço Recall.ai, ≈ US$ 0,60/h a mais).
- **Pesquisa (06/11):** a AssemblyAI cobre a escuta ao vivo (Universal-3.6 Pro Realtime, com português) e, desde 27/10/2026, a voz (AssemblyAI-TTS-1, português); o produto "tudo em um" deles (Voice Agent API) está sendo aposentado, então a montagem é em peças: ouvir → pensar (Claude) → falar. A integração nativa com o Meet (só recebe áudio, em teste fechado) e com o Teams (C#/Windows Server, não recomendada pela Microsoft para agentes de IA) foi descartada.
- **Como funciona:** no processo, "Entrevista com IA" → página `/app/entrevistas/<id>` com três telas: a abertura (o que vai acontecer, ciência de que a conversa é gravada e processada por IA, microfone), a conversa (só o estado: a IA fala, ouve ou pensa, o número de perguntas, o tempo e os tópicos cobertos; nenhum texto) e o resultado.
  - O **navegador liga direto na escuta** da AssemblyAI (WebSocket) com um token temporário que o servidor pede (vale 60 s para abrir; a sessão dura no máximo 2 h). O microfone vira PCM 16 kHz num AudioWorklet (`public/entrevista/captura.js`). A Vercel só responde chamadas curtas (turno: até 60 s; encerrar: até 300 s): não há servidor extra.
  - Quando a escuta avisa que a pessoa terminou (`end_of_turn`), a página espera 0,9 s (ela pode continuar a frase) e manda o texto ao servidor; o Claude (Haiku 5.5, sem raciocínio estendido, para responder rápido) recebe a conversa inteira, a lista de tópicos cobertos e as anotações, e devolve a próxima fala, os tópicos cobertos e uma anotação; a fala vira WAV pela voz da AssemblyAI (`aai-benicio`) e toca. Sem voz do servidor, usa a voz do navegador; sem nenhuma, a pergunta aparece na tela.
  - Enquanto a IA fala ou pensa, o microfone manda **silêncio** (a escuta não ouve a própria IA). Nesta versão a pessoa não interrompe a IA. A escuta espera mais antes de encerrar uma fala (`min_turn_silence` 400 ms, `max_turn_silence` 1600 ms), recebe os nomes do processo, da área, da organização e dos POPs (`keyterms_prompt`) e a pergunta que acabou de ser feita (`agent_context`). Se ninguém fala por 30 s, a IA repete a pergunta uma vez.
  - A conversa (os dois lados) é gravada no navegador e vai para `tenants/<tenant>/entrevistas/<id>/conversa.webm` ao encerrar, para ouvir depois (e, no futuro, transcrever de novo com o modelo em lote).
  - **Ao encerrar** (a IA se despede, ou a pessoa clica em Encerrar): o Claude Sonnet 5.5 lê a conversa inteira e devolve a descrição do processo (HTML limpo: só `p`, `ul`, `ol`, `li`, `strong`, `em`), a ficha (objetivo, início, resultado, etapas com responsável, ferramentas, entradas, saídas, regras e exceções, dificuldades) e as pendências (perguntas para uma próxima conversa). Na tela: "Usar como descrição do processo" (confirma se já existe uma), "Gerar fluxograma" pela transcrição (a geração que já existia), a conversa transcrita e o áudio. Se o processamento falhar ou for interrompido, dá para gerar de novo; a conversa fica guardada.
- **Custo estimado por hora de entrevista:** escuta US$ 0,45 (`INCFLOW_MODELO_ESCUTA=universal-streaming-multilingual` baixa para US$ 0,15), voz ≈ US$ 0,25 (US$ 15 por milhão de caracteres), conversa e análise ≈ US$ 0,20 a 1,50 conforme o uso: cerca de **US$ 1 a 2 por hora**. A escuta é cobrada pelo tempo de conexão aberta, por isso a página encerra a sessão (`Terminate`) ao sair.
- **Configuração:** `ASSEMBLYAI_API_KEY` e `ANTHROPIC_API_KEY` (já existem). Opcionais: `INCFLOW_MODELO_ENTREVISTA`, `INCFLOW_MODELO_ANALISE`, `INCFLOW_MODELO_ESCUTA`, `INCFLOW_VOZ_ENTREVISTA`. Dados: tabela `entrevistas` (migração 0016). LGPD: consentimento na abertura; na conta da AssemblyAI, conferir se o uso dos dados para treino está desligado (planos pagos) e pedir retenção zero no streaming.
- **O que o piloto precisa validar (próximos passos):** precisão da escuta em português com o vocabulário da INC; sotaque da voz (se soar lusitana, trocar só a voz); a demora percebida entre a resposta e a próxima pergunta (hoje ≈ 3 a 5 s); permitir interromper a IA; transcrever a gravação com o modelo em lote e separação de falantes; entrevistas pelo Meet e Teams (Recall.ai); cobrança por créditos.

## 40. Entrevista: microfone sempre aberto, interrupção e o caminho para o full duplex (07/11/2026)
- **Especificação do Rafael (pesquisa com outra IA):** a conversa deve ser *full duplex*: a IA continua ouvindo e entendendo enquanto fala, a pessoa pode falar por cima, e o que ela diz entra no contexto sem depender de cancelar a fala da IA. Três níveis: A) áudio nos dois sentidos; B) interrupção (detecta a fala, corta a IA, responde); C) compreensão simultânea. O requisito central é o C; a cadeia STT → LLM → TTS pode existir por dentro, mas não como base da experiência.
- **O que a versão 39 fazia:** nem o B: o microfone mandava silêncio enquanto a IA falava.
- **O que muda agora (B, com o conteúdo aproveitado):** o microfone fica aberto o tempo todo; o cancelamento de eco do navegador (`echoCancellation`) tira a voz da IA da escuta, e um filtro descarta o que sobrar de eco (trecho cujas palavras estão quase todas na fala da IA). Fala de verdade por cima da IA (duas palavras ou mais) **pausa a voz na hora**, marca o turno com `interrompeu` e a fração da fala que chegou a tocar (`ouviu`), e a IA responde ao que a pessoa disse sem repetir o que foi cortado (regra no prompt; a transcrição mostra "interrompeu o entrevistador, que tinha falado cerca de 40% da fala anterior"). O que a pessoa fala enquanto a IA pensa fica na fila e é respondido em seguida. Interromper a despedida cancela o encerramento. A tela mostra o tempo de resposta (do fim da fala da pessoa ao início da voz da IA) e o número de interrupções, as métricas da especificação.
- **Pesquisa dos motores (07/11, documentação oficial):** OpenAI Realtime API, Gemini Live API e ElevenLabs Agents são **interrupção** (cancelam a resposta e respondem depois); o ElevenLabs é uma cascata com modelo de turnos. A AssemblyAI é cascata (não tem modelo fala-para-fala; é "aposta para 2027"). O **GPT-Live** (OpenAI, `gpt-live-1`) é o único de fornecedor grande documentado como full duplex: "ouve e fala ao mesmo tempo", trata interrupções e *backchannels* por prompt, e tem modo de **delegação pelo cliente**, em que a "cabeça" da entrevista (nosso prompt, tópicos, anotações) continua no nosso servidor, recebendo as transcrições e devolvendo o que falar; vozes em português do Brasil (Bossa e Tempo); WebRTC no navegador; US$ 0,05 por minuto de sessão (cobrado por segundo) mais o modelo de apoio. Pontos a confirmar: a documentação não diz explicitamente que a fala sobreposta entra no contexto sem cancelar nada (é o que o teste de aceitação vai medir), nem a lista de idiomas de entrada. O Moshi (Kyutai, código aberto) é full duplex de verdade, mas é pesquisa (GPU de 24 GB, sem português documentado).
- **Plano:** (1) esta versão, com a cascata da AssemblyAI, já permite rodar o teste de aceitação da especificação (a pessoa fala por cima; a informação é aproveitada) e medir latência e interrupções. (2) Um segundo motor, GPT-Live com delegação pelo cliente, atrás da mesma "cabeça" da entrevista e do mesmo processamento final, para comparar lado a lado no mesmo roteiro; precisa de `OPENAI_API_KEY`. (3) Só depois: criar processo e POP a partir do resultado.

## 41. Entrevista só com o GPT-Live (OpenAI), fora do processo (07/11/2026)
- **Pedido do Rafael:** "tira da Assembly e deixa somente da OpenAI", e testar fora da criação de processo, para não aumentar o custo. Primeiro a implementação, os testes e a informação gerada; criar processo e POP fica para depois.
- **Motor de voz:** só o **GPT-Live** (`gpt-live-1`), o modelo full duplex da OpenAI (decisão 40). A AssemblyAI saiu da entrevista (escuta, voz, token e a conversa turno a turno com o Claude Haiku); ela continua só na transcrição das gravações de tela (decisão 4).
- **Como funciona:** o navegador fala direto com o GPT-Live por **WebRTC**: o áudio vai e volta ao mesmo tempo, e quem decide parar, encaixar uma correção ou seguir falando é o próprio modelo. O servidor só abre a sessão (`POST /api/entrevistas/:id/sessao`: recebe a oferta WebRTC do navegador, chama `POST https://api.openai.com/v1/live/sessions` com a chave, que não vai para o navegador, e devolve a resposta). A condução da entrevista está nas **instruções da sessão** (papel, tema, contexto, tópicos, regras de conversa ao vivo: ouvir enquanto fala, incorporar correções, não tratar "aham" como interrupção; a despedida termina com a frase "Entrevista concluída."). Sem trabalho de apoio (`delegation: client`, sem consultas); se o modelo pedir uma, o app responde que não há o que consultar. `store: false`: a OpenAI não guarda a sessão. O canal de dados do navegador só pode encerrar a sessão e pedir uma fala (se a IA não abrir a conversa em 3 s, o app pede a abertura). Voz `bossa` (português do Brasil; `tempo` é a outra).
- **O que volta:** pelo canal de dados chegam os pedaços de transcrição dos dois lados com o tempo de cada um (`session.input_transcript.delta`, `session.output_transcript.delta`); o navegador junta os pedaços em falas (`lib/entrevista/conversa.ts`), marca as falas da pessoa feitas **enquanto a IA falava** (`sobreposta`) e calcula as métricas da especificação: reação da IA (do fim da fala da pessoa ao início da fala da IA), falas sobrepostas, duração (pelo uso que a OpenAI informa) e custo da voz. A conversa e as métricas são guardadas a cada 15 s e no fim (nada se perde se a página fechar). A gravação (os dois lados) vai para o Storage, um arquivo por sessão. Eventos que o app não conhece e erros da sessão ficam num "diagnóstico" no resultado, para ajustar depois.
- **Fim:** quando a IA diz a frase final e os dois ficam 2,5 s em silêncio, a entrevista encerra sozinha; também há o botão "Encerrar entrevista" e um teto de 45 minutos (custo). Ao encerrar, o Claude Sonnet 5.5 lê a conversa (as falas sobrepostas valem como correção) e gera a descrição, a ficha e as pendências, como antes.
- **Fora do processo:** a entrevista não pede processo (migração 0017: `processo_id` opcional, `tema`, `contexto`, `sessoes`, `metricas`, `motor`). Entrada pelo menu, em "Laboratório" → "Entrevista com IA" (`/app/entrevistas`): tema e contexto, e a lista das entrevistas. O resultado mostra só a informação gerada; os botões de usar a descrição no processo e de gerar o fluxograma saíram, e a entrevista saiu da página do processo.
- **Custo:** voz US$ 0,05 por minuto de sessão, cobrado por segundo (≈ US$ 1,50 numa entrevista de 30 min; a abertura cobra 15 s), mais a análise no fim (centavos). Continuar uma entrevista abre outra sessão, com o histórico da conversa.
- **Configuração:** `OPENAI_API_KEY` (Vercel). Opcionais: `INCFLOW_VOZ_ENTREVISTA` (`bossa` ou `tempo`), `INCFLOW_MODELO_VOZ`, `INCFLOW_MODELO_ANALISE`.
- **Validado contra a API real (07/11):** abertura de sessão por WebRTC com o corpo exato do servidor (primeira vez e continuação com histórico), vozes `bossa` e `tempo`, canal de dados restrito. O áudio em si só dá para testar no navegador de verdade (o ambiente de desenvolvimento não deixa a conexão de mídia passar).

## 42. Entrevista: a esfera da IA e os ajustes do primeiro teste real (07/11/2026)
- **Primeiro teste real (07/11, "pedido de pagamento de fornecedor", 8,5 min, US$ 0,42 de voz):** a conversa foi de fato nos dois sentidos (25 "aham"/"sei" da IA enquanto a pessoa explicava, sem cortar), a pessoa interrompeu a recapitulação com uma regra nova e a IA a incorporou, correções foram aceitas, a IA respondeu em 0,4 s (mediana) e encerrou sozinha. A descrição, a ficha (6 etapas) e as pendências saíram corretas, com "centro de curso" → "centro de custo" corrigido pelo contexto. Quatro ajustes saíram do teste; o Rafael pediu três e manteve a frase "Entrevista concluída." falada.
- **A esfera (no lugar do ícone de microfone, que trocava entre as vozes):** uma esfera de malha em canvas 2D (`components/entrevista/Orbe.tsx`), azul de um lado e magenta do outro, que se deforma como um líquido, gira devagar, respira e tem partículas em volta, sobre um cartão escuro. Reage às duas vozes: a malha ondula com a voz da IA e as partículas se aproximam e brilham com a voz da pessoa (o motor manda o volume dos dois lados 20 vezes por segundo). Em "processando", pulsa sozinha; com `prefers-reduced-motion`, movimento reduzido.
- **IA menos passiva:** no teste, uma vez ela ficou só no "aham" esperando. Instrução nova: quando a pessoa termina (pausa de uns dois segundos), a vez é da IA, que reage em poucas palavras e faz a próxima pergunta; se a pessoa perguntar o que ela quer saber, responde com uma pergunta concreta.
- **Transcrição:** os "aham" da IA não cortam mais a fala da pessoa em pedaços (uma fala curta do outro lado não muda a vez) e ficam marcados como `apoio`: aparecem discretos na conversa transcrita, não vão para a análise e são contados à parte ("sinais de escuta").
- **Métricas:** a reação da IA passa a ser medida só nas respostas de verdade (sem os apoios); as "falas por cima da IA" contam também quando a pessoa entra numa pausa curta (até 1,5 s) de uma fala da IA que não tinha terminado em pergunta, que é como uma interrupção aparece quando a IA para para ouvir.

## 43. Entrevista: segundo teste real, interrupção, ritmo e indicadores de custo (07/11/2026)
- **Segundo teste ("contratação de pessoas na obra", 3 min, US$ 0,15 de voz):** o Rafael sentiu a IA mais lenta e que ela não parava quando ele falava por cima. Nos dados: a reação depois das respostas continuou rápida (0,2 a 1 s), mas a IA fala em pedaços com pausas de 1 a 1,6 s no meio da frase e muletas ("eh", "né"), o que soa lento; e as falas curtas dele por cima ("cê sabe mesmo?") foram tratadas como "aham" (a instrução mandava continuar nesses casos). A transcrição também cortou a fala dele em quatro pedaços durante uma fala da IA, porque ao vivo o trecho da IA ainda estava crescendo quando os pedaços chegaram.
- **Guia de prompt do GPT-Live (lido em 07/11):** a interrupção é controlada só pelo prompt (sem parâmetro de VAD, sensibilidade ou tempo de resposta); o guia recomenda manter os rótulos "Backchannel policy", "Interruption policy" e "Delegation policy" e dá o modelo de parada imediata ("stop speaking right away, even in the middle of a sentence"); avisa que o modelo "pode continuar falando por um instante" depois da interrupção; e que o ritmo lento vem de instruções como "unhurried pace" ou "pausas para pensar".
- **Instruções novas:** seguem o esqueleto do guia. Interruption policy: parar imediatamente, mesmo no meio da frase, quando a pessoa falar por cima (correção, dúvida, pedido ou "espera"); só "aham"/"uhum"/"sei"/"tá" breves não interrompem. Jeito de falar: frases completas e fluidas, pausas só entre frases, sem muletas; responder assim que a pessoa terminar, sem esperar (saiu a regra dos "dois segundos"). Delegation policy: nunca gerar `<|SpawnThinking|>` (não há trabalho de apoio; evita demora).
- **Transcrição ao vivo:** o trecho do outro lado só conta como terminado depois de 0,6 s em silêncio; marcas "[laugh]" viram "(risos)".
- **Tela:** o texto de estado que mudava a cada troca de fala saiu; durante a conversa ficam a esfera, uma legenda fixa, o tempo e os indicadores.
- **Indicadores e custos (pedido do Rafael: acompanhar todos):** reação da IA (mediana e máxima), falas por cima da IA, tempo de fala de cada lado (e a parte da pessoa), sinais de escuta e maior silêncio, duração e sessões, custo da voz (US$ 0,05/min), custo da análise (tokens de entrada e saída do Claude, pela tabela da Anthropic de 06/10/2026: Sonnet 5.5 US$ 2/10 por milhão, cache US$ 0,20) e custo total. A lista de entrevistas mostra o acumulado (entrevistas, tempo de voz, custo da voz e total). Erros do navegador ao começar (microfone, conexão) entram no diagnóstico.

## 44. Entrevista: terceiro teste real, consulta durante a conversa e despedida natural (07/11/2026)
- **Terceiro teste ("cadastro de vale alimentação de novos colaboradores", 5 min, US$ 0,27 com a análise):** o Rafael achou o tempo de resposta bom e a conversa natural (a risada, a curiosidade de entender o processo). A interrupção passou a funcionar: nas quatro vezes em que ele falou por cima, a IA parou no meio da frase. Pontos: ela fala "INC" errado; a despedida "Entrevista concluída." soa de sistema; e, quando ele pediu "dá uma pesquisada aí, o que é o RM da TOTVS", ela disse "deixa eu checar" e depois só "te respondo já", sem responder. Nos dados: a IA abriu quatro consultas (`session.delegation.created`) e o app respondia "não há consulta"; as pausas de cerca de 1 s no meio de frases longas da IA quebravam a fala dela em duas na transcrição (59 falas para 49 reais); e a reação descartava as vezes em que a IA começou até 0,4 s antes do fim marcado da fala dele.
- **Consulta durante a conversa:** quando o GPT-Live pede uma consulta, o navegador manda o fim da conversa (até 30 falas) para `POST /api/entrevistas/[id]/consulta`; o Claude Haiku 5.5 (rápido e barato: US$ 0,10/0,50 por milhão de tokens; sem raciocínio, esforço baixo, limite de 12 s; `INCFLOW_MODELO_CONSULTA` troca o modelo) descobre o que é para verificar e responde em até três frases, só com conhecimento geral, nunca sobre o processo da pessoa. A resposta volta pela delegação (`session.commentary.append`) e a IA a fala com as próprias palavras. Se falhar, ela diz que não conseguiu verificar e segue. No máximo 20 por sessão. A Delegation policy agora diz quando consultar ("o que é um sistema, uma sigla, uma lei") e proíbe prometer resposta depois. Cada consulta (o que foi verificado, a resposta, a espera e o custo) fica nas métricas.
- **Pronúncia:** as instruções dizem que "INC" é uma palavra só, "ínqui", sem soletrar.
- **Despedida:** em vez de "Entrevista concluída.", a IA se despede como numa conversa ("Olha, acho que deu para entender bem o processo. Então vamos concluir por aqui. Muito obrigada pela conversa!"), também quando a pessoa precisa sair antes. O app encerra sozinho quando ouve "vamos concluir por aqui" (sem ligar para acento e pontuação) e ninguém fala por 2,5 s.
- **Transcrição e métricas:** pausa de até 1,5 s no meio da fala da IA fica no mesmo trecho (antes 0,9 s), a não ser que a pessoa tenha falado na pausa; a IA que emenda até 1 s antes do fim marcado da fala da pessoa conta reação zero. Indicadores: entrou "Consultas da IA" (quantas, espera mediana e custo); a duração foi para o bloco do custo da voz; o custo total soma voz, consultas e análise (também no acumulado da lista). A análise no fim registra como fato do processo só o que a pessoa disse ou confirmou, não o que a IA explicou depois de consultar.

## 45. Entrevista: quarto teste, a JOI, lacunas antes de encerrar e abertura mais curta (07/11/2026)
- **Quarto teste ("transferência de colaborador entre áreas", 7 min, US$ 0,38):** o Rafael achou a conversa muito natural. Reação de 0 a 0,8 s (mediana 0,2 s); três consultas, todas respondidas em 2 a 3 s ("deixa eu ver aqui" → resposta), voltando ao processo depois; dois resumos com confirmação, e a correção dele (o diretor de RH também aprova) entrou no fluxo; a despedida natural encerrou sozinha. Quando ele disse "você fala muito rã-rã", ela reduziu. Ficaram de fora a reprovação, os prazos e o gestor de origem: ela encerrou depois de um "acho que tá bom".
- **Falar mais que a pessoa não é problema** (pedido do Rafael): o entrevistado pode falar pouco. O indicador fica, só como informação.
- **Lacunas antes de encerrar:** a entrevista termina quando os tópicos estão cobertos, não pelo tempo (saiu o "quinze a trinta minutos"). Antes do resumo final, a IA explora o que estiver em aberto, uma pergunta por vez, em especial o que acontece quando uma aprovação é negada ou algo dá errado, prazos, quem participa, frequência e problemas; "acho que é isso" depois de um resumo não é pedido para encerrar. Se a pessoa disser que quer parar com pontos em aberto, ela pede uma ou duas perguntas rápidas; se a pessoa repetir que acabou ou precisar sair, ela não insiste e se despede (o que faltou vira pendência).
- **A JOI:** a entrevistadora se chama JOI (pronúncia "djói") e, na abertura, diz que trabalha com o Rafael Brasil, na área de processos. Se perguntarem, diz que é uma inteligência artificial. Nome e apresentação são constantes no servidor (fase de teste).
- **Abertura mais curta:** nos quatro testes a IA só começou a falar 3,4 s depois de a sessão começar, logo depois do pedido de abertura que o app mandava aos 3 s: o GPT-Live não abre sozinho. Agora o app pede a abertura assim que a sessão começa. A fala de abertura também ficou mais curta (no máximo duas frases e a primeira pergunta; saiu o "pode responder com calma e interromper quando quiser", que já está na tela). Novos tempos nas métricas: do clique até a voz conectar e da conexão até a IA começar a falar.

## 46. Entrevista: pausar e continuar depois, sem custo parado, e sinais de escuta variados (07/11/2026)
- **Quinto teste ("compra de terrenos", 5 min, US$ 0,27):** a abertura caiu de 3,4 s para 0,6 s e a JOI se apresentou como pedido; quando a pessoa foi chamar o Ronaldo, ela esperou em silêncio, cumprimentou o Ronaldo pelo nome e retomou a pergunta; a consulta do Zenkit saiu sem pausa. Problemas: quando o Ronaldo disse "vou ter que sair, podemos continuar depois? Ficou alguma dúvida?", ela citou o que faltava mas não perguntou e encerrou com "vamos concluir por aqui", o que fecha a entrevista (não havia como continuar); voltaram os "aham" (9 em 5 min); e a voz levou 7,5 s para conectar.
- **Pausar e continuar depois** (pedido do Rafael, com a condição de não deixar custo correndo): quando a pessoa precisa sair antes de cobrir os tópicos, a JOI diz o que ficou faltando e se despede com "a gente continua depois" (se a pessoa perguntar se ficou dúvida, ela pergunta na hora). O app então desliga a sessão e guarda a conversa e o áudio, sem gerar o resultado; a entrevista fica "Pausada" na lista, com Continuar. Ao continuar, a sessão nova recebe o histórico (sem os "aham") e a instrução de mostrar que lembra ("que bom que você voltou", onde pararam, o que faltava), sem repetir a apresentação; se for outra pessoa, ela se apresenta e pergunta o nome. "Vamos concluir por aqui" continua encerrando de vez. Também há um botão "Pausar" na tela da conversa.
- **Custo: a sessão nunca fica ligada sem uso.** O GPT-Live cobra pelo tempo de sessão aberta (US$ 0,05/min), falando ou não. Proteções no navegador: pausar e encerrar mandam `session.close`, esperam a confirmação (`session.closed`, até 2 s) e fecham a conexão WebRTC e o microfone; se ninguém falar por 2 minutos (pela transcrição, para ruído de fundo não segurar a sessão), pausa sozinha; o teto de 45 minutos por sessão agora pausa em vez de encerrar; se a conexão de voz cair, pausa; fechar ou sair da página manda `session.close` (`beforeunload` e `pagehide`), e o fim da conexão WebRTC derruba a sessão. O resultado mostra quantas sessões foram desligadas com confirmação da OpenAI (os eventos agora somam todas as sessões). A OpenAI não tem como consultar ou fechar uma sessão pelo servidor (testado: o endereço de sessões só aceita WebSocket), então o controle fica no navegador.
- **Sinais de escuta:** a Backchannel policy pede sinais variados e poucos (alternar "aham", "uhum", "sei", "certo", "entendi", "faz sentido", "ah, legal" e silêncio; nunca o mesmo duas vezes seguidas) e começos de resposta variados. O indicador só conta como sinal o que está na lista de sinais ("Claro, sem problema." e "Até mais!" passam a ser respostas) e mostra quantas vezes cada um apareceu, para ver se virou vício.
- **Conexão (a monitorar):** a Vercel não fica no meio da conversa: o áudio vai direto do navegador para a OpenAI; a Vercel só abre a sessão e guarda a conversa. Para achar os 7,5 s, cada etapa passa a ser medida: microfone, conexão WebRTC, ida ao servidor (e, dentro dela, quanto foi a OpenAI) e início da sessão.

## 47. Entrevista: quatro perguntas antes de pausar e conexão mais rápida (07/11/2026)
- **Sexto teste ("contratar fornecedor", 5 min, US$ 0,28, ainda na versão da decisão 45):** quando o Rafael disse "vou ter que encerrar, depois a gente continua", a JOI pediu "uma ou duas perguntas rápidas", ele topou e ela cobriu aprovação, retorno, prazo e um resumo (quatro perguntas, mais do que prometeu). Ele achou bom e pediu que ela insista um pouco mais.
- **Quatro perguntas antes de sair:** quando a pessoa precisa sair ou pede para continuar outra hora com pontos em aberto (ou pergunta se ficou dúvida), a JOI diz o que falta e pergunta se ela consegue responder quatro perguntas rápidas. Se a pessoa topar, faz as quatro mais importantes, uma por vez, e cumpre o combinado: depois da quarta, se ainda faltar algo, despede-se com "a gente continua depois" (pausa); se tudo ficou coberto, com "vamos concluir por aqui". Se a pessoa disser que não dá ou repetir que precisa sair, ela não insiste e pausa na hora.
- **Conexão:** a voz levou 7,5 s (quinto teste) e 15,2 s (sexto) do clique até conectar. Medido do lado do servidor: a rota que abre a sessão leva 1,0 a 2,3 s (2,3 s com a função fria) e a OpenAI sozinha, 0,3 a 0,9 s; o resto está no navegador (microfone, coleta de candidatos de rede, conexão WebRTC), que a decisão 46 passou a medir por etapa. Mudanças: as funções da Vercel passam a rodar em São Paulo (`gru1`), junto do Supabase (`sa-east-1`), em vez de Washington (`iad1`), o que acelera também o resto do app; a tela da entrevista aquece a rota da sessão ao abrir (um GET que não chama a OpenAI); e a coleta de candidatos de rede espera no máximo 0,8 s em vez de 3 s (os locais saem em milissegundos e o servidor da OpenAI tem endereço público). Abrir a sessão enquanto o microfone liga ficou para depois de ver os números por etapa: não dá para testar a conexão de voz real neste ambiente e um erro aí impediria a entrevista de começar.

## 48. Entrevista: a Maia e o nome da empresa escrito como se fala (09/11/2026)
- **Nome:** a entrevistadora passa a se chamar Maia (antes JOI); continua dizendo que trabalha com o Rafael Brasil, na área de processos.
- **"Ínqui":** mesmo com a instrução de pronúncia, ela dizia "INC" (no teste de 08/11, a transcrição da fala dela trouxe "da INC"). O GPT-Live fala do jeito que lê: com "INC" escrito nas instruções, ela soletrava ou lia como sigla. Agora o nome vai escrito como se fala em tudo que ela lê: nas instruções ("na área de processos da Ínqui", "o nome da empresa é Ínqui"), no tema e no contexto da entrevista e no histórico ao continuar ("INC" vira "Ínqui"). As instruções não têm mais nenhum "INC". Na análise do fim, o Claude escreve sempre INC, mesmo quando a transcrição traz "Ínqui".
- **Conexão (teste de 08/11, com as funções em São Paulo):** 5,9 s do clique até a sessão começar (eram 7,5 e 15,2 s) e mais 0,4 s até ela falar. Por etapa: microfone 3,2 s, preparação da conexão 0,2 s, servidor 1,5 s (OpenAI 1,0 s) e início da sessão 1,0 s. O microfone virou a maior parte: pode ser a permissão do navegador ou um fone Bluetooth trocando de modo; abrir a sessão enquanto o microfone liga (adiado na decisão 47) tiraria até 1,5 s dessa espera.
- **Motor:** a entrevista usa o GPT-Live (`gpt-live-1`, `POST /v1/live/sessions`), o modelo full duplex da OpenAI, e não a Realtime API (`/v1/realtime`), que funciona por turnos (decisão 41).

## 49. Entrevista só por convite, com login (09/11/2026; decidido, a implementar)
- **Decisão do Rafael:** as entrevistas só acontecem por convite. Um administrador cria a entrevista (o processo a mapear e o contexto) e convida a pessoa que vai ser entrevistada; ela recebe um e-mail com o convite, entra na plataforma com login e inicia a entrevista. Se ela não fizer, a entrevista fica **pendente**.
- **Por quê:** controle de custo (só quem foi convidado abre sessão de voz, que é cobrada por minuto) e saber exatamente quem foi entrevistado.
- **Consequências:**
  - Só a pessoa convidada, logada, pode abrir a sessão de voz da sua entrevista (o servidor confere antes de chamar a OpenAI). Fecha o risco de hoje, em que qualquer um com o endereço pode abrir entrevistas.
  - A Maia passa a chamar a pessoa pelo nome ("Oi, Fulano! Eu sou a Maia…"), com o nome (e, se houver, cargo e área) vindo do convite.
  - O resultado e a lista mostram quem foi entrevistado; a lista do administrador mostra os status: pendente (convite enviado, não iniciada), em andamento, pausada, concluída.
  - Faltam definir com o login: o envio do e-mail (serviço e modelo da mensagem), a validade do convite, lembretes para convites pendentes e se o convidado vê o resultado.
- **Depende do login**, que é o próximo passo (a decisão 17 recomenda Supabase Auth). O Rafael vai mandar como o login é feito em outro projeto, para seguir o mesmo modelo.

## 50. Login por código de e-mail, sem senha (09/11/2026)
- **Modelo:** o do Atylux, que o Rafael mandou como especificação (com as correções da auditoria de 06/11/2026). A pessoa digita o e-mail corporativo (`@meuinc.com.br`), recebe um código de 6 dígitos por e-mail e entra por 6 horas. Substitui a recomendação da decisão 17 (Supabase Auth): as tabelas `membros`, `membro_organizacoes` e `convites` da migração 0008, ligadas ao `auth.users` do Supabase, ficam sem uso.
- **Quem entra:** só quem um administrador cadastrou em **Pessoas e acessos** (tabela `pessoas`, migração 0018), com nível `comum`, `gestor` ou `admin`. O item do menu, antes "em breve", aparece para administradores. Não dá para remover a si mesmo nem ficar sem administrador.
- **Segurança:** o código nunca é guardado (só o hash, amarrado ao e-mail), vale 10 minutos, 5 tentativas, uso único, carência de 60 s, limites por IP e por e-mail; tentativas, uso único e limites são atômicos no banco (funções da migração 0018, que só o servidor chama). A resposta é a mesma para e-mail cadastrado ou não, inclusive na carência. A sessão é um token assinado (HMAC-SHA256) num cookie HttpOnly; sair, remover ou mudar o nível derruba as sessões abertas. O porteiro (`proxy.ts`, o "middleware" do Next 16) barra páginas e API sem sessão, aceita escrita na API só vinda do próprio site e, em produção sem `INC_AUTH_SECRET`, responde 503 em tudo; toda rota de dados confere a sessão de novo com o banco. Abertos sem login: a tela de login e as páginas públicas de POP, fluxograma e processo.
- **E-mail:** um "carteiro", separado do servidor de dados, recebe e-mail, nome e código e entrega a mensagem; o e-mail não leva link. Hoje o envio é feito pelo próprio servidor, por SMTP (decisão 273). Configuração em `docs/login.md`; modelo do e-mail em `docs/login-email-codigo.html`.
- **Entrevista:** a entrevista guarda quem foi entrevistado (`entrevistas.entrevistado_id`: a pessoa logada que abriu a primeira sessão) e a Maia chama a pessoa pelo primeiro nome desde a abertura. O convite por e-mail (decisão 49) é o próximo passo e usa este login.
- **Antes de promover para produção:** configurar o envio de e-mail, cadastrar na Vercel o `INC_AUTH_SECRET` e as variáveis do envio (hoje `SMTP_*`, decisão 273), e cadastrar o primeiro administrador. Sem isso, o app responde 503 e ninguém entra.
- **Em produção desde 09/11/2026:** envio de e-mail montado (recusas e envio testados), as variáveis na Vercel (Production e Preview), primeiro administrador cadastrado e primeiro login feito com sucesso; o código chegou em segundos.

## 51. Menu: Áreas no lugar de POPs (09/11/2026)

- **Menu:** Início, **Áreas**, "Estrutura" (Organizações), "Laboratório" (Entrevista com IA) e "Conta". A porta de entrada passa a ser a área (o setor), não a lista de POPs: os POPs vivem dentro do processo, e o processo dentro da área.
- **Página `/app/areas`** (antes redirecionava para Organizações): todas as áreas, com o número de processos; com mais de uma organização, agrupadas por ela (o título do grupo leva à organização). "Nova área" cria direto na organização quando só há uma; com mais, o diálogo pede a organização. Sem organização cadastrada, a página leva a Organizações.
- **Marcação no menu:** "Áreas" fica marcado também dentro de processo, POP, fluxograma e gravação; "Organizações", só nas telas de organização.
- **A lista geral de POPs continua** em `/app/pops`, aberta pelos atalhos do Início (publicados, rascunhos, "Ver todos os POPs").
- "Pessoas e acessos" ganhou ícone próprio (antes usava o mesmo das áreas).

## 52. A entrevista como uma ligação para a Maia; custos e métricas só no Painel da Maia (09/11/2026)

- **Para quem é entrevistado, a tela é uma ligação.** Ao começar, "Chamando a Maia…" (antes, "Ligando o microfone e a voz…"); os botões são "Ligar para a Maia" e "Continuar a ligação"; a legenda e os avisos falam da Maia pelo nome. Durante a conversa só a esfera, o tempo e os botões Pausar e Encerrar: **nenhum indicador nem custo**. No resultado, a descrição, a ficha, o que ficou em aberto e a conversa transcrita ("Maia:" e "Você:"); a seção "Como foi a conversa" saiu. Os avisos de pausa não falam mais em custo ("foi pausada para não gerar custo" virou só "foi pausada").
- **Painel da Maia** (`/app/maia`, item do menu em "Conta", só administradores; a API `GET /api/maia` exige administrador): o acumulado (entrevistas, tempo de voz, custo da voz, consultas, análises, total e média por entrevista), o resumo por mês, a tabela das entrevistas (entrevistado, situação, duração com sessões e pausas, reação, conexão e os custos) e **como a Maia está configurada** (apresentação, modelo e voz, preço por minuto, modelos de consulta e de análise, limites e as frases que a tela reconhece). Cada entrevista tem a sua página no painel (`/app/maia/<id>`), com os oito indicadores, os detalhes, as consultas e o diagnóstico da sessão (erros, eventos, ids das sessões na OpenAI). No resultado da entrevista, o administrador tem o atalho "Custos e métricas".
- **Por quê:** a entrevista está indo para o uso real; quem é entrevistado não precisa (nem deve) ver preço, reação em segundos e tokens. Os números continuam sendo medidos e guardados como antes; só mudou quem vê.
- A lista de entrevistas deixou de mostrar custo e totais. Os limites da sessão (45 min, 2 min de silêncio, 20 consultas) ficam em `LIMITES_ENTREVISTA` (`lib/entrevista/topicos.ts`), usados pelo motor e mostrados no painel.

## 53. Entrevistas da Maia dentro do processo, por convite (09/11/2026)

- **Decisão do Rafael:** a entrevista existe para compreender e analisar um **processo** (não um POP), então cada entrevista pertence a um processo e nasce dentro dele, por convite. O administrador ou gestor abre o processo, escolhe **até três pessoas** cadastradas (uma entrevista por pessoa; conversa em grupo, não) e envia o convite; a pessoa recebe um e-mail, entra com o login e liga para a Maia. Um processo pode ter várias entrevistas, com pessoas diferentes, e tudo o que sai delas fica acessível no processo. Níveis de acesso ficam como estão por enquanto (todo logado vê processos e resultados; a diferença é quem convida e quem conversa).
- **Relacionamentos:** processo 1 → N entrevistas; entrevista 1 → 1 entrevistado (`entrevistado_id`); a entrevista guarda quem convidou, quando, a nota do convite e quando o e-mail saiu. Status novo **`convidada`** antes de `em_andamento` (migração 0019). Quem já tem entrevista aberta no processo não recebe outra.
- **O que a Maia recebe:** o tema é o nome do processo; o contexto é montado na hora do convite com organização e área, a descrição do processo (texto puro, até 1.500 caracteres) e o pedido de quem convidou ("foque nas aprovações"). Ela chama a pessoa pelo nome (vem do convite).
- **Acesso (decisão 49 em prática):** só a pessoa convidada abre a sessão de voz, salva a conversa, consulta e grava áudio (o servidor confere a pessoa logada; 403 "outra pessoa"); gestores e administradores convidam, reenviam e cancelam convites, excluem entrevistas e podem gerar o resultado de novo. Quem abre a entrevista de outra pessoa vê de quem é e volta ao processo.
- **Telas:** seção **Entrevistas com a Maia** na página do processo (pessoa, situação, convite, falas, duração, pendências; "Ligar para a Maia" para a própria pessoa; reenviar e cancelar para gestores) com o diálogo de convite (busca, até três marcadas, nota); a tela "Entrevista com IA" perdeu o formulário solto e mostra "Suas entrevistas" e as demais, com o processo; o Início avisa "A Maia está esperando você…"; a página da entrevista mostra o processo no caminho e o pedido de quem convidou. O Painel da Maia ganhou o processo.
- **E-mail:** o convite sai pelo carteiro (`lib/server/carteiro.ts`, que escolhe o modelo pelo tipo da mensagem; hoje por SMTP, decisão 273). O convite leva um botão para `/app/entrevistas/<id>` (só são aceitos links https para o host do app). Se o e-mail falhar, ou se o carteiro ainda não estiver configurado em produção, o convite fica criado "sem e-mail", a tela avisa e dá para reenviar. O endereço do app nos links vem de `INC_APP_URL` ou da origem do pedido. Guia: `docs/convites.md`.
- **Fase 2 (a fazer):** a **síntese das entrevistas** do processo, consolidada pela Maia (Claude): visão consolidada, convergências, divergências entre entrevistados, dificuldades mais citadas e pendências. Depois, se o Rafael quiser, aproveitar a síntese na descrição do processo e no POP.
- As 16 entrevistas de teste de 07 a 09/11 saem do banco (decisão do Rafael, para o painel partir do zero com a chave nova da OpenAI).

## 54. Quem controla as entrevistas: o administrador gere, ninguém edita a conversa (09/11/2026)

- **Decisão do Rafael:** os administradores têm controle total das entrevistas, até excluir, mas não sobre o conteúdo gerado da conversa.
- **Administrador:** convida, reenvia, cancela convites e **exclui qualquer entrevista**, em qualquer situação (convidada, pausada, concluída, com erro), no processo, na tela de entrevistas e no Painel da Maia. Excluir apaga tudo (conversa, áudio e resultado) e pede confirmação. Não exclui enquanto a pessoa está na ligação (a conversa foi salva há menos de um minuto) nem enquanto o resultado está sendo gerado (409, "tente de novo em alguns minutos").
- **Gestor:** convida, reenvia e cancela convites pendentes; não exclui entrevista que já começou (403).
- **Ninguém edita o conteúdo:** a conversa (falas, áudio) só é gravada pela própria pessoa entrevistada, durante a ligação; o resultado é da Maia e, concluída a entrevista, não muda. Não há tela nem rota para editar transcrição ou resultado. Administradores e gestores só **geram de novo um resultado que falhou** (erro ou processamento parado); não encerram a conversa de outra pessoa nem refazem um resultado pronto.

## 55. Ajustes depois da primeira entrevista real (Matheus, 09/11/2026)

- **O que o teste mostrou:** o ciclo cadastro → login → convite → ligação → resultado funcionou em 10 minutos, sem erro. A Maia encerrou aos 5 minutos sem perguntar dificuldades, prazos, quem faz cada etapa nem o que acontece quando algo não é resolvido (viraram seis pendências); respondeu "ficou bem claro" quando o entrevistado perguntou "alguma dúvida?"; recomeçou frases por falar enquanto ele ainda pensava. A análise deduziu "dificuldades" que ele não relatou e um responsável tirado da área do cadastro. A conexão levou 43 s, dos quais 36 s foram a permissão do microfone na primeira vez.
- **Ajustes do Rafael (os "uhum" ficam como estão):**
  - **Lista de conferência obrigatória antes da despedida:** quem faz cada etapa (cargo e quantas pessoas), prazos, o que acontece quando algo dá errado ou não é resolvido, e o que costuma dar problema. "Alguma dúvida?" é convite para perguntar o que falta, não para dizer que ficou claro.
  - **Esperar a ideia concluir:** pausa no meio de um raciocínio não é a vez dela; se começou e a pessoa continuou, para e não retoma a frase cortada.
  - **Análise fiel:** "dificuldades" só com o que a pessoa relatou como problema (vazio e pendência quando não relatou); responsável só com o que ela disse; o contexto do processo serve para entender, não vira fato.
  - **Microfone antes de ligar:** a tela pede a permissão quando a pessoa marca "Estou ciente" ("Microfone pronto"); o motor recebe o microfone já liberado e a ligação não espera a permissão.

## 56. Voltar à ligação para fechar os pontos em aberto (09/11/2026)

- **Ideia do Rafael:** lacunas acontecem naturalmente. Em vez de uma nova entrevista, a pessoa volta na entrevista concluída, marca as pendências que quer responder e volta à ligação; a Maia já sabe o que vai acontecer, cumprimenta de volta e vai direto aos pontos.
- **Como ficou:** no resultado, a seção "Ficou em aberto" ganhou caixas de marcar e o botão **"Voltar à ligação para responder"** (para a própria pessoa) ou **"Pedir para Fulano responder"** (gestores e administradores marcam para ela). A entrevista volta a "em andamento" com o **complemento** registrado (migração 0020: `complemento` jsonb com os pontos, quem escolheu, quando e a partir de que fala a conversa continuou). A tela de ligar vira "Completar a entrevista", com a lista dos pontos e o botão "Voltar à ligação"; "Deixar como está" desfaz enquanto a conversa não continuou.
- **A Maia na volta:** recebe o histórico e a lista; abre com "Oi de novo, Matheus! Que bom que você voltou", diz que vão fechar os pontos e faz a primeira pergunta da lista; percorre só esses pontos, não refaz a entrevista nem a lista de conferência; despede-se com a frase final. Ao encerrar, o **resultado é refeito com a conversa inteira** (a análise integra as respostas e retira das pendências o que foi respondido); a transcrição marca onde a continuação começou.
- **Regras:** só entrevista concluída com resultado pode ser completada; só a pessoa entrevistada liga (como sempre); a situação aparece como "Completar: N pontos" nas listas, e o Início avisa "A Maia está esperando você para fechar N pontos…". Custa só a ligação do complemento e uma análise nova.

## 57. Custo de todas as análises e texto sem marcas de som (09/11/2026)

- **Custo:** completar a entrevista refaz o resultado, e cada análise é cobrada. Antes, a análise nova substituía o custo da anterior (o Painel da Maia mostrava só a última; no Matheus, US$ 0,04 em vez de cerca de US$ 0,17). Agora tokens e custo **somam** todas as análises, e o painel mostra quantas foram ("5 análises"). As análises antigas que já tinham sido substituídas não dão para recuperar; a soma vale dali em diante.
- **Marcas de som:** o reconhecimento de voz às vezes escreve "[sigh]", "(sigh)", "[cough]" e parecidos. Saem do texto ao montar a conversa nova, ao mostrar a conversa e no que a análise e a Maia leem; a risada continua como "(risos)". O que já está gravado não é alterado (decisão 54): a limpeza é feita na hora de mostrar e de ler.

## 58. Pendências que precisam de outra pessoa (09/11/2026)

- **O que o teste mostrou:** na volta do Matheus, a pergunta "o financeiro faz alguma aprovação antes de pagar?" ficou como pendência dele, mas ele disse que não tem acesso a essa informação. Voltar à ligação com ele não resolve: quem sabe é alguém do Financeiro.
- **Como ficou:** o resultado separa dois tipos de pendência. **"Ficou em aberto"** é o que a própria pessoa pode responder (não foi perguntado, ficou vago): dá para voltar à ligação (decisão 56). **"Para outra pessoa responder"** é o que ela disse não saber, não ter acesso ou ser de outra área, com **quem saberia** (área ou cargo). Durante a conversa, quando a pessoa não sabe, a Maia pergunta em uma frase quem saberia e segue.
- **No processo:** a seção de entrevistas junta as perguntas para outras pessoas de todas as entrevistas concluídas, por área ("Financeiro"), com quem não soube; gestores e administradores têm **"Convidar alguém de Financeiro"**, que abre o convite com o pedido já escrito ("Perguntas que ficaram para alguém de Financeiro: …", até 500 caracteres). A Maia recebe o pedido como contexto e foca nessas perguntas.
- Resultados anteriores ficam como estão (sem a separação); a separação aparece a partir da próxima análise.

## 59. As consultas da Maia também com o Sonnet (09/11/2026)
- **Pedido:** usar sempre o Sonnet, nunca o Haiku: o Sonnet é mais assertivo.
- **Como ficou:** as consultas no meio da conversa (decisão 41) usam o Claude Sonnet 5.5, o mesmo modelo da análise. Continuam sem raciocínio estendido (no Sonnet 5.5 isso é `thinking: between_tools`, porque ele recusa `disabled`), com esforço baixo e limite de 12 s. `INCFLOW_MODELO_CONSULTA` ainda troca o modelo.
- **Custo:** cerca de US$ 0,01 por consulta (antes, US$ 0,0002). A voz continua sendo quase todo o custo da entrevista.
- **Espera:** o Sonnet costuma demorar um pouco mais que o Haiku. O Painel da Maia mostra a espera de cada consulta; se passar de 12 s, a Maia diz que não conseguiu verificar e segue.
- **Preço do cache corrigido:** a leitura de cache do Sonnet 5.5 custa US$ 0,10 por milhão de tokens (0,05x da entrada, como no Opus 5.5), não US$ 0,20. A estimativa da análise ficava um pouco acima do real.
- **Preços são tabela fixa:** nenhuma API devolve preço (nem a de modelos da OpenAI, nem a da Anthropic). As APIs devolvem o uso (segundos de voz, tokens) e o app multiplica pela tabela publicada. O valor cobrado de fato só sai nos relatórios de custo das duas empresas, por dia e por organização, com chave de administrador (a chave do app recebe 403).

## 60. Menu "Conversas com a Maia": cada pessoa vê as suas (10/11/2026)
- **Pedido:** o menu passa a se chamar **Conversas com a Maia**; o usuário comum vê ali as conversas dele com a Maia; cada entrevista mostra de que processo é e a data e a hora.
- **Menu e página:** "Entrevista com IA" virou "Conversas com a Maia" (o selo "TESTE" saiu: não cabia ao lado do nome novo); a página e o caminho de volta da entrevista usam o mesmo nome. O endereço continua `/app/entrevistas`.
- **Quem vê o quê:** `GET /api/entrevistas` devolve a quem é **comum só as entrevistas em que ele é o entrevistado** (o filtro é no servidor); gestores e administradores continuam recebendo todas, separadas em "Suas conversas" e "Conversas de outras pessoas". A seção de entrevistas da página do processo não mudou: lá, todos veem as entrevistas daquele processo.
- **Cada linha:** o rótulo "Processo · Área", o nome do processo, e quando foi: **"Conversa em 09/11/2026 às 14:32"** (a hora em que a ligação começou, no fuso de quem está vendo), com a duração e as falas; se ainda não começou, **"Convite de 10/11/2026 às 09:05, por Fulano · ainda não começou"**. Entrevistas antigas sem processo aparecem como "Sem processo", com o tema.

## 61. Processos em pastas (10/11/2026)
- **Pedido:** ver os processos como pastas, no estilo da imagem de referência (cartões em forma de pasta), menores, sem menu de três pontos, só com o nome do processo, a data da última atualização e se a página pública está online ou offline. Validado em dois protótipos em HTML antes de ir para o app.
- **Onde:** na página da área (`/app/areas/:id`, abas Ativos e Arquivados) e em "Todos os processos" (`/app/processos`). O componente é `components/PastaProcesso.tsx`; a lista de processos do Início ("Processos sem POP") não mudou.
- **A pasta:** um quadrado de cor suave (fundo claro e miolo um pouco mais escuro; a cor sai do id do processo, então não muda de uma visita para outra e não tem significado), o nome em até duas linhas (o nome inteiro aparece ao passar o mouse), "Atualizado em dd/mm/aaaa" e o selo **Online** (verde) ou **Offline** (cinza), que é a chave da página pública do processo (decisão 35). A pasta inteira abre o processo. Cabem quatro por linha num notebook e duas no celular.
- **Arquivada:** cinza, com "Arquivado em dd/mm/aaaa" e o botão **Restaurar** na própria pasta.
- **Saíram da lista:** o resumo da descrição, o código e as contagens de gravações, fluxograma e POPs (continuam dentro do processo; a busca de "Todos os processos" ainda acha pelo código).
- **Servidor:** a área passa a devolver `link_publico_ativo` de cada processo (a lista de todos os processos já devolvia).
- **Correção junto:** o contador das abas (Ativos 8, Arquivados 1, e os filtros de POPs) usava a classe `conta`, a mesma do bloco da conta no menu lateral (decisão 50); o número aparecia embaixo do nome, com um traço. Virou `conta-aba`.

## 62. Biblioteca nova do fluxograma: "Biblioteca de Processos" (10/11/2026)
- **Pedido:** o estilo novo da biblioteca (arquivo do draw.io enviado pelo Rafael) vale para o fluxograma inteiro, tanto o que a IA desenha quanto o que a pessoa desenha à mão.
- **O estilo:** fundos claros com borda colorida de 1,5 e fonte Poppins. Quatro cores com sentido: verde começa, vermelho termina, amarelo decide, azul conecta; as caixas de apoio são brancas com borda cinza-azulada. Raia de cantos arredondados com a etiqueta azul da área. A tabela completa está em `docs/fluxograma.md`.
- **À mão (editor):** `templates/drawio/biblioteca-estilos.xml` passa a ser o arquivo novo, e `npm run biblioteca` gera os 25 elementos do painel (antes 24; entraram o início paralelo múltiplo e a seta secundária). O arquivo agora é uma folha com título, seções e legendas: só os elementos entram, cada um com o nome da sua legenda. A seta e a caixa que a pessoa desenha fora da biblioteca já saem no estilo novo (`defaultEdgeStyle`, `defaultVertexStyle`), e a paleta de cores do editor é a da biblioteca.
- **IA:** `lib/fluxo/estilos.ts` copia os estilos novos, um por tipo de nó. Mudanças no desenho gerado: a seta de retorno (laço) usa a **seta secundária**, cinza; as saídas do **gateway baseado em evento** usam as caixas de "Evento ocorrido" (azul, amarela, neutra); o **alerta** ganha o triângulo de atenção; a etiqueta de área com nome longo quebra em duas linhas e termina antes do primeiro corredor de setas. Tipo novo no esquema e no prompt: `inicio_paralelo`.
- **Correção de desenho junto:** quando duas saídas do mesmo gateway partiam pelo mesmo trecho, os rótulos caíam um em cima do outro (já acontecia no estilo antigo). Agora cada um vai para a chegada da sua seta.
- **Fluxogramas que já existem** não mudam sozinhos: continuam como foram salvos. Os gerados pela IA podem ser redesenhados no estilo novo pelo menu Reorganizar → "Refazer no padrão INC" (descarta os ajustes feitos à mão, por isso pede confirmação).
- **Conferência:** o draw.io (`embed.diagrams.net`) recusou o navegador automático da sessão de desenvolvimento, então o desenho foi conferido numa prévia própria (posições, tamanhos, cores e textos em Poppins), não no draw.io. Ficou para conferir no app: o painel da biblioteca no editor e a fonte Poppins no SVG publicado (o draw.io embute a fonte na exportação; a rota do SVG já aceita fonte embutida).

## 63. Fluxograma a partir das conversas com a Maia (10/11/2026)
- **Pedido:** criar (ou gerar de novo) o fluxograma do processo a partir de uma conversa com a Maia, no mesmo diálogo "Gerar com IA".
- **No diálogo:** as fontes passam a ser quatro abas: Descrever o processo, Transcrição, Áudio / vídeo e **Conversa com a Maia**. A aba nova lista as conversas **concluídas** do processo (quem falou, a data e a hora, a duração, as falas e quantos pontos ficaram em aberto), já marcadas; dá para desmarcar. Com mais de uma marcada (até cinco), a IA junta tudo num desenho só. Sem conversa concluída, a aba explica que é preciso convidar alguém na seção "Entrevistas com a Maia".
- **O que a IA lê:** o servidor monta o material (`textoParaFluxograma`, em `lib/server/entrevistas.ts`): o nome do processo e, de cada conversa, quem falou, o resumo que a Maia escreveu no fim (objetivo, o que dá início, resultado, etapas com quem faz, ferramentas, regras e exceções, dificuldades, o que ficou em aberto) e a **transcrição inteira**. O navegador manda só os ids das conversas (`POST /api/ia/fluxograma` com `origem: "entrevista"`); o servidor confere que são conversas daquele processo e que têm falas.
- **Como a IA usa:** a transcrição é a fonte e o resumo orienta; só entra no desenho o que a pessoa disse ou confirmou. As raias são as áreas ou os papéis citados como responsáveis. Se duas pessoas se contradizem, vale o que a maioria descreveu, com um alerta no nó; o que ficou em aberto e muda o caminho do processo também vira alerta. "Ínqui" na transcrição vira INC.
- **O resto não muda:** o fluxograma nasce como os outros gerados pela IA (estrutura guardada, estilo da Biblioteca de Processos, "Refazer no padrão INC" disponível). A conversa e o resultado da entrevista não são alterados.
- **Conferência:** a montagem do material e as recusas foram testadas com um banco de mentira, e o diálogo, no navegador com a API simulada. A chamada de verdade à IA não rodou no desenvolvimento (a sessão não tem a chave da Anthropic).

## 64. Só administradores cadastram pessoas (10/11/2026)
- **Regra (Rafael):** só administradores cadastram pessoas, mudam acessos e removem pessoas. Comum e gestor, não.
- **Como estava:** o servidor já recusava (as rotas de `/api/pessoas` exigem administrador e respondem 403 "Só administradores podem fazer isso"), e o item do menu só aparecia para administradores. Mas a tela `/app/pessoas` abria para qualquer pessoa que digitasse o endereço, com o formulário de cadastro à vista (a tentativa terminava no erro). O Painel da Maia tinha o mesmo jeito.
- **Como ficou:** as duas telas passam por `components/SoAdministradores.tsx`: para comum e gestor, mostram só o aviso "… é só para administradores" e o botão de voltar, sem formulário e sem pedir dados ao servidor. A ajuda dos níveis diz o que cada um pode: comum usa o INCFlow e conversa com a Maia quando é convidado; gestor também convida para conversas com a Maia; nenhum dos dois cadastra pessoas. No convite para entrevista, quando ninguém está cadastrado, o gestor lê "peça a um administrador para cadastrar".

## 65. O administrador tem acesso total às entrevistas (10/11/2026)
- **Regra (Rafael):** o administrador tem acesso total às entrevistas. Algumas telas diziam a ele que só quem foi convidado tinha acesso.
- **Onde travava:** ao abrir a entrevista de outra pessoa que ainda não tinha terminado (convite pendente ou conversa pausada), o administrador via só o cartão "Só quem foi convidado conversa com a Maia nesta entrevista" e um botão de voltar: sem a conversa, sem os dados do convite e sem ações. E o servidor recusava encerrar a conversa pausada de outra pessoa ("Só a pessoa entrevistada encerra a conversa").
- **Como ficou, para o administrador:** essa tela mostra a entrevista inteira: a situação, o convite (quando, por quem, se o e-mail saiu), o pedido do convite, quando a conversa começou, as falas e a duração, os pontos marcados para completar, **a conversa até agora** (com as gravações) e as ações: reenviar ou cancelar o convite, **encerrar e gerar o resultado** de uma conversa pausada, excluir a entrevista, desfazer o pedido de complemento e abrir os custos e métricas. O servidor aceita o encerramento pelo administrador, menos enquanto a pessoa está na ligação (409, "está conversando com a Maia agora").
- **O que continua só da pessoa convidada:** falar com a Maia (ligar, continuar, completar). A conversa fica registrada no nome de quem foi convidado, e ninguém edita o que foi dito (decisão 54); por isso o administrador não liga no lugar dela. A tela diz isso numa linha, sem bloquear nada.
- **Gestor e comum:** como antes (o cartão com o aviso). O gestor continua podendo reenviar e cancelar convites pela página do processo e gerar de novo um resultado que falhou.
- **Junto:** na conversa transcrita, quem não é a pessoa entrevistada lê o nome dela no lugar de "Você".

## 66. Os pontos em aberto param de se multiplicar (10/11/2026)
- **O que o Rafael viu (testes com o Rodrigo Agreli):** a conversa entrava num ciclo: voltava à ligação para responder os pontos em aberto e, no fim, apareciam pontos novos. A entrevista de Férias passou por sete análises e terminou com seis pendências; a do eSocial, por quatro.
- **A causa, lendo as conversas:** a cada volta a análise relia a conversa inteira e escrevia a lista de pendências do zero. Com isso: (1) reabria o que já tinha sido respondido, tratando a resposta nova como "contradição" com o que foi dito antes (o prazo de trinta dias, respondido três vezes); (2) não aceitava resposta curta ou negativa ("não costuma dar problema" voltava como pergunta); (3) transformava em dúvida falas de fundo que o microfone captou, sem ligação com a pergunta ("as vagas", "tinha que ser semanal"); (4) acrescentava curiosidades novas a cada rodada.
- **Depois de uma volta, a lista só diminui.** A análise recebe as pendências anteriores numeradas (com as que a pessoa escolheu responder marcadas) e devolve a situação de cada uma: respondida, em aberto ou "ela não sabe, é com outra pessoa". A lista nova é montada pelo código a partir daí (`pendenciasDepoisDoComplemento`): respondida sai; o que ela não sabe vai para "Para outra pessoa responder"; o resto fica. Pendência nova não entra, nem que a IA escreva uma. A descrição e a ficha continuam sendo refeitas com a conversa inteira.
- **Na primeira análise, menos pendências e melhores:** só o que faz falta para descrever o processo (etapa sem responsável, caminho de decisão sem explicação, prazo ou regra citada sem dizer qual), no máximo cinco. Pergunta respondida está fechada, mesmo com resposta curta ou negativa; o que foi dito depois vale sobre o que foi dito antes; curiosidade não é pendência; falas soltas, sem ligação com a pergunta, são ruído e são ignoradas.
- As entrevistas já analisadas ficam como estão; as regras valem para as próximas análises.

## 67. A Maia pergunta quem é a pessoa: área e o que faz (10/11/2026)
- **Pedido:** a Maia pegar a informação da pessoa que ela entrevista: a área ou o setor e um pouco do que ela faz.
- **Na conversa:** na abertura da primeira ligação, depois de se apresentar e avisar da gravação, a Maia pergunta de qual área a pessoa é e o que ela faz no dia a dia, e só então entra no processo. É uma pergunta só; ela não insiste nem aprofunda.
- **No resultado:** a análise guarda `entrevistado` (área e o que faz), só com o que a pessoa contou. O resultado mostra o cartão "Quem foi entrevistado" ("Sobre você", para a própria pessoa); na página do processo, a área aparece ao lado do nome; e o material do fluxograma gerado das conversas (decisão 63) leva essa informação, que ajuda a IA a escolher as raias.
- **Nas próximas entrevistas da mesma pessoa:** a Maia já sabe (lê da conversa concluída mais recente) e não pergunta de novo; a análise recebe o que ela já contou. Não há campo novo no cadastro de pessoas nem migração: fica no resultado da entrevista.

## 68. O fluxograma das conversas usa tudo o que a Maia gerou (10/11/2026)
- **Pergunta do Rafael:** o fluxograma gerado das conversas considera as pendências? Tem que considerar todo o conteúdo gerado.
- **Como estava (decisão 63):** iam a transcrição e parte do resumo: objetivo, início, resultado, etapas (com quem faz, ferramentas, regras e exceções), dificuldades, o que ficou em aberto e as perguntas para outra pessoa. Ficavam de fora a **descrição do processo** que a Maia escreveu, as **entradas e saídas** de cada etapa e a marca de onde a pessoa **voltou à ligação** para completar.
- **Como ficou:** de cada conversa vão quem é a pessoa (área e o que faz), a descrição do processo, a ficha inteira (etapas com quem faz, ferramentas, entradas, saídas, regras e exceções), as dificuldades relatadas, o que ficou em aberto, as perguntas para outra pessoa e a transcrição inteira, com a marca da volta ("o que ela disse daqui em diante vale sobre o que disse antes").
- **Como a IA usa cada parte:** a transcrição é a fonte e o resumo organiza; o que foi dito depois vale sobre o que foi dito antes. Pontos em aberto e perguntas para outra pessoa nunca viram resposta inventada: quando tocam uma etapa ou decisão, viram **alerta** no nó, com a pergunta; se uma decisão tem um caminho que ninguém explicou, ela é desenhada com o caminho conhecido e o alerta nela; ponto que não muda o desenho não vira anotação. Dificuldades relatadas viram **nota** curta no nó em que acontecem. A área da pessoa ajuda a saber de quem é a raia quando ela diz "a gente".

## 69. "Em andamento" é só com a pessoa na ligação, e aí ninguém mais entra (11/11/2026)
- **Pedido do Rafael:** uma entrevista que estava acontecendo aparecia como "Pausada". Tem que aparecer como em andamento, com um ícone; e, nesse caso, nem o administrador acessa a conversa até a entrevista terminar.
- **Por que aparecia "Pausada":** o sistema não sabia se a pessoa estava na ligação. Toda entrevista aberta com falas era chamada de pausada; para barrar a exclusão e o encerramento pelo administrador (decisões 54 e 65), o servidor adivinhava pela hora da última gravação (menos de um minuto), o que falhava nos dois sentidos: a conversa só é gravada quando há fala nova, então um silêncio longo parecia pausa, e qualquer gravação recente parecia ligação.
- **O sinal da ligação:** a entrevista ganhou um prazo, `em_ligacao_ate` (migração 0021). Ele nasce quando a sessão de voz abre, é renovado a cada 15 s pelo navegador de quem está falando (junto com a conversa, quando há fala nova, ou por um pulso leve, `POST /api/entrevistas/:id/pulso`, quando não há) e é apagado na pausa, no fim e quando a página fecha (`DELETE …/pulso`). Se o navegador cair sem avisar, o prazo vence sozinho em 45 s e a entrevista volta a "Pausada". Só a própria pessoa acende o sinal.
- **Nas telas:** enquanto o sinal vale, a entrevista aparece como **Em andamento**, num selo verde com o microfone e um ponto que pulsa, na página do processo, em "Conversas com a Maia", na página da conversa e no Painel da Maia. Fora da ligação, a entrevista aberta é "Pausada" (ou "Completar: N pontos"). As listas se atualizam sozinhas (de 10 em 10 s com alguém na ligação, de 30 em 30 s com entrevista aberta), então o selo aparece e some sem recarregar.
- **Ninguém entra durante a ligação:** para quem não é a pessoa entrevistada, inclusive o administrador, a linha da lista fica sem "Abrir" e sem "Excluir" ("Abre quando a ligação terminar") e a página da conversa mostra só o aviso "Fulano está conversando com a Maia agora". O bloqueio é do servidor, não só da tela: a entrevista vem sem as falas, as gravações e o resultado; excluir, encerrar, desfazer o complemento e usar a conversa num fluxograma respondem 409 (`em_ligacao`). Quando a ligação é pausada ou encerrada, a página abre sozinha e o administrador volta a ter o acesso da decisão 65.
- **A própria pessoa nunca fica trancada:** o sinal não bloqueia quem é a pessoa entrevistada (se a aba caiu e o prazo ainda não venceu, ela entra e continua normalmente).
- **Junto:** o administrador não precisa mais esperar um minuto depois da pausa para encerrar ou excluir; e o diálogo "Conversa com a Maia" do fluxograma não lista a conversa que está em ligação.
- **Sem recarregar (pedido do Rafael, no mesmo dia):** o Painel da Maia também se atualiza sozinho, com o mesmo selo. Quem está com a entrevista de outra pessoa aberta (a conversa pausada, o convite pendente ou a página da entrevista no Painel da Maia) percebe sozinho quando a ligação começa: a tela consulta só a situação, de 15 em 15 s (`GET /api/entrevistas/:id/situacao`, leve, sem a conversa), passa para o aviso de bloqueio e volta quando a ligação termina. Durante a ligação, a página da entrevista no Painel da Maia também fica fechada, porque as consultas e os erros guardados nas métricas trazem trechos da conversa.

## 70. O menu lateral é fixo na tela (11/11/2026)
- **Pedido do Rafael:** a sidebar tem que ser fixa. Em "Pessoas e acessos", ao rolar a página, o menu subia e ficava um vão vazio embaixo dele e embaixo do conteúdo. Não pode acontecer em nenhum menu, nem nos próximos.
- **Por que acontecia:** o menu era "grudento" (`position: sticky`), e um elemento grudento só acompanha a rolagem até o fim do bloco que o contém (o layout do app, da altura da janela). A lista de pessoas tem rolagem própria, e o texto invisível que os leitores de tela usam em cada linha ("Acesso de Fulano") ficava posicionado em relação à página inteira: os das linhas escondidas na rolagem da lista esticavam a página para baixo. A página ficava mais alta que o layout; ao rolar além dele, o menu ia junto e sobrava o vão.
- **Como ficou:** no computador, o menu é **fixo na tela** (`position: fixed`), do topo ao rodapé da janela, e o conteúdo começa depois dele (a margem acompanha o menu recolhido). Ele não depende mais da altura de página nenhuma, então nenhuma tela de hoje ou futura o tira de vista. O editor de tela cheia e os diálogos continuam por cima dele. No celular, nada muda: o menu segue sendo a barra do topo.
- **Junto:** o texto para leitores de tela (`.sr-only`) ficou preso no canto, então não estica mais a página nem deixa vão embaixo do conteúdo.
- **Teste:** passa por todas as telas do app (início, áreas, processos, POPs, organizações, conversas com a Maia, pessoas, Painel da Maia, gravação), em duas larguras de computador e no celular: rola até o fim e confere que o menu continua inteiro na tela, que o conteúdo começa depois dele e que não sobra vão embaixo.

## 71. Plus Jakarta Sans em toda a plataforma, Light nas descrições (11/11/2026)
- **Pedido do Rafael:** Plus Jakarta Sans em toda a plataforma. Nas descrições, primeiro a Work Sans; vendo o teste, ele preferiu uma variação da própria Plus Jakarta Sans parecida com a Work Sans e escolheu a **Light (300)**. As opções foram comparadas antes num HTML com telas reais do app (processo, resultado da Maia, área e conversas), com a troca entre as fontes de hoje e as novas.
- **Como ficou:** uma fonte só, a Plus Jakarta Sans (variável, pesos 200 a 800, com o itálico de verdade), no lugar da Sora (títulos) e da Manrope (texto). Fica em `app/fontes/` e entra pelo `next/font/local`, como antes (decisão 51); as páginas públicas e o login também mudam. Os PDFs e DOCX do POP continuam com a fonte do modelo (Roboto e Aptos), e o fluxograma continua com a fonte da biblioteca (Poppins).
- **O que é descrição (Light 300):** o texto escrito sobre o processo (a descrição do processo, os textos dos POPs, a página pública e o que a Maia escreveu: a descrição, a ficha, as dificuldades e os pontos em aberto) e os textos que explicam a tela (o subtítulo da página, a explicação dos cartões e os avisos de ajuda). O negrito dentro delas continua forte (700).
- **O que não é:** títulos, menu, botões, rótulos, nomes, datas e contagens, e dados curtos (o nome e a área de quem foi entrevistado, os sistemas de cada etapa). Quando o subtítulo da página é só dado ("3 processos", "Entrevistado: … · convite de …"), ele leva a classe `page-meta` e fica no peso normal. Avisos de erro também ficam no peso normal.

## 72. Entrevistas: ativa, arquivada, excluída (11/11/2026)
- **Pedido do Rafael:** organizar o arquivamento e a exclusão das entrevistas. Excluir só de dentro da entrevista e só depois de arquivar; a arquivada sai do processo e vai para uma área própria, com os dados preservados; dá para restaurar. A navegação foi proposta num protótipo clicável (telas reais do app) e aprovada como estava.
- **Os três estados:** *ativa* (no processo), *arquivada* (fora do fluxo, guardada inteira) e *excluída* (apagada de vez). O caminho é sempre ativa → arquivada → excluída; arquivada → ativa é "Restaurar". É o mesmo padrão dos processos e POPs (decisão 31).
- **No processo:** a seção "Entrevistas com a Maia" mostra só as ativas, sem "Excluir" nas linhas. Quando existe alguma arquivada, aparecem as abas **Ativas | Arquivadas**, com a contagem; a aba Arquivadas lista quando e por quem cada uma foi arquivada, com "Restaurar" e "Abrir".
- **Dentro da entrevista:** o botão **Arquivar** fica no alto, à direita, com confirmação (explica que nada é apagado). Arquivada, a página ganha uma faixa com quando e por quem, **Restaurar** e **Excluir definitivamente** (vermelho, com confirmação): a exclusão só existe ali. O resultado e a conversa continuam para consulta; não dá para continuar a ligação, pedir complemento, encerrar nem gerar o resultado de novo.
- **Em "Conversas com a Maia":** as mesmas abas, reunindo as arquivadas de todos os processos.
- **O que a arquivada deixa de fazer no processo:** sai da lista, do fluxograma gerado das conversas e das "Perguntas para outras pessoas"; não impede convidar a mesma pessoa de novo; e a área e a função da pessoa deixam de vir dela.
- **Quem faz o quê:** gestores e administradores arquivam e restauram; só administradores excluem definitivamente. Quem é comum não vê arquivadas: a conversa arquivada some da lista da própria pessoa entrevistada, e pelo endereço direto ela vê só o aviso "Esta conversa foi arquivada". O bloqueio é do servidor, não só da tela.
- **Casos de borda:** a entrevista pausada pode ser arquivada (a pessoa só continua depois de restaurada; se nesse meio-tempo ela foi convidada de novo no mesmo processo, a pausada não volta enquanto a outra estiver aberta). Não se arquiva durante a ligação nem com o resultado sendo gerado. Convite que ainda não começou não tem o que arquivar: continua com "Cancelar" na linha.
- **Painel da Maia:** a arquivada continua na conta dos custos, marcada "arquivada"; o botão de excluir que havia na página da entrevista no painel saiu.
- **Banco:** `arquivado_em` e `arquivado_por` em `entrevistas` (migração 0022).

## 73. Tela de login nova: cartão em duas partes, com a ilustração 3D (11/11/2026)
- **Pedido do Rafael:** ajustar o design do login a partir de uma tela de inspiração (cartão branco sobre um fundo em degradê, o formulário à esquerda e um painel colorido à direita com uma ilustração que avança sobre a parte branca), trocando a ilustração pela imagem 3D do processo que ele mandou (documento, engrenagem e servidor). O nosso login não tem as mesmas informações do exemplo.
- **Como ficou:** fundo em degradê suave (do azul-petróleo claro ao lilás, as cores do app e da ilustração) e um cartão branco de cantos bem arredondados. À esquerda, o logo, uma saudação curta, o título grande, a explicação, o campo preenchido (sem borda até ganhar o foco) e o botão em pílula com a seta. À direita, o painel lilás com a ilustração 3D, que avança sobre a parte branca e flutua de leve (parada para quem pede menos movimento).
- **O que não veio do exemplo:** senha, "esqueci a senha", entrar com Google, GitHub ou Facebook e "criar conta". O acesso continua sem senha (decisão 50): e-mail corporativo, código de 6 dígitos, "Reenviar código" e "Trocar e-mail". No lugar, uma linha explica: "Acesso sem senha: a cada entrada, você recebe um código no seu e-mail".
- **Logo:** o logo do menu tem o nome em branco, para fundo escuro. No cartão branco entra `public/logo-incflow-escuro.png`, o mesmo logo com o nome na cor do texto, gerado por `scripts/gerar-logo-escuro.mjs`.
- **Celular:** o painel com a ilustração vai para cima, menor, e o formulário ocupa a largura toda.
- **A ilustração** (`public/login-ilustracao.png`) tem 450 × 450 px: em telas de alta densidade fica um pouco suave. Uma versão com 900 px ou mais deixaria mais nítida, é só trocar o arquivo.
- **Substituída pela decisão 76** (o login do redesign).

## 74. Entrevista imediata: o administrador abre a sua na hora, sem convite (12/11/2026)
- **Pedido do Rafael:** quem já conhece o processo e quer ser entrevistado pela Maia precisava se convidar, abrir o e-mail do convite e só então entrar. O fluxo tem que ser instantâneo, sem o autoconvite. Por enquanto, só para administradores.
- **Como ficou:** na página do processo, a seção "Entrevistas com a Maia" ganhou o botão **Iniciar entrevista agora**, ao lado de "Convidar para entrevista". Um clique abre a entrevista no nome de quem clicou e leva direto para a tela de ligar para a Maia: sem convite, sem e-mail. Continuam o aviso de que a conversa é gravada e o botão "Ligar para a Maia": a ligação precisa do consentimento e do microfone, e o navegador só libera o áudio com um clique da pessoa.
- **Quem pode:** só administradores. A regra está num lugar só de cada lado (`podeIniciarSemConvite`, em `lib/server/entrevistas.ts` e em `lib/auth/eu.ts`): liberar outro perfil depois é mudar essas duas linhas. Gestor e comum não veem o botão, e o servidor recusa (403).
- **Uma aberta por pessoa em cada processo:** se a pessoa já tem uma entrevista aberta no processo (convite pendente ou conversa pausada), o botão leva para ela em vez de criar outra. Com a anterior concluída ou arquivada, abre uma nova.
- **Como aparece:** a entrevista nasce sem convite (`convidado_em` vazio, sem `convidado_por`). Enquanto a ligação não começa, a linha mostra "Aberta sem convite em …" e o selo "Ainda não começou", sem "Reenviar convite" (não há e-mail); "Cancelar" apaga a entrevista vazia. Depois da primeira ligação, ela segue igual às outras (pausar, concluir, complemento, arquivar).
- **Sem migração:** usa as colunas que já existem.

## 75. Redesign: sistema de cores novo (12/11/2026)
- **Pedido do Rafael:** reformular o design de toda a plataforma a partir de telas desenhadas com uma IA, enviadas aos poucos. A primeira entrega foi o **sistema de cores** e a **tela de login**; as cores ficam guardadas para todas as telas seguintes.
- **O sistema:** quatro famílias com papel fixo (**índigo** = ação e marca, **teal** = Maia e IA, **verde** = concluído e no ar, **rosa e pêssego** = atenção) sobre uma base de neutros (80% da tela). Seis regras de uso (um só botão índigo sólido por área, teal só para IA, verde, rosa e pêssego só para estado, texto sempre em tom 700 ou mais escuro, selos com fundo 100, texto 700 e ponto 500, botão sólido teal ou rosa só nos tons 700/600). Tudo em `docs/design/sistema-de-cores.md`, com a referência em `docs/design/referencias/`.
- **O que muda em relação a hoje:** a cor de ação deixa de ser o azul-petróleo (`#005f73`) e passa a ser o índigo (`#4338CA`); o teal fica reservado ao que a Maia e a IA fazem. O fluxograma continua com as cores da biblioteca (decisão 62) e a fonte continua a Plus Jakarta Sans (decisão 71).
- **Como entra:** as cores estão como variáveis em `app/globals.css` e são aplicadas tela a tela, à medida que as telas do redesign chegam e são validadas.

## 76. Redesign: tela de login (12/11/2026)
- **Pedido do Rafael:** a tela de login do redesign, no sistema de cores novo (decisão 75), com a ilustração que ele mandou (`docs/design/referencias/login.webp` é a referência), ajustada às cores do sistema; **o logo continua o original** (o símbolo em degradê com o nome), não o quadrado índigo com "∞" do desenho.
- **Como ficou:** fundo neutro (`#F6F7F9`) e um cartão branco em duas partes. À esquerda, o logo, "Entrar no INCFlow", a explicação, o campo "E-mail corporativo" com borda, o botão índigo na largura toda (cinza enquanto o e-mail está vazio), a caixa "Acesso sem senha" com o escudo e, embaixo, a ajuda "Não consegue entrar? Só pessoas cadastradas têm acesso. Fale com um administrador da sua empresa." À direita, o painel índigo-claro (`#E0E7FF`) com a ilustração e a frase "Gestão de conhecimento do estratégico ao operacional". Foco dos campos com o anel índigo (`#A5B4FC`), erros em rosa 600, links em índigo 700. A etapa do código segue o mesmo desenho.
- **A ilustração** (`public/login-ilustracao.svg`, vetorial, nítida em qualquer tela) é a do Rafael com as cores trocadas pelas do sistema por `scripts/recolorir-ilustracao-login.py`: contornos e moldura em índigo 950, círculos e roupas em índigo 700 e 500, detalhes em índigo 300 e 100, o diamante, os terminais, a lâmpada e as placas em pêssego e rosa 400, e sem o fundo branco. A imagem 3D da decisão 73 saiu.
- **O que não muda:** o fluxo (e-mail, código de 6 dígitos, reenviar e trocar e-mail) e a fonte (Plus Jakarta Sans). No celular, o painel com a ilustração e a frase vai para cima.

## 77. Redesign: menu lateral, página do processo e diálogo de convite (12/11/2026)

Segunda tela do redesign (referência em `docs/design/referencias/processo.webp`), no sistema de cores da decisão 75.

- **Cores de base para o app todo.** As variáveis antigas (`--primary`, `--bg`, `--ink`, `--line`, `--danger`) passaram a apontar para o sistema novo: índigo na ação, neutros no resto. As telas ainda não redesenhadas herdam as cores por aqui, para o app não ficar metade teal, metade índigo. O que é da IA ("Melhorar com IA", "Gerar com IA", convidar para entrevista) ficou em teal, como manda a decisão 75; na imagem de referência o "Melhorar com IA" aparece em índigo, e valeu a regra do sistema de cores.
- **Menu lateral** branco, com o logo original (nome escuro), item ativo em índigo claro, botão de recolher ao lado do logo e o cartão da conta (iniciais, nome, nível e sair) no rodapé.
- **Página do processo:** caminho no topo, cabeçalho com avatar de iniciais, selo "Processo", código com copiar e a área; abas **Visão geral**, **POPs** e **Entrevistas** (a aba fica no endereço: `#pops`, `#entrevistas`). A aba ativa fica em índigo (texto 700, fundo 100, sublinhado e contagem sólida); as outras, em cinza, ficam brancas ao passar o mouse. Na visão geral, o fluxograma e a descrição à esquerda; à direita, os cartões Resumo, Página pública (chave em índigo) e Entrevistas com a Maia (botão teal "Convidar pessoa"), nessa ordem. O cartão "Atividade recente" chegou a entrar e foi removido a pedido do Rafael.
- **Resumo** (o primeiro cartão da coluna lateral): organização, área, POPs (com quantos publicados), entrevistas ativas e a data da alteração mais recente entre o processo, o fluxograma e os POPs.
- **Diálogo de convite** no estilo novo: ícone da Maia, busca, pessoas com avatar, botão teal. Os demais diálogos herdam a moldura nova (cantos, borda, foco).
- **Ficou de fora, a pedido do Rafael:** o cartão "Maturidade do processo".
- **Ficou para depois:** "Regras de negócio" (aba e cartão). É funcionalidade nova: a Maia extrair regras das entrevistas para o gestor confirmar pede tabela, extração e tela próprias. A barra fixa de formatação da descrição também não entrou: a barra continua aparecendo ao clicar no texto.

## 78. Redesign: aba POPs da página do processo (12/11/2026)

Referência em `docs/design/referencias/processo-pops.webp`. Só com o que já temos, sem mudar o banco.

- **Um cartão** com "POPs do processo", a explicação e o botão "Novo POP"; embaixo, o filtro por situação (**Todos**, **Rascunhos**, **Publicados**, cada um com a contagem; **Arquivados** só aparece quando há algum) e a busca por nome ou identificação. No rodapé, "Mostrando X de Y POPs".
- **Cada linha:** ícone na cor da situação (pêssego no rascunho, verde no publicado, cinza no arquivado), nome com o selo (Rascunho, Publicado ou Publicado · offline), e a linha de dados: identificação (ou **"Sem identificação · Definir"**, em pêssego, que leva ao campo no POP), versão e data. À direita, o botão PDF (o DOCX saiu na decisão 79) e a ação: **"Continuar edição"** (índigo, retoma onde parou) no rascunho, **"Abrir POP"** no publicado, **"Restaurar"** no arquivado.
- **"Sem código" virou "Sem identificação"**: no INCFlow o "código" é o identificador interno; o que falta preencher é a "Identificação POP" (ex.: POP-001), que é o que a linha mostra.
- **Selos no sistema de cores** (vale para o app todo): Rascunho em pêssego, Publicado em verde, Publicado · offline em rosa.
- **Não entrou:** a aba "Regras de negócio" da imagem (mesma avaliação da decisão 77).

## 79. O POP sai só em PDF: o DOCX saiu da plataforma (12/11/2026)

**Pedido do Rafael:** não ter mais a opção de baixar o POP em DOCX; agora é somente PDF. Não é só um ajuste de tela: a plataforma deixa de ter a funcionalidade.

- **Telas:** saíram os botões DOCX do editor do POP, da lista de POPs, da aba POPs do processo e da página pública do POP. Os textos que citavam "o PDF e o DOCX" passaram a citar só o PDF.
- **Servidor:** saíram as rotas `/api/pops/<id>/docx` e `/api/publico/pops/<link>/docx` (respondem 404), o gerador `lib/pop/docx.ts`, o template com marcadores (`modelo-pop-v3.template.docx`), o script que o gerava (`npm run modelo-pop`) e as bibliotecas `docxtemplater` e `pizzip`. O que o PDF aproveitava do gerador antigo (dados, cores, cabeçalho e sequência de passos) foi para `lib/pop/documento.ts`.
- **Fica:** o `Modelo_POP_v3.docx` original, como referência do layout, e as imagens já extraídas dele (`templates/pop/imagens/`), que o PDF usa. Se o modelo mudar, as imagens novas precisam ser extraídas à mão (o script saiu junto com o DOCX).
- Muda o que dizem as decisões anteriores que falam do DOCX (entre elas, 18, 19, 21, 24, 28, 29, 31, 32, 34, 35 e 37): onde citam os dois formatos, vale só o PDF.

## 80. Redesign: editor do POP (12/11/2026)

Referência em `docs/design/referencias/pop.webp`. Só com o que já temos, sem mudar o banco; o que o editor salva continua igual.

- **Esqueleto igual ao da página do processo:** caminho no topo (termina em "POP <identificação>"), cabeçalho com o ícone na cor da situação, o selo "POP", a situação, a data da publicação e "Tudo salvo"; à direita, mover e arquivar como ícones e "Baixar PDF". Para o rascunho continuam "Pausar e sair" e "Publicar" (e "Publicar alterações", em pêssego, quando há alteração não publicada). O fundo pêssego da página saiu: fundo neutro.
- **Coluna principal:** Identificação (com a faixa "Preenchidos automaticamente": código do processo e data de criação), Objetivo, Envolvidos (com os títulos Área e Cargo), Procedimentos, Fluxograma do processo, Referenciado em e Histórico de revisões.
- **Coluna lateral** (acompanha a rolagem): Página pública (o mesmo cartão do processo), **"Nesta página"** (índice das seções, com a marca verde no que já está preenchido e as contagens) e Gravações de tela.
- **Procedimentos em etapas e passos:** o que o editor chamava de "procedimento" passou a se chamar **etapa** ("Etapa 1", "Adicionar etapa"), e o passo aparece como "Passo 1.2" (etapa.passo). O número do passo continua editável para mover de posição. O print fica ao lado das ações (Marcar tela, Trocar print, Remover imagem).
- **Atenção:** no PDF os passos continuam numerados do início ao fim do POP (Passo 1, 2, 3…), como no modelo; só o editor mostra etapa.passo.
- **Ficou como está hoje:** "Área" continua campo de texto (na imagem é uma lista); "Adicionar passo com print", "Levar telas para os passos" e o histórico de revisões, que a imagem não mostra, foram mantidos. O botão DOCX da imagem não existe (decisão 79).

## 81. Redesign: Pessoas e acessos (12/11/2026)

Referência em `docs/design/referencias/pessoas.webp`. Só com o que já temos, sem mudar o banco nem as regras de acesso.

- **Lista "Pessoas com acesso"** num cartão: contagem, busca por nome ou e-mail e filtro por acesso com a contagem (**Todos**, **Administradores**, **Gestores**, **Comuns**). Cada linha tem o avatar de iniciais, nome, e-mail, a lista para mudar o acesso (em índigo quando é Administrador) e a lixeira para remover. Quem está logado aparece com o selo "você" e não pode mudar o próprio acesso nem se remover, como já era.
- **"Cadastrar pessoa"** foi para a coluna lateral, com o acesso escolhido em cartões que explicam cada nível; embaixo, o cartão "Acesso sem senha".
- **Três níveis, não dois:** a imagem mostra só Comum e Administrador, mas o INCFlow tem também o **Gestor** (convida pessoas para conversas com a Maia, decisão 53). O Gestor foi mantido no filtro, na lista e no cadastro.
- **Botão principal desabilitado** fica cinza (vale para o app todo), como na imagem.

## 82. Redesign: página da organização, com as áreas em pastas (12/11/2026)

Referência em `docs/design/referencias/organizacao.webp`. Só com o que já temos, sem mudar o banco.

- **Cabeçalho:** voltar para Organizações, a sigla da organização num quadrado índigo escuro, o nome (editável, como antes) e "Organização · N áreas · N processos". À direita, o menu "…" (onde ficou "Excluir organização") e "Nova área".
- **Áreas em pastas:** cada área é uma pasta com a sigla colorida, o nome e, embaixo, a quantidade de processos. **O ícone da quantidade é uma engrenagem, não uma pasta** (pedido do Rafael: representa melhor "processos"). A pasta inteira abre a área. No fim, a pasta tracejada "Nova área".
- **Busca, ordem e vista:** busca por nome, ordem (A–Z, Z–A, mais processos) e a troca entre pastas e lista. A escolha vale enquanto a página está aberta; não fica guardada.
- **Siglas dos avatares:** organização, área e processo usam a primeira palavra quando ela já é uma sigla ("INC", "SST"); senão, a inicial das duas primeiras palavras, pulando "de", "da", "e" ("Baú da Felicidade" → BF). Pessoas usam a inicial do primeiro e do último nome.

## 83. Redesign: gravação de tela, com player próprio (12/11/2026)

Referências em `docs/design/referencias/gravando.webp` e `gravacao.webp`. Sem mudar o banco nem a forma de gravar.

- **Player próprio, sem biblioteca.** O vídeo da gravação tocava com os controles do navegador. Agora o player é nosso (`components/gravacao/PlayerSegmentos.tsx`): moldura índigo escura, vídeo arredondado, botão de tocar, tempo e a **linha do tempo com cada tela marcada como um número; clicar no número leva até a tela**. Também dá para clicar ou arrastar na linha, usar as setas do teclado (5 s), tirar o som e abrir em tela cheia.
- **Por que sem biblioteca:** o que a imagem pede (controles e marcadores sobre a linha do tempo) se faz com o `<video>` do navegador e pouco código. Uma biblioteca de player (Vidstack, Plyr, Video.js) traria peso e tema próprios, e nenhuma resolve o que temos de particular: a gravação é salva em várias partes (uma a cada 3 minutos, ou uma por retomada) que precisam tocar em sequência numa linha do tempo só. Isso já era código nosso e continua sendo.
- **Tela da gravação:** caminho (processo › POP › Gravação), cabeçalho com o resumo (tempo, telas marcadas, quantas no POP), "Continuar gravando", "Abrir POP" e o menu "…" com "Excluir gravação". A faixa pêssego avisa das telas novas, com "Levar N telas para o POP". Cada tela tem o número, o tempo (leva ao vídeo), "Marcar na tela", "Incluir no POP", a lixeira e a instrução do passo.
- **Tela "Gravando":** título com o selo REC, o cartão com o tempo grande, pausar, Encerrar, o botão "Incluir esta tela no POP" e a instrução do passo; embaixo, as telas marcadas. Ao lado, os cartões "Janela flutuante" e "Para uma boa gravação". O painel da janela flutuante usa o mesmo desenho.
- **Não mudou:** a tela de preparar a gravação (nome, microfone e áudio), que só herdou as cores novas.

## 84. Meu perfil (12/11/2026)

Tela nova do redesign (referência em `docs/design/referencias/perfil.webp`): não existia. Avaliação do que a imagem pede e o que entrou.

- **Entrou agora:** a página **Meu perfil** (`/app/perfil`), aberta pelo cartão da conta no rodapé do menu. Cada pessoa vê e muda só o próprio perfil: nome, **cargo**, **área** (uma das áreas cadastradas), **gestor(a) direto(a)** e **"O que você faz"**, com "Melhorar com IA". Salva sozinho. No topo, quanto do perfil está preenchido (nome, e-mail, cargo, área e atividades; o gestor é opcional). Ao lado, o cartão **Acesso** (tipo de acesso, e-mail de entrada e organização), só para ver: e-mail e nível continuam com os administradores, em Pessoas e acessos.
- **A Maia usa o perfil:** quando a pessoa preencheu a área, o cargo ou as atividades, a Maia já abre a entrevista sabendo quem ela é e não pergunta de novo (a mesma regra da decisão 67, que antes só valia para o que a pessoa contou numa conversa anterior). O perfil vale mais que a conversa antiga.
- **Banco:** migração `0023_perfil.sql` (colunas `cargo`, `area_id`, `gestor` e `atividades` em `pessoas`, todas opcionais). Antes da migração, a página abre, avisa e não deixa salvar; o resto do app e a Maia seguem como antes.
- **"Processos em que você participa"** mostra só o papel que o INCFlow sabe de verdade: **Entrevistado** (os processos sobre os quais a pessoa conversou com a Maia). Os outros papéis da imagem ficaram para depois, porque hoje não há esse dado: **Responsável** (o processo não tem um responsável cadastrado), **Elaborador** ("Elaborado por" no POP é texto livre, não a pessoa) e **Executor** ("Executor" no POP é um cargo em texto livre). Para tê-los, é preciso ligar processos e POPs a pessoas, o que é uma entrega própria.
- **Ficou para depois:** a foto do perfil (a imagem tem o botão de câmera; pede envio e armazenamento de imagem).

## 85. Redesign: resultado da entrevista (12/11/2026)

Referência em `docs/design/referencias/entrevista.webp`. **Pedido do Rafael:** manter as informações que a tela já tem (ele gosta da estrutura atual) e só seguir o desenho da imagem; a quantidade de falas não precisa aparecer.

- **As mesmas informações, no desenho novo.** À esquerda, a **Ficha do processo** (os destaques Objetivo, Começa quando e Termina com; as etapas numeradas, com o responsável, o que entra, o que sai, as ferramentas, as regras de negócio em teal e as exceções em pêssego; as dificuldades relatadas), a **Descrição do processo** e a **Conversa transcrita**. Ao lado, **Ficou em aberto** (cada dúvida num cartão com a caixa de marcar; o botão fica travado até marcar alguma), **Quem foi entrevistado** e **Para outra pessoa responder**.
- **Cabeçalho:** caminho, o ícone da Maia, o tema com o selo "Entrevista concluída" e "Entrevista com Fulano · convite de Sicrano em data". O mesmo cabeçalho vale para as outras telas da entrevista.
- **Saiu a quantidade de falas** do título da conversa transcrita. (Nas outras telas da entrevista, onde ela explica o estado da conversa pausada, continua.)
- **Não entrou o que a imagem tem e o INCFlow não tem:** "Gerar POP com esta ficha", "Ouvir conversa" com o player em ondas, a busca na conversa, "Carregar mais falas" e "Regras encontradas". A conversa continua recolhida, abrindo ao clicar, com os áudios no player do navegador.

## 86. Redesign: a tela da ligação com a Maia (12/11/2026)

Referência em `docs/design/referencias/ligacao.webp`. Sem mudar o banco nem o jeito de a Maia conversar.

- **Tela inteira, sem o menu:** quem está na ligação vê só a entrevista. No topo, "Entrevista sobre <processo>", quem convidou e a área, o tempo de conversa e **Sair** (pausa a entrevista e sai; a conversa fica guardada).
- **A esfera vibra só com a voz da Maia** (pedido do Rafael): a voz de quem é entrevistado não mexe mais nela. Embaixo, o que a Maia está fazendo ("Maia está ouvindo", "Maia está falando", "Chamando a Maia…") e os controles: **microfone** (desliga e religa), **Pausar** e **Encerrar entrevista**.
- **Sem transcrição ao vivo.** A imagem traz a transcrição ao lado e ela chegou a entrar, mas o Rafael pediu para tirar: a tela da ligação continua sem o texto da conversa, como na decisão 52. A conversa transcrita aparece depois, no resultado.
- **Microfone desligado:** a Maia não ouve nada e a tela avisa. As proteções de custo continuam valendo (muito tempo em silêncio, a ligação pausa sozinha).
- **Não entrou, porque o INCFlow não tem esse dado ao vivo:** o **"Roteiro da conversa"** (os tópicos marcados conforme a conversa anda) e os selos **"Regra de negócio identificada"** nas falas. Os dois pedem que a Maia avise, durante a ligação, em que tópico está e o que reconheceu; é uma entrega própria, junto com as regras de negócio (decisão 77).

## 87. Editor do POP em abas: Conteúdo e Recursos (12/11/2026)

- O editor do POP ganhou duas abas, no mesmo estilo das abas do processo: **Conteúdo** (identificação, objetivo, envolvidos, procedimentos, referências, histórico e a coluna lateral) e **Recursos**.
- **Recursos** reúne o que apoia o POP: o fluxograma do processo e as gravações de tela (gravar, abrir, continuar e levar as telas para os passos). O número na aba é a soma das gravações com o fluxograma, quando existe.
- A aba fica no endereço (`#recursos`), então recarregar ou compartilhar o link abre no mesmo lugar. O índice "Nesta página" troca de aba sozinho quando o destino está na outra.
- À direita das abas fica o resumo "N etapas · N passos".
- Nada muda no banco.

## 88. Áreas em cartões, sem forma de pasta (12/11/2026)

- Corrige a decisão 82: a forma de pasta é só dos **processos**. As áreas voltam a ser cartões simples: ícone da área num quadrado colorido, nome e "N processos".
- O mesmo cartão (`components/CartaoArea.tsx`) vale na lista de Áreas e na página da organização; nesta, a busca, a ordem, a vista em lista, o menu "…" e o cartão tracejado "Nova área" continuam.
- A cor do quadrado sai da paleta dos avatares, fixa por área.
- Nada muda no banco.

## 89. Regras de negócio: uma segunda finalidade para a Maia (12/11/2026)

A entrevista com a Maia passa a ter uma **finalidade**: mapeamento de processo (a de sempre) ou **regras de negócio**. Cada uma tem a sua condução, a sua análise e o seu convite.

- **Escopo:** as regras são do processo. Cada regra se aplica ao processo inteiro ou a um POP dele. Regras de uma área inteira ficam para depois.
- **Condução da entrevista de regras** (`instrucoesDeRegras`, em `lib/server/entrevistas.ts`): a Maia avisa, na abertura, que não vai pedir o passo a passo. Fecha uma regra por vez (a condição, o valor ou o prazo, a quem se aplica, a exceção), pede casos reais, testa a regra com uma situação no limite, desconfia de "sempre" e "nunca", pergunta de onde a regra vem e o que acontece quando não é cumprida, e repete cada regra para a pessoa confirmar. Se a pessoa começa a descrever etapas, traz de volta para a regra. Antes de se despedir, confere limites e alçadas, prazos, proibições, exceções e comportamento. O jeito de falar e as políticas de voz são os mesmos do mapeamento. A Maia já entra sabendo as regras confirmadas do processo e as dúvidas marcadas para a conversa.
- **Análise** (`lib/server/regras.ts`): no fim, o Claude separa as regras que a pessoa afirmou ou confirmou. Cada sugestão vem com o tipo (**RN**, regra de negócio, ou **RC**, regra de comportamento), o trecho da fala e o número da fala (que vira o ponto da gravação), o POP a que se aplica e, se for o caso, o possível conflito com uma regra já confirmada. A análise recebe as regras confirmadas, as sugestões em revisão e as descartadas, para não repetir.
- **Nada entra sem confirmação.** As sugestões ficam na aba **Regras de negócio** do processo. Quem confirma, edita e descarta é **a pessoa escolhida para o processo** por um gestor ou administrador (pode ser a própria pessoa entrevistada) e os administradores. Só a regra confirmada ganha código (RN-01, RC-01: sequência por processo e por tipo). Regra escrita à mão por quem confirma já nasce confirmada. Quem confirma vê, no Início, o aviso das regras à espera.
- **Conflito e dúvida:** quando a sugestão pode conflitar com uma regra confirmada, a aba avisa e oferece "Perguntar na próxima entrevista". A dúvida vai para as instruções da Maia na próxima entrevista de regras do processo; o que a pessoa responder fica anotado na sugestão, e quem confirma decide.
- **Ouvir o trecho:** o botão toca a gravação a partir da fala. O navegador passa a guardar onde cada sessão de voz começa na linha do tempo (`bases_ms`), para achar a fala quando a conversa teve pausas.
- **Convite:** o diálogo pede a finalidade e o e-mail muda com ela (`finalidade` nos dados do carteiro; ver `docs/convites.md`). Uma pessoa pode ter uma entrevista aberta de cada finalidade no mesmo processo.
- **Fontes:** só as entrevistas de regras. A conversa de regras não entra no fluxograma. Ler também os POPs e as fichas das entrevistas de mapeamento fica para depois.
- **Banco:** migração 0024 (`entrevistas.finalidade`, `processos.confirmador_regras_id` e a tabela `regras`). Enquanto ela não está aplicada, o app segue como antes: a aba não aparece e o convite não mostra a finalidade.
- **Ficou para a segunda entrega:** as regras confirmadas na página pública do processo e numa seção do PDF dos POPs.

## 90. Ajustes da Maia de regras depois da primeira entrevista real (13/11/2026)

A primeira entrevista de regras de negócio de verdade (6 minutos, com uma volta para completar) mostrou pontos a acertar na condução e na análise.

- **Condução:**
  - perguntar com palavras do dia a dia e com exemplos, sem termos de análise ("condição", "o que precisa ser verdade"), que confundiram a pessoa;
  - resposta vaga ("talvez", "acho que") pede um exemplo do que entra e do que não entra antes de seguir;
  - caso real: pedir uma vez só por regra e não insistir;
  - se a pessoa disser que a pergunta não é sobre regra, concordar e seguir, sem discutir;
  - se a pessoa falar de regras de outro assunto, perguntar se valem para o processo da entrevista.
- **Análise:**
  - quem autoriza ou aprova faz parte da regra, não vira regra separada ("o CEO dá o aval" tinha virado uma sugestão à parte);
  - falta de regra ("não tem formato obrigatório") e recomendação ("o ideal é") não viram regra;
  - "o que um cargo pode decidir" é regra de negócio (alçada), não de comportamento;
  - a regra só vai para um POP quando o assunto dela aparece no nome ou no objetivo dele (uma regra sobre projetos estratégicos tinha ido para o POP de sorteio);
  - o trecho sai sem hesitações e repetições;
  - pendência é sobre regra, não sobre como uma tarefa é feita (formato, canal, antecedência).
- As regras já confirmadas não mudam. Nada muda no banco.

## 91. Definição como terceiro tipo de regra, ajuda dos tipos e a saudação da Maia (13/11/2026)

- **Definição (DF):** além da regra de negócio (RN) e da regra de comportamento (RC), a regra pode ser uma definição: o que um termo quer dizer no processo ("Projeto estratégico: …"). As regras dependem dessas palavras, e a primeira entrevista real mostrou isso (a regra sobre projetos estratégicos ficou sem dizer quais são). Tem numeração própria (DF-01) e filtro na lista. Boa prática ("o ideal é") continua fora: não é regra.
- **Maia:** na entrevista de regras, quando uma regra depende de uma palavra que cada um entende de um jeito, ela pergunta o que a palavra quer dizer, com um exemplo do que é e do que não é, e confirma. A análise registra como definição só o que a pessoa explicou com clareza; termo vago vira pendência.
- **Ajuda dos tipos:** um botão de informação bem à vista, em rosa claro, abre a explicação da diferença entre os três tipos (o que é, como reconhecer, exemplos, o que não é regra). Fica em "Para revisar", no cartão "Tipos de regra" e ao lado da escolha do tipo, ao criar ou editar uma regra. O texto sai de `TIPOS_REGRA`, em `lib/entrevista/topicos.ts`.
- **Saudação:** a Maia cumprimenta com "bom dia", "boa tarde" ou "boa noite", pelo horário de Brasília na hora em que a ligação começa (5h às 12h, 12h às 18h, e o resto), na abertura e quando a pessoa volta. Vale para as duas finalidades.
- **Banco:** migração 0025 (o tipo `definicao` na tabela `regras`). Enquanto ela não está aplicada, criar uma definição à mão avisa o que falta, e a definição que a Maia sugerir entra como regra de negócio, para não se perder.

## 92. Ajuda dos tipos de regra: ícone discreto e texto simples, sem exemplos (13/11/2026)

- Ajusta a decisão 91. O botão de ajuda passa a ser **só o ícone de informação**, sem texto, num rosa bem claro e pequeno (32 px): o anterior chamava atenção demais.
- A explicação de cada tipo deixa de trazer exemplos e "como reconhecer": um exemplo que não encaixa na realidade de quem lê confunde mais do que ajuda. Fica um texto curto, em linguagem simples, para qualquer pessoa: o que é a regra de negócio, a de comportamento e a definição, mais "Na dúvida" e "O que não é regra".
- O campo de escrever a regra troca o exemplo por uma dica do que escrever em cada tipo.
- Nada muda no banco.

## 93. Cabeçalho do processo mais limpo (13/11/2026)

- Saem do alto da página do processo: o quadrado com a sigla do nome, o código do processo (com o botão de copiar) e a escolha da área. Fica o nome, o selo "Processo" e as ações (Mover ou copiar, Arquivar).
- Trocar de área continua possível por **Mover ou copiar**. O código continua existindo (nos POPs e no fluxograma), só não aparece mais ali.
- As abas não mostram mais barra de rolagem: aparecia uma, vertical, ao lado delas no Windows.
- Nada muda no banco.

## 94. Cabeçalho do POP mais limpo (13/11/2026)

- Como no processo (decisão 93), saem do alto do editor do POP: o quadrado com o ícone do POP, a data de publicação ao lado do selo "Publicado" e o resumo "N etapas · N passos" ao lado das abas.
- A contagem de etapas e passos continua no cartão Procedimentos; a data de publicação continua no cartão da página pública.
- Nada muda no banco.

## 95. Convite para entrevista: nada espremido em tela baixa (13/11/2026)

- Com a escolha da finalidade (decisão 89), o diálogo do convite ficou mais alto que a tela em monitores comuns, e o navegador espremia a busca e a lista de pessoas para caber: a lista quase sumia e os campos se encostavam.
- Agora nenhum diálogo espreme o conteúdo: quando não cabe na altura da tela, o diálogo rola por inteiro (regra geral, em `.dialog > *`).
- No convite, as opções de finalidade ficaram mais compactas e a lista de pessoas tem altura mínima (duas pessoas à vista) e, em telas baixas, altura máxima menor.
- Nada muda no banco.

## 96. A Maia em rosa (13/11/2026)

- Tudo o que envolve a Maia e a IA troca o teal pelo **rosa**, escolhido pelo Rafael por ser mais feminino e humano. Depois de comparar opções num HTML de teste, ficou o `#F472B6` "nos detalhes, botão um tom mais fechado": o F472B6 aparece na esfera, nos ícones, no play e nas bordas; o botão sólido usa o `#DB2777` (texto branco legível, 4,6:1); textos em `#BE185D` e `#9D174D`; fundos e bordas em `#FDF2F8`, `#FCE7F3` e `#FBCFE8`.
- Entra em tudo o que era teal: os botões da Maia e "Melhorar com IA", o convite, os selos "Gerada/Sugerida pela Maia", a aba de regras, o trecho com o play, a esfera e os estados da ligação ("Maia está falando" em rosa sólido), o cartão escuro de "gerando o resultado" (agora vinho), o avatar da Maia.
- Para nada ser confundido com a Maia: o rosa avermelhado que marcava perigo (erro, excluir, "Offline", gravando) passa a **vermelho** (`#DC2626`), e o ícone de ajuda dos tipos de regra passa a **cinza**. As cores de identidade de pessoas e áreas (avatares teal e rosa) continuam como estavam.
- O sistema de cores (`docs/design/sistema-de-cores.md`) foi atualizado. Nada muda no banco.

## 97. O rosa é só da Maia; as outras IAs voltam ao teal (13/11/2026)

- Ajusta a decisão 96: o rosa fica só no que é da Maia (entrevistas, convites, ligação, resultado das conversas, regras sugeridas, "Perguntar na próxima entrevista", Conversas e Painel da Maia).
- As outras IAs voltam ao teal de antes: "Melhorar com IA" (descrição, objetivo, passos do POP, atividades do perfil), "Gerar com IA" e "Gerar de novo com IA" (fluxograma) e a sugestão de texto.
- Perigo continua vermelho e a ajuda continua cinza. Nada muda no banco.

## 98. Ajustes da Maia depois da entrevista de mapeamento com quem não executa o processo

Na entrevista do processo de Permuta, a pessoa entrevistada era de TI e conhecia só uma parte. A Maia perguntou "esse processo" sem dizer o nome, seguiu perguntando o que a pessoa não sabia, juntou duas e três perguntas na mesma fala, não voltou às outras modalidades e fez o resumo sem pedir confirmação. Ajustes no roteiro e na análise:

- A primeira pergunta sobre o processo diz o nome dele.
- Logo no começo a Maia pergunta qual é a parte da pessoa no processo e aprofunda o que ela conhece de perto.
- Diante de "não sei", pergunta quem saberia (área e, se a pessoa souber, o nome) e volta para o que a pessoa conhece.
- Processo com mais de uma modalidade: percorre a que a pessoa conhece melhor e, antes de encerrar, pergunta o que muda nas outras.
- Uma pergunta por fala.
- O resumo traz só o que foi dito e termina com "é isso mesmo?".
- Na análise, "quem sabe" leva o nome citado entre parênteses e não é adivinhado ("A definir" quando a conversa não mostra); o nome de quem faz uma etapa entra na descrição da etapa, e o responsável continua sendo a área ou o cargo.

## 99. Editar o nome e o e-mail de uma pessoa cadastrada

Quem cadastra pode digitar o nome ou o e-mail errado, e a única saída era remover e cadastrar de novo. Em Pessoas e acessos, cada linha ganhou um botão de editar, que abre um diálogo com o nome e o e-mail.

- Só administradores editam (a mesma rota que muda o nível).
- O e-mail novo passa pelas mesmas regras do cadastro (domínio corporativo, sem repetir) e derruba a sessão aberta com o e-mail antigo.
- O administrador não muda o próprio e-mail, para um erro de digitação não o trancar do lado de fora; o próprio nome ele muda.

## 100. Etapas da ficha em texto simples

O formato do redesign (decisão 85), com caixas "Entra" e "Sai" em cada etapa, ficou difícil de ler, e nem toda etapa tem uma entrada e uma saída claras. Cada etapa volta a ser texto simples: nome, responsável, descrição e, quando houver, linhas curtas "Precisa de:", "Resulta em:" e "Usa:". A regra de negócio e a exceção continuam em destaque, cada uma na sua caixa colorida.

Na análise, ferramentas, entradas e saídas só entram quando a pessoa disse; a IA não deduz um documento ou um resultado para preencher a lista.

## 101. Sugestão da IA: erro de digitação consertado não conta como termo deformado

A conferência de termos da IA de texto (decisão 30) descartava a sugestão quando uma palavra com inicial maiúscula no meio da frase mudava de forma parecida, para pegar casos como "Fluig" virar "FluFlig". Mas "Pedio" e "Pagaemnto" eram erros de digitação do próprio texto, e a IA os consertou ("Pedido", "Pagamento"): a conferência tomou o conserto por deformação e recusou a sugestão toda.

Agora, se a palavra nova já aparece escrita certa em outro ponto do texto original (mesmo em minúscula ou sem acento), é conserto, não deformação. A deformação de um nome que não existe no texto original ("FluFlig") continua barrada. Quando a recusa acontece, a mensagem agora diz que, se for erro de digitação no texto, vale corrigir lá e pedir de novo.

## 102. A IA de texto melhora de verdade, não só corrige

O pedido pedia "corrigir e deixar mais claro", mas o resto do roteiro ("só corrija", exemplos que mudavam pouco) empurrava o modelo para trocar poucas letras. O pedido agora diz que melhorar é reescrever a forma: desfazer frases confusas ou truncadas, cortar repetições e rodeios, pôr as ideias em ordem e usar termos profissionais e simples. A trava continua: nenhuma informação do texto original some e nada é acrescentado. Entrou um exemplo de reescrita de verdade no roteiro. Não foi possível testar com o modelo real nesta sessão (a chave da IA não está no ambiente), então vale experimentar com textos reais e ajustar.

## 103. Mover e copiar: destino escolhido em etapas

Com muitos processos e POPs, a lista única de destinos (agrupada por "Organização › Área") ficava longa e difícil de percorrer. O diálogo agora pede o destino em etapas, cada campo só com o que pertence à escolha anterior: organização, área e processo (para o POP). Trocar um campo zera os de baixo. As opções mostram só o nome (a contagem de áreas, processos e POPs na frente do texto foi tirada a pedido), e o local de hoje aparece como "(atual)", bloqueado ao mover e permitido ao copiar.

Para um processo são só dois campos, organização e área. O nome da cópia segue como era. A lista "o que já está no destino" e o quadro de resumo do que muda ao mover ou copiar um POP foram tirados a pedido; o resumo de mover ou copiar um processo continua. A opção foi escolhida em protótipo (a outra era uma lista com caminho e busca).

## 104. A tela Áreas igual à lista da organização

A tela Áreas do menu mostrava só os cartões, sem a busca, a ordem e a troca entre cartões e lista que a página da organização tem (decisão 82). As duas agora usam a mesma lista (componente ListaDeAreas): busca sem acento, ordem por nome ou por mais processos, cartões ou lista e o cartão "Nova área" no fim da grade. Na tela Áreas, com mais de uma organização, as áreas continuam agrupadas por organização, e a busca e a ordem valem para todos os grupos.

## 105. O draw.io continua no servidor deles (embed.diagrams.net)

O editor de fluxograma continua abrindo o draw.io hospedado por eles, em modo embed, e não uma cópia nossa. Segundo a página de segurança e a política de privacidade do draw.io (novembro de 2026), o diagrama fica no navegador enquanto é editado e não é gravado nos servidores deles; só passa por lá em exportação para PDF, imagem em navegador antigo, colaboração em tempo real, abrir arquivo por endereço e IA, e é apagado em seguida. O INCFlow usa só exportação SVG e PNG feita no navegador, e o arquivo é guardado no nosso banco (Supabase). As mensagens do editor só são aceitas vindas de embed.diagrams.net.

Pontos em aberto para quando o INCFlow for oferecido a outras empresas: os termos de uso do draw.io não citam o embed.diagrams.net nem uso dentro de um produto vendido a terceiros, e o serviço é gratuito, sem garantia de disponibilidade, podendo mudar ou ser encerrado. Antes de vender, confirmar com o draw.io se esse uso é permitido. Se for preciso sair do servidor deles, o plano B é servir o editor como arquivos estáticos (ou a imagem Docker jgraph/drawio) e trocar só o endereço em lib/drawio.ts; o repositório deles avisa que essa versão é de teste e que há uma versão paga para produção.

## 106. Colaboração em tempo real e IA do draw.io: fica como está

Pesquisa na documentação oficial do draw.io (novembro de 2026), para testes futuros:

- Colaboração em tempo real: várias pessoas editam o mesmo diagrama ao mesmo tempo, cada uma com uma cor, cursor com o nome e seleção destacada. Só funciona com o arquivo guardado no Google Drive, OneDrive, Confluence ou Nextcloud; vem ligada por padrão nesses casos (parâmetro sync=auto, manual ou none). As alterações passam por servidores do draw.io (Cloudflare, União Europeia), criptografadas, e ficam lá no máximo 5 minutos. A página do modo embed não fala desse recurso. Como os fluxogramas do INCFlow ficam no nosso banco, ela não se aplica. Para ter colaboração no INCFlow, o modo embed oferece troca de alterações entre o editor e o sistema (diffSync, getDiff, patch, resetDiff), que a documentação diz servir para construir colaboração; a sincronização entre as pessoas teria de ser feita por nós. A configuração tem ainda shareCursorPosition e showRemoteCursors.
- IA (Gerar diagrama): cria e altera diagramas a partir de texto, com OpenAI, Claude ou Gemini; gratuita no serviço deles, com pedidos de até 10 mil caracteres. Vai só o texto, a não ser que a pessoa anexe o diagrama; os provedores não treinam com os pedidos e apagam em até 30 dias. Só vem ligada por padrão no app.diagrams.net (enableAi), então está desligada no INCFlow. Dá para usar chave própria (claudeApiKey, gptApiKey, geminiApiKey), mas a configuração vai para o navegador e a chave ficaria visível aos usuários; para uso no mercado, a geração teria de passar pelo nosso servidor. O INCFlow já gera fluxogramas com IA a partir das entrevistas.

Decisão: manter como está; colaboração pode ser testada no futuro.

## 107. Regras de negócio em PDF

Na aba "Regras de negócio" do processo, o botão "Baixar PDF" (aparece quando há regras confirmadas) gera um documento com as regras do processo, com a identidade do POP: o logo da INC, títulos em azul-marinho e o laranja da marca nos detalhes. No topo, o nome do processo, a organização e a área, quantas regras e a data de emissão, e três quadros com a quantidade de cada tipo. Depois, uma seção por tipo (regras de negócio, de comportamento e definições), com o que o tipo quer dizer e as regras na ordem do código (RN-01, RN-02…), cada uma com "Aplica-se a" quando vale só para um POP. O título de cada seção nunca fica sozinho no pé da página, e nenhuma regra é cortada entre páginas; o rodapé traz o processo e o número da página.

Entram só as regras confirmadas. Quem falou, quem confirmou e de onde veio não aparecem no corpo: ficam num resumo de "Observações e histórico" no fim (quem confirma as regras do processo, quantas vieram da Maia e quantas foram escritas pela equipe, as entrevistas consideradas, quem confirmou e quantas, a data da última confirmação e quantas sugestões ainda estão em revisão). Qualquer pessoa logada que vê o processo pode baixar.

## 108. Validação das regras: aviso que acompanha a pessoa e pedido de ajuste

Revisão do fluxo de confirmação das regras de negócio. Antes, o aviso só aparecia no Início, era carregado uma vez e os administradores eram avisados de todos os processos, mesmo dos que têm uma pessoa escolhida para confirmar.

- Quem é avisado: a pessoa escolhida para confirmar as regras do processo; nos processos sem ninguém escolhido, os administradores. Os administradores continuam podendo confirmar em qualquer processo.
- Selo no menu: o item "Início" mostra quantas regras esperam a pessoa (com o menu recolhido, o número fica sobre o ícone).
- Aviso flutuante: ao entrar na plataforma, e sempre que chegam regras novas enquanto a pessoa usa, aparece no canto um aviso com quantas regras esperam e em que processo, com o botão "Revisar". Ao fechar, só volta se o número aumentar. No Início e no próprio processo das regras ele não aparece, porque a página já mostra.
- Sem precisar entrar de novo: o selo e os avisos se atualizam a cada minuto com a aba aberta, ao voltar para a aba e logo depois de cada confirmação.
- Na aba do processo, quem confirma vê o que fazer com cada regra: confirmar, editar, pedir ajuste ou descartar. As regras confirmadas mostram quem confirmou e quando.
- Pedir ajuste (migração 0026): quem confirma diz o que precisa mudar. A regra continua em revisão, com o pedido guardado (o que, quem e quando), sai da fila de quem confirma e vai para os administradores, que são avisados. Quando alguém edita a regra, o pedido é resolvido e ela volta para quem confirma. Confirmar ou descartar também resolve o pedido. Sem a migração, o botão não aparece.

Fica para depois: avisar por e-mail quando a Maia sugerir regras (o carteiro já existe, mas o e-mail ainda está sendo acertado).

## 109. Entrevista de regras: objetivo claro, contexto usado, regras aprofundadas e resultado organizado

Ajustes depois da entrevista de regras do processo de Viabilidades, com as observações de quem convidou.

Na condução da Maia:
- Objetivo dito com todas as letras na abertura: levantar as regras de negócio do processo (o que pode, o que não pode, limites, prazos e quem autoriza), e não mapear nem avaliar o processo. Durante a conversa, quando precisa perguntar como algo é feito, ela diz que é para entender a regra, e lembra de vez em quando que o assunto são as regras.
- Contexto: o que foi escrito no convite deixou de ser um texto solto no meio das instruções. O pedido de quem convidou é o assunto principal: vem na primeira pergunta de regra e entra na conferência antes da despedida. A descrição do processo no cadastro serve para perguntar com precisão, sem valer como regra. O mesmo vale para a entrevista de mapeamento.
- Aprofundar: cada regra só é deixada depois de saber quando vale e a quem se aplica, o valor e sobre o que ele é calculado, o que tem de ser verdade para ela valer, as exceções e quem autoriza, e o que acontece quando não é cumprida. Nada fica subentendido: grupo de coisas citado sem a lista ("as premissas") pede a lista com os valores; número pede a base; valores estranhos juntos pedem conferência; sigla e termo técnico pedem o significado.
- Repetição: na entrevista analisada, a pergunta sobre o que é proibido repetiu a pergunta de abertura (vinha do roteiro), e a lista de premissas foi relida inteira depois de uma correção; a segunda correção do "G&A" partiu do entrevistado. Agora o que já foi respondido conta como feito na conferência do fim, a regra é repetida para confirmar uma vez só, e depois de uma correção ela confirma só o item corrigido.
- Repasse final: uma regra por frase curta, numerada em voz ("primeira", "segunda"), com valores de uma mesma lista juntos.

Na análise:
- Redação da regra: começa por quem ou pelo quê vale, usa verbo direto ("deve", "só pode", "não pode") e termina com a condição, o valor ou o prazo, em frase curta; o que a pessoa disse que delimita a regra vai para o texto.
- Lista de valores do mesmo assunto (as premissas fixas de um cálculo) vira uma regra só, com os itens em sequência.
- Conferência ou controle do processo é regra de negócio; comportamento é só a atitude de quem executa.
- Descrição geral da conversa organizada: um parágrafo curto, uma lista com um item por assunto e, se houver, o que ficou em aberto.
- Pendências passam a incluir o que sustenta a regra e ficou implícito, e o pedido de quem convidou, quando a conversa não o fechou.
- Regra descartada por quem revisa não volta: além da instrução, o sistema barra a sugestão que repete uma descartada com outras palavras (texto quase igual, ou mesmo trecho da conversa e mesmo assunto).

No resultado da entrevista de regras, além da descrição geral, aparecem as regras daquela conversa organizadas por tipo, com a situação de cada uma (código quando confirmada, "Em revisão" ou "Ajuste pedido").

Ficou como estava, a pedido: a Maia falar mais que a pessoa e manter a sigla entre parênteses quando a pessoa a corrige.

## 110. Entrevista de regras: visão ampla do processo; as observações do convite são direcionadores

Ajuste depois da segunda entrevista de regras (processo de viabilidade de lançamento) e da avaliação de quem convidou: a Maia deu peso demais à observação escrita no convite, que citava um caso específico, e a conversa ficou nas regras de um assunto só. A decisão 109 tinha feito do "pedido de quem convidou" o assunto principal e a primeira pergunta da conversa; essa parte foi desfeita.

O que se espera: a entrevista de regras busca a visão geral das regras do processo. O que quem convida escreve são pontos que a Maia não pode deixar de abordar e validar, não o assunto da conversa. Ela tem autonomia para ir além deles e precisa perceber quando a pessoa fica só neles.

Na condução da Maia:
- Roteiro em fases: abertura; visão geral (em que assuntos o processo tem regra, antes de aprofundar qualquer uma); assunto por assunto; ampliar; pergunta de fechamento, repasse e despedida.
- A primeira pergunta de regra é sempre a de visão geral ("em que pontos desse processo tem regra?"), com "E além disso?" até ter os assuntos principais. Mapa curto não trava a conversa: ela aprofunda o que a pessoa citou e abre o resto depois.
- Observações do convite: cada ponto pede uma pergunta dela e a confirmação da pessoa (ser citado de passagem não conta). Ela não abre a conversa por eles. Se a observação cita um caso (um empreendimento, um cliente), o caso serve para testar as regras: o que um caso assim tem de cumprir, do começo ao fim, e se alguma regra muda por causa do tamanho, do lugar ou do tipo; depois, o que vale nos outros casos.
- Do exemplo para a regra geral: regra que aparece a partir de um caso pede a pergunta "vale sempre ou só nesse caso?" e pelo menos um cenário diferente.
- Ampliar: uma lista numerada, percorrida com uma pergunta concreta por item, que é também a conferência obrigatória antes da despedida: as observações de quem convidou (quando há); o que decide o resultado do processo (o que faz um caso ser aprovado ou recusado); limites, valores e alçadas; prazos; o que é proibido; exceções; como as pessoas devem agir; outro cenário (um caso bem diferente); as partes do processo que não apareceram. No item que já apareceu, ela só pergunta se existe mais alguma regra daquele tipo.
- "Só cuido de uma parte" não encerra a busca: ela pergunta que outras regras existem no processo e quem cuida de cada uma.
- Estreitamento: resposta que se restringe sozinha ("para essa premissa, não", "nesse caso é assim") vale só para aquilo; ela refaz a pergunta para o resto. Se continuar, diz que quer olhar o processo inteiro e volta à lista.
- Amplitude não substitui profundidade: regra citada sem o valor, a condição ou o prazo não está levantada. Palavra sem medida ("muito", "completamente") pede o número.
- Antes do repasse, a pergunta de fechamento: "Pensando no processo todo, e não só no que a gente conversou: ficou de fora alguma regra importante?"
- Com regras já confirmadas no processo, a visão geral parte do que elas cobrem e procura o que falta.
- Quando a pessoa volta só para completar pontos em aberto, nada disso entra: ela percorre só os pontos escolhidos, como antes.
- A entrevista de mapeamento usa as observações do mesmo jeito: são direcionadores, e o assunto é o processo de ponta a ponta.

Na análise:
- Regra na forma geral: vale para os casos do processo e é escrita sem o nome do caso citado. O que valia só para aquele caso não vira regra; se ficou em dúvida, vira pendência.
- A consequência do descumprimento e o pedido de exceção ficam na mesma regra, não em regras separadas.
- Observação do convite que não foi abordada vira pendência escrita na forma geral. Conversa que ficou em um assunto ou em um caso só é dita na descrição geral e gera uma pendência que abre os outros assuntos.

Nas telas: o campo do convite passou de "O que a Maia deve focar" para "Pontos que a Maia não pode deixar de abordar", com a explicação de que a conversa é sobre o processo inteiro. A tela de quem foi convidado e o modelo do e-mail (`lib/server/emails.ts`) dizem o mesmo.

Como foi conferido: além dos testes automáticos, com 30 entrevistas simuladas em texto, usadas também para ajustar as instruções. Um modelo fez a Maia com as instruções do app e outro fez um entrevistado fictício, com nove assuntos de regra inventados, que puxa toda resposta para o caso do convite.
- Com as instruções da decisão 109 (três simulações), a Maia entrou no caso do convite na segunda fala e levantou 4 ou 5 dos 9 assuntos.
- Com as novas, nas quatro últimas simulações ela começou pela visão geral, trouxe o ponto do convite depois de percorrer os assuntos e levantou os 9; nas versões intermediárias, de 7 a 9.
- Com um entrevistado que insiste em dizer que só cuida de um assunto, as instruções novas não foram melhores que as antigas (de 1 a 7 assuntos, contra 4 e 5), e em parte dessas conversas a Maia não chegou a fazer a pergunta sobre o ponto do convite. Nesse caso o que a conversa consegue é registrar quem saberia responder, e a análise leva o ponto não abordado para as pendências.
- As conversas ficaram mais longas: de 30 a 50 falas da Maia, contra cerca de 20.
A simulação usa modelos de texto, não o modelo de voz, e dados inventados: serve de indício. A confirmação é a próxima entrevista de verdade.

## 111. Maia: orientações por princípio, adaptadas ao negócio de cada entrevista

Ajuste pedido logo depois da decisão 110: as instruções da Maia não podem ser regras fixas e específicas, iguais para toda situação. Ela conversa com pessoas de áreas, empresas e ramos diferentes, e precisa entender a realidade de cada negócio e conduzir a conversa de acordo com ela. A decisão 110 tinha criado uma lista numerada de itens a percorrer em ordem, com perguntas pensadas para um processo de aprovação (o que faz um caso ser aprovado ou recusado, a partir de que valor muda, o que vem depois da decisão).

O que mudou:
- **Cada negócio é um.** Uma seção nova, nas duas entrevistas (mapeamento e regras): entender primeiro em que realidade o processo acontece (que negócio é, o que o processo entrega e para quem), falar a língua da pessoa, tratar os exemplos das instruções só como ilustração do jeito de perguntar, e usar o julgamento quando uma orientação não fizer sentido naquele processo. O que não muda: o objetivo da conversa, a abertura e as frases de encerramento.
- **Caminho, não roteiro.** A sequência da entrevista de regras (visão geral, assunto por assunto, observações do convite, ampliar, fechamento) passou a ser "um caminho que costuma funcionar", que ela adapta à conversa; saiu o "siga nesta ordem".
- **Ampliar sem lista fixa.** Saiu a lista numerada. Ela continua tendo de procurar o que a pessoa não lembrou de citar, mas olhando os tipos de regra (condições, limites, prazos, obrigações, proibições, exceções, comportamento e os demais) e perguntando só sobre os que fazem sentido naquele processo, com as palavras e as situações dele. O que não cabe, ela pula.
- **Conferência por julgamento.** Antes do repasse, ela confere se os assuntos citados foram percorridos, se as observações do convite foram perguntadas e confirmadas, se fez as perguntas de ampliação e se ficou algo citado sem detalhe. Deixou de ser uma lista obrigatória de itens.
- **Primeira pergunta.** Continua sendo a de visão geral, mas os exemplos que ela dá do que procura saem do próprio processo.
- **Exemplos neutros.** Saíram das instruções e da análise os exemplos tirados do caso de um cliente (viabilidade, premissas, percentuais reais). Entraram exemplos genéricos, e a análise passou a dizer que eles só mostram a forma.
- Os tipos de regra do objetivo viraram referência ("servem para reconhecer uma regra e lembrar do que procurar"), não lista a cumprir.

O que ficou como estava, de propósito: o objetivo dito na abertura, o foco nas regras, a visão geral primeiro, as observações do convite como pontos a abordar e validar (decisão 110), o aprofundamento de cada regra e o repasse numerado (decisão 109). Na entrevista de mapeamento, a conferência do fim (quem faz, prazos, o que acontece quando dá errado, o que dá problema) também ficou, porque vale para qualquer processo.

Como foi conferido: testes automáticos e 11 novas entrevistas simuladas em texto, agora em quatro ramos fictícios (incorporação, farmácia de hospital, qualidade em indústria de alimentos e secretaria de escola), cada um com nove assuntos de regra inventados.
- Com a lista fixa da decisão 110, as perguntas saíam iguais em todo lugar e às vezes não cabiam (numa farmácia: "o que acontece depois da decisão?"; numa escola: "o que faz um pedido ser aprovado ou recusado?"). Cobertura: 33 de 36 assuntos.
- Na primeira versão flexível, a Maia adaptou as perguntas, mas trocou a ampliação por "falta alguma coisa?" e a cobertura caiu para 28 de 36. Por isso a ampliação voltou a ser uma etapa que ela não pula, só que sem lista fixa.
- Na versão final, 32 de 36, com perguntas na linguagem de cada negócio (na farmácia, armazenamento e transporte dos medicamentos; na escola, como agir quando a família reclama) e conversas um pouco mais curtas.
É uma simulação com modelos de texto e dados inventados, uma rodada por cenário: serve de indício. A confirmação é nas próximas entrevistas de verdade, de preferência em áreas diferentes.

## 112. Mapeamento: o mesmo espírito da decisão 111, mantendo o que já funciona

A entrevista de mapeamento ficou como está, a pedido (o jeito de conduzir agrada): visão geral e início, etapas na ordem, e a conferência obrigatória do fim com os quatro pontos (quem faz, prazos, o que acontece quando dá errado, o que dá problema). Entraram só dois ajustes de flexibilidade, além da seção "Cada negócio é um" da decisão 111:
- A ordem das etapas é o caminho que costuma funcionar: se a pessoa começar por outra parte, a Maia acompanha e depois volta para completar o processo do início ao fim.
- Na conferência do fim, as perguntas são feitas com as palavras e as situações do processo; o que a pessoa já respondeu com clareza conta como perguntado, e o ponto que de fato não couber pode ser pulado. A lista continua obrigatória.

Conferido só com os testes automáticos; não foi simulado.

## 113. Mapeamento: observações do convite confirmadas, pistas seguidas e resumo no fim

Ajustes depois da entrevista de mapeamento do processo de assistência técnica. A conversa cobriu o processo de ponta a ponta, mas a observação do convite ("quando de fato o problema do cliente está solucionado") não foi validada com a pessoa, o processo novo que ela citou não foi explorado e algumas pontas ficaram soltas.

Na condução do mapeamento (o resto continua como estava):
- Observações de quem convidou: antes do resumo final, cada ponto pede uma pergunta da Maia e a confirmação da pessoa, como já era na entrevista de regras. Aparecer de passagem não conta.
- Pistas: o que a pessoa cita de passagem e de que o processo depende (uma compra, uma espera, uma recusa, outra área) é retomado antes do resumo. Resposta confusa pede que a Maia diga o que entendeu e confirme.
- Processo em mudança: se a pessoa disser que há um jeito novo sendo implantado, a Maia pergunta qual dos dois está sendo descrito e, depois do atual, o que muda no novo.
- O resumo com "é isso mesmo?" vem depois da conferência, como último passo antes da despedida.
- Perguntas: em geral uma por fala; duas, quando forem do mesmo assunto e uma completar a outra. Deixou de ser "uma por fala, sempre".

Na análise do mapeamento: viram pendência o ponto das observações do convite que a conversa não abordou ou não fechou e aquilo de que o processo depende e foi citado sem explicação.

Conferido só com os testes automáticos; não foi simulado.

## 114. Tela de ligar para a Maia: texto novo e sem a caixa de ciência

- Na entrevista de mapeamento, o "Como funciona" passou a ter quatro itens curtos, com o texto pedido: conversar por voz (pode interromper, corrigir ou complementar), tirar dúvidas em tempo real, documentação automática ao final e a dica dos fones. A entrevista de regras manteve o texto dela.
- Saiu a caixa "Estou ciente de que a conversa é gravada e processada por serviços de IA": o aviso vai para os termos de uso. O botão "Ligar para a Maia" fica liberado de saída.
- Como era a caixa que pedia o microfone antes (decisão 55), agora o navegador pede a permissão ao ligar. Na primeira vez, a ligação espera a pessoa permitir.

## 115. Tela da ligação: sem o selo de quem fala e sem o contador de tempo

- Saiu o selo que alternava entre "Maia está ouvindo" e "Maia está falando": mudava a todo momento e a esfera já mostra quem fala. Continuam só os avisos de transição ("Chamando a Maia…", "Encerrando a conversa…" e as etapas do processamento).
- Saiu o contador de tempo da ligação, no topo. A duração continua registrada nas métricas da entrevista.

## 116. Tela de ligar, entrevista de regras: o mesmo formato do mapeamento

O "Como funciona" da entrevista de regras passou para os quatro itens da decisão 114, adaptados: conversar por voz sobre as regras de negócio (o que pode, o que não pode, os limites e os prazos), tirar dúvidas em tempo real, regras organizadas ao final para quem cuida do processo confirmar, e a dica dos fones.

## 117. Mapeamento: a abertura diz o objetivo, como na entrevista de regras

A abertura falada do mapeamento dizia só quem é a Maia, com quem trabalha e que a conversa fica gravada. Passou a dizer também o objetivo, como a de regras já fazia (decisão 109): entender como funciona o processo, do começo ao fim (as etapas, quem faz cada uma, os sistemas usados e o que costuma dar problema), e que não é uma avaliação de ninguém, só o registro de como o trabalho acontece hoje. O resto da abertura continua igual: a pergunta sobre a pessoa e depois "para que serve o processo".

## 118. Mapeamento: fechar pontas na própria conversa, com a pendência como rede de segurança

Depois da entrevista de reserva de salas, que foi boa mas deixou três pontas sem pergunta (o que é "reunião importante", como a chave volta, como funciona a sala alternativa). Quatro orientações, por princípio:
- Palavra que decide um caminho ("quando é importante", "se for urgente"): a Maia pergunta na hora o que quer dizer ali e quem decide.
- Saída alternativa citada (outro lugar, outro fornecedor): ela pergunta como funciona, quem aciona e com quem.
- Fim de verdade: antes do resumo, confere se o que foi entregue, aberto ou emprestado teve destino; se a conversa não disse como termina, pergunta.
- Pergunta que a pessoa não entendeu não é repetida com as mesmas palavras: vira uma situação concreta do dia a dia dela.

Rede de segurança na análise: se mesmo assim escapar, a palavra não explicada, a saída alternativa sem explicação e o fim que faltou viram pendência, para a volta rápida.

Conferido só com os testes automáticos; não foi simulado.

## 119. Menu lateral sem o item "Início"

O item "Início" saiu do menu lateral; "Áreas" passou a ser o primeiro. A página Início continua existindo: o logo leva a ela, o endereço raiz também, e o aviso flutuante das regras com vários processos aponta para ela.

Junto saiu o selo com o número de regras esperando confirmação, que ficava nesse item (decisão 108). Continua o aviso flutuante, que aparece ao entrar e quando chega regra nova.

## 120. Ícone de aba

A aba do navegador passou a mostrar a marca do INCFlow (o símbolo colorido, o mesmo do menu recolhido), em vez do ícone genérico. O arquivo é `app/icon.png`, com uma cópia em `app/apple-icon.png` para o atalho na tela de início do iPhone. Aparece em todas as páginas, inclusive no login e nas páginas públicas.

## 121. Cor dos textos: #2B3D55

O texto principal passou de `#0E1525` (quase preto) para `#2B3D55`, um azul-ardósia mais suave, a pedido. Vale para títulos e textos de todas as telas, porque as duas variáveis de texto (`--ink` e `--neutro-texto`) mudaram juntas. Os textos secundários (`#5A6372`) e as cores de ação, da Maia e de status ficaram como estavam. Contraste sobre o branco: 11:1 (sobre o fundo cinza da página, 10,3:1), acima do mínimo de acessibilidade (4,5:1). O fundo escuro do avatar da Maia continua `#0E1525`.

## 122. Raio de borda de 15px em todo o site

Os cantos arredondados passaram para 15px em todo o site: cartões (antes 20px), diálogos, botões, campos, listas, menus, avisos, abas e painéis, que antes variavam entre 10px e 28px. A variável `--radius` também passou para 15px.

Ficaram como estavam, porque são de outro tipo: o que é pílula ou círculo (etiquetas, contadores, avatares redondos, a chave liga/desliga), os detalhes pequenos (até 9px, como selos e marcadores) e os ícones quadrados pequenos (os quadradinhos coloridos com ícone), que com 15px virariam quase círculos.

## 123. Página do processo: descrição antes do fluxograma, e prévia do fluxograma menor

Na visão geral do processo, a descrição passou a vir primeiro e o fluxograma depois. A prévia do fluxograma ficou menor: a área tem no mínimo 160px de altura (antes, 230px), a imagem do fluxograma vai até 170px (antes, 260px) e o desenho de exemplo, quando ainda não há fluxograma, até 340px de largura (antes, 460px).

## 124. Cartão do fluxograma: miniatura de verdade e "Processo sem fluxograma"

- **Com fluxograma:** o cartão mostra a miniatura do desenho. Antes, só aparecia quando o editor tinha salvo uma miniatura (2 dos 15 fluxogramas); nos outros, aparecia o desenho ilustrativo. Agora, sem miniatura salva, a prévia usa o SVG publicado pelo editor, que todos têm, servido por uma rota nova só para quem está logado (`/api/fluxogramas/[id]/svg`, com a mesma política de segurança da rota pública e funcionando também em processo arquivado). Se nenhuma das duas existir ou a imagem não carregar, fica o desenho ilustrativo.
- **Sem fluxograma:** continua o desenho ilustrativo (a imagem de referência enviada não foi usada). Saíram os textos "Este processo ainda não tem fluxograma" e "O fluxograma mostra o processo como um todo…". A etiqueta "Fluxograma" virou a pílula "Processo sem fluxograma", com ícone de alerta, fundo amarelo-claro (`#FEF9C3`), borda `#FDE68A` e texto dourado (`#854D0E`, contraste 6,4:1): atenção, sem cara de erro. Os botões Desenhar e Gerar com IA continuam; em processo arquivado, o cartão fica só com o desenho e a pílula.

## 125. Identidade de cada ambiente: azul no processo, verde no POP

Para a pessoa perceber, sem ler o título, se está num processo ou num POP. Validado pelo Rafael num exemplo em HTML montado sobre as telas reais.

- **Fundo em degradê:** a página do processo tem um degradê azul e a do POP, um degradê verde, no mesmo desenho: a cor mais forte no alto, à direita, um tom bem claro no alto, à esquerda, e outro no canto de baixo, à direita, sobre uma base quase branca (`#F7F9FC` no processo, `#F7FBF9` no POP). O degradê fica preso à janela (não estica com a rolagem) e não aparece na impressão. As outras telas continuam com o fundo neutro.
- **Leitura:** os cartões continuam brancos e opacos, então nada dentro deles muda. O que fica direto sobre o fundo (caminho, título e abas) tem contraste de 4,9:1 ou mais; para isso, os links do caminho, nessas duas páginas, passaram do cinza `#6B7280` para `#5A6372` (sem isso, cairiam para 3,9:1 sobre o azul).
- **Selos do tipo:** "Processo" e "POP", abaixo do nome, deixaram de ser iguais (índigo claro). "Processo" ficou azul (fundo `#EFF6FF`, borda `#BFDBFE`, texto `#1D4ED8`, 6,2:1), com o ícone das duas etapas ligadas; "POP" ficou verde (fundo `#ECFDF5`, borda `#A7F3D0`, texto `#047857`, 5,2:1), com o ícone do documento. O selo é o componente `SeloDocumento`, que já existia e estava sem uso nas páginas.

## 126. Degradê dos ambientes mais suave, só à direita e sobre o cinza claro

O Rafael achou o azul e o verde da decisão 125 fortes demais e as manchas grandes demais. Validado num exemplo em HTML montado sobre as telas reais, a partir de uma imagem de referência.

- **Tons pastel:** azul `rgba(188, 213, 250, .85)` e verde `rgba(196, 240, 210, .8)` no canto de cima, e um tom ainda mais claro de cada um no canto de baixo. Os dois ficaram com a mesma intensidade aparente.
- **Só no lado direito:** saiu a mancha do alto à esquerda. A mancha de cima chega até perto da borda direita da coluna principal (onde o Rafael marcou) e desce até mais ou menos o começo dos cartões; a de baixo é menor.
- **Base no cinza claro de sempre** (`#F6F7F9`), no lugar do quase branco da decisão 125: o lado esquerdo e o meio da tela ficam como nas outras telas.
- **Leitura:** o que fica direto sobre o fundo tem contraste de 5,6:1 ou mais (antes, 4,9:1). Os selos da decisão 125 não mudaram.

## 127. Processos da área com busca, ordem e pastas ou lista

A página da área ganhou os mesmos controles da lista de áreas (decisão 82): uma barra "Processos" com a busca, a ordem e o botão de ver em pastas ou em lista. O componente novo é `ListaDeProcessos`.

- **Busca:** pelo nome ou pelo código do processo, sem diferença de acento nem de maiúscula ("cotacao" acha "Cotação"). Sem resultado, aparece "Nenhum processo com “…”".
- **Ordem:** Nome (A–Z), que é a de sempre; Nome (Z–A); Atualizados recentemente; e Mais POPs (no empate, pelo nome). Nas áreas, a terceira opção é "Mais processos".
- **Pastas ou lista:** as pastas continuam como eram (decisão 61). Na lista, cada linha tem a cor da pasta, o nome, a data da última atualização e o selo Online ou Offline; a linha inteira abre o processo. No arquivado, aparece a data de arquivamento e o botão Restaurar, fora do link. No celular, a data e o selo descem para baixo do nome.
- **Abas de arquivo:** "Ativos" e "Arquivados" ficam entre a barra e a lista; a busca, a ordem e a vista valem para a aba aberta e continuam ao trocar de aba. Como nas áreas, a escolha de pastas ou lista não fica guardada.

## 128. A publicação nunca é automática

Regra do Rafael: "a publicação de processo e POP não pode nunca ser automática; sempre tem que ser o usuário publicar". Verificado o que ficava público sem ação de ninguém:

- **Processo:** a página pública (`/pr/<link>`) nascia **no ar**: a coluna `processos.link_publico_ativo` tinha padrão `true` (decisão 35, "ligada por padrão"), e a cópia de processo também nascia no ar. Em 25/11/2026, 37 dos 42 processos ativos estavam no ar. **Agora o processo novo e a cópia nascem fora do ar**; só a pessoa liga a chave "Página pública" na página do processo. O código grava `false` ao criar (não depende do banco) e a migração 0027 muda o padrão da coluna para `false`. Os processos que já existem não foram alterados.
- **Fluxograma:** a página `/f/<link>` e o SVG público abriam para qualquer processo não arquivado, mesmo sem nada publicado. **Agora só abrem com a página do processo no ar ou com um POP do processo publicado e no ar** (a página e o PDF desse POP mostram o fluxograma e levam a esse link); senão, "Este fluxograma não está disponível".
- **POP:** já seguia a regra. Só fica público quando a pessoa clica em "Publicar", e a página mostra a versão guardada nesse clique (decisão 32): editar depois não muda o que está publicado até publicar de novo. A cópia de POP nasce como rascunho.
- **Em aberto (resolvido na decisão 129):** com a página do processo no ar, o que se mudava na descrição e no fluxograma aparecia na hora na página pública, sem um "Publicar" como o do POP.

## 129. Tudo fora do ar, e o processo passa a ter "Publicar"

Pedido do Rafael: tirar do ar todos os processos e POPs, e as mudanças só irem para a página pública quando a pessoa publicar.

- **Tudo fora do ar** (migração 0028, aplicada pelo Rafael): `link_publico_ativo = false` em todos os processos e POPs. Nada foi apagado: a versão publicada de cada POP e os links continuam; quem abre um link vê "não disponível" até a chave ser ligada de novo.
- **"Publicar" no processo**, como no POP (decisão 32). Ao publicar, o INCFlow guarda o nome, o código, a descrição e o fluxograma: o nome do desenho, o link e a imagem SVG (migração 0029: `processos.publicacao`, `publicacao_svg` e `publicado_em`). A página pública do processo, a página do fluxograma (`/f/<link>`), o SVG público e o fluxograma mostrado na página e no PDF de um POP passam a usar só essa cópia. Editar depois não muda o que está no ar até publicar de novo.
- **Na página do processo:** o selo de situação ao lado de "Processo" (Rascunho, Publicado ou Publicado · offline), o botão "Publicar" (ou "Publicar alterações", em destaque) e o aviso "Alterações não publicadas" quando o nome, a descrição ou o desenho do fluxograma mudaram desde a publicação. A conta usa o XML do fluxograma, não a imagem, que o editor refaz ao abrir; refazer a imagem não vira alteração. O "Publicar" salva antes o nome e a descrição que ainda estiverem pendentes. A chave "Página pública" fica travada até a primeira publicação ("Não publicado"; "Publique o processo para poder colocar a página pública no ar"), e o servidor recusa ligar a chave sem publicação. "Ver na página pública" do fluxograma só aparece com o processo publicado e no ar.
- **Fluxograma sem imagem:** depois de "Gerar de novo com IA", a imagem só existe quando o editor abre. Publicar nesse momento é recusado com o pedido de abrir o fluxograma antes, para a página não ficar sem o desenho.
- **POP publicado antes da decisão 32** (3 em produção, sem versão guardada): antes, a primeira visita à página pública publicava o conteúdo atual sozinho. Agora a página responde "não disponível" até alguém clicar em "Publicar alterações" no editor do POP, que já mostra o aviso.
- **Referências e "Voltar para":** um processo nunca publicado aparece como "Não publicado" no seletor de referências e não ganha link na página pública; o "Voltar para" usa o nome publicado.
- **Na página pública do processo:** o rodapé mostra "Versão publicada em …".

## 130. Selo "Offline" no lugar de "Publicado · offline"

> Mudou na decisão 332: o selo deixou de falar da página pública e diz "Rascunho", "Publicado" ou "Fora da Biblioteca".

Pedido do Rafael: "Publicado · offline" confundia. O selo de quem está publicado com a página pública desligada passa a dizer só **"Offline"** (mesma cor vermelha clara), no topo do POP e do processo e nas listas de POPs. Passando o mouse, o título explica: publicado, com a página pública desligada; a versão publicada está guardada, fora do ar. Rascunho continua "Rascunho" e no ar continua "Publicado".

## 131. Textos mais diretos no diálogo "Anexar print"

Textos enviados pelo Rafael para as opções do diálogo (com ou sem a opção "Tela da gravação"):

- **Tela da gravação:** "Selecione uma tela já marcada na gravação deste POP."
- **Capturar uma janela** (antes, "Capturar uma janela agora"): "Selecione a janela aberta no sistema. O INCFlow captura a tela automaticamente."
- **Colar print copiado:** "Tire um print (Print Screen ou Win + Shift + S) e cole aqui com Ctrl + V."
- **Escolher arquivo:** "Selecione uma imagem salva no computador (PNG, JPG ou WebP)."

Na lista de três opções, o título veio como "Colar uma captura" e, na de quatro, "Colar print copiado". Como é o mesmo botão nas duas, ficou um título só: "Colar print copiado", que usa a palavra "print" como o resto do diálogo ("Anexar print", "Usar este print").

## 132. Layout do diálogo "Anexar print"

Pedido do Rafael: melhorar o layout da janela e dos cartões. Antes, quatro cartões estreitos numa janela de 680px: os títulos quebravam em duas linhas com um ícone pequeno ao lado e as descrições ficavam em colunas de quatro ou cinco linhas.

- **Janela:** 720px com três opções e 900px quando há "Tela da gravação". O topo tem "Anexar print", o passo logo abaixo ("Passo 1.1") e o botão de fechar (X), como os outros diálogos do redesign; "Cancelar" continua no rodapé.
- **Cartões:** todos com a mesma largura e altura, o ícone em destaque em cima (quadrado de 40px em índigo claro), o título numa linha só (15px) e a descrição embaixo (13px, até quatro linhas). Ao passar o mouse, a borda e o fundo ficam em índigo claro, com uma sombra leve.
- **Telas menores:** até 900px, as quatro opções ficam em duas colunas; até 640px, viram uma lista, com o ícone ao lado do título e da descrição.

## 133. Ícone do processo, escolhido entre todos os ícones do Lucide

Ideia do Rafael: trocar o quadradinho colorido da pasta por um ícone de verdade, escolhido pela pessoa. Validado num exemplo em HTML; depois dele, o Rafael pediu a biblioteca inteira (a plataforma vai atender empresas de vários segmentos), os nomes em português e a troca dentro do processo, ao lado do nome.

- **Biblioteca:** [Lucide](https://lucide.dev), pacote `lucide-static` na versão 1.80.0, fixada: 2.119 ícones, no mesmo traço dos ícones que o INCFlow já usa. Licença ISC (uso comercial liberado; o aviso de licença está em `docs/licencas-de-terceiros.md`). Os desenhos vêm do pacote instalado: nenhum arquivo de ícone é baixado ou guardado à mão no projeto.
- **Em português:** `lib/icones/pt.json` tem, para cada um dos 2.119 ícones, o nome em português, as palavras de busca e uma de 20 categorias (Pessoas e RH, Saúde e segurança, Financeiro, Documentos e arquivos, Jurídico e proteção, Compras e estoque, Logística e transporte, Obras e manutenção, Imóveis e lugares, Comercial e atendimento, Comunicação, Tecnologia, Gestão e indicadores, Tempo e agenda, Alimentação, Educação e ciência, Lazer, esporte e viagem, Natureza e clima, Design, texto e mídia, Setas, formas e símbolos). A tradução foi feita em lotes e conferida (sem nome repetido, toda categoria válida). Ao atualizar a versão do Lucide, um ícone novo sem tradução aparece com o nome em inglês até ganhar a dele; o teste de servidor acusa o que faltar.
- **Onde troca:** na página do processo, o quadro do ícone fica ao lado do nome; clicar abre o seletor. Não há lápis nem outra marca de edição sobre o ícone (o Rafael pediu para tirar o lápis da primeira versão): o que avisa é o contorno ao passar o mouse e a dica "Trocar o ícone do processo". Processo arquivado não troca.
- **O seletor:** prévia no topo, busca em português sem diferença de acento (o nome em inglês também serve), as 20 categorias, a lista (120 por vez, com "Mostrar mais"), as 12 cores (decisão 134) e "Sem ícone", que volta ao quadradinho. Nada é sugerido nem aplicado sozinho (decisão 134).
- **Onde aparece:** ao lado do nome do processo, na pasta e na lista da área e em "Todos os processos". Quem não tem ícone continua com o quadradinho colorido de sempre.
- **Cores:** as 8 cores pastel das pastas e, desde a decisão 134, mais 4; o ícone usa um tom escuro de cada uma (contraste de 4,2:1 ou mais sobre o fundo). Sem escolha, a cor continua saindo do id do processo, só entre as 8 das pastas.
- **Como carrega:** o catálogo completo (109 KB compactado) só é pedido quando alguém abre o seletor (`GET /api/icones`, com login, guardado um dia pelo navegador). Para mostrar o ícone nas pastas não se carrega nada: o processo guarda o nome do ícone, a cor e o desenho (`processos.icone`, migração 0030).
- **Segurança:** o navegador manda só o nome do ícone e a cor (`PUT /api/processos/[id]/icone`); o desenho guardado é o do catálogo do servidor, e nome fora do Lucide é recusado. Na tela, o desenho é montado elemento por elemento, só com as marcas e os atributos que um ícone do Lucide usa.
- **Não muda:** trocar o ícone não altera a data de atualização do processo nem conta como alteração a publicar; a cópia de processo leva o ícone.

## 134. Seletor de ícone sem sugestões, 12 cores e selo do POP em violeta

Respostas do Rafael às pendências dos ícones e dos selos.

- **Processo sem ícone escolhido:** continua com o quadradinho colorido de sempre. O sistema não põe ícone sozinho.
- **Seletor sem "Sugestões pelo nome":** a seção saiu do seletor e o código que calculava as sugestões foi removido. Fica a busca em português e as 20 categorias.
- **12 cores:** além das 8 das pastas, entram Vermelho, Lima, Marrom e Grafite (cada uma com tom escuro de contraste de 4,5:1 ou mais sobre o fundo). As 4 novas só aparecem por escolha: a cor que o processo recebe sozinho continua saindo do id, entre as 8 primeiras, então nenhuma pasta mudou de cor. No celular as cores ficam em 2 linhas de 6.
- **Selo do POP em violeta:** o verde do selo parecia o verde de "Publicado" lado a lado. O selo "POP" passou a violeta, o lilás que o sistema de cores já usa (fundo `#F5F3FE`, borda `#DDD5F7`, texto `#6448BD`, 6:1), com o mesmo ícone. O degradê verde do fundo da página do POP não mudou.
- **Mantidos:** o título "Colar print copiado" e a vista em pastas como padrão a cada visita (a escolha entre pastas e lista não é lembrada por enquanto).
- **Tradução dos ícones:** os 2.119 ícones do Lucide 1.80.0 estão traduzidos (nenhum sem tradução). A conferência de qualidade foi por amostra; nome estranho se ajusta quando for apontado.
- **Deixado para depois:** o Rafael publica os 3 POPs antigos ("Publicar alterações") quando puder; o aviso de gravação e IA nos termos de uso entra quando a plataforma estiver mais madura.

## 135. Traço dos ícones mais fino: 1,65

O Rafael pediu ícones com traço mais fino. Comparamos 1,8 (o de antes), 1,65 e 1,5 nos tamanhos que o app usa (14, 16, 18 e 22 px) e em contexto (menu, botões, busca); ele escolheu 1,65.

- **Por que não 1,5:** o traço na tela é a espessura × tamanho ÷ 24. Aos 16 px, o tamanho mais usado, 1,5 desenha 1,0 px, no limite do nítido em tela comum (não retina), e os ícones cinza perdem contraste. 1,65 desenha 1,1 px.
- **Vale para todos os ícones da interface:** os do app (antes 1,8), o ícone do processo e os do seletor do Lucide (antes 2) e os das referências no texto rico, no editor e nas páginas públicas (antes 2).
- **Um lugar só:** a espessura fica em `TRACO_DOS_ICONES` (`lib/icones/index.ts`); os componentes leem dali.
- **Não muda:** os traços do fluxograma e dos desenhos de marcação no print, que não são ícones.

## 136. Seletor de ícone com o nome do processo como título

Pedido do Rafael: no topo do seletor de ícone, o título "Ícone do processo" deu lugar ao nome do processo, e o subtítulo (o nome do processo e o do ícone escolhido) saiu. Ao lado do título fica só a prévia do ícone na cor escolhida; o ícone escolhido aparece marcado na lista. Para leitor de tela, a janela continua se apresentando como "Ícone do processo" seguido do nome.

## 137. POP: área e "Elaborado por" automáticos, aba Gravações

Pedidos do Rafael para o editor do POP.

- **Área:** saiu dos campos de Identificação. A área do documento é sempre o nome atual da área do processo do POP: no PDF, na versão publicada e onde mais aparecer. Se a área for renomeada ou o processo mudar de área, o documento acompanha. POP sem processo fica com a área que estava guardada. Na data desta decisão, nenhum POP tinha área diferente da do processo, então nenhum POP publicado passou a mostrar "Alterações não publicadas" por isso.
- **Elaborado por:** preenchido sozinho com o nome de quem está logado e cria o POP; não se edita mais (a rota de salvar ignora o campo). Aparece junto dos dados preenchidos automaticamente (código do processo e data de criação). Na cópia de POP, "Elaborado por" é quem copiou, porque a cópia é um POP novo, com histórico próprio. Os POPs que já existiam ficam com o nome que tinham; 35 rascunhos antigos estavam sem nome e continuam assim (aparece "—").
- **Aba Gravações:** a aba "Recursos" passou a se chamar "Gravações" e mostra só as gravações de tela do POP. O fluxograma do processo saiu dela; ele continua na página do processo, no PDF do POP (link "Abrir diagrama") e na página pública. O endereço antigo `#recursos` ainda abre a aba.
- **Versão e histórico de revisões:** continuam como estavam até definirmos o versionamento (proposta em aberto: versão semântica X.Y.Z dada na publicação).

## 138. Versionamento do POP: X.Y.Z dado na publicação

O Rafael propôs versionar o POP como software (X.Y.Z). Validamos num exemplo em HTML; ele pediu "Ajuste" no lugar de "Melhoria" (uma mudança nem sempre melhora), "O que mudou" obrigatório com mínimo de caracteres e o histórico numa aba, não no rodapé.

- **A versão vem da publicação, não é digitada.** Rascunho nunca publicado não tem versão. A primeira publicação é a **1.0.0**. O campo "Versão" saiu da Identificação: a versão aparece nos dados automáticos e num selo ao lado de "Publicado".
- **Janela de publicar.** A partir da segunda publicação, quem publica escolhe o tamanho da alteração e escreve o que mudou; a janela mostra a versão que vai sair:
  - **Correção** (Z, 1.2.0 → 1.2.1): não muda o que a pessoa faz (erro de digitação, print trocado, texto mais claro).
  - **Ajuste** (Y, 1.2.0 → 1.3.0): muda um detalhe; o jeito de fazer continua o mesmo (passo novo ou mais detalhado, envolvido novo, ordem dos passos).
  - **Mudança no procedimento** (X, 1.2.0 → 2.0.0): o jeito de fazer mudou; quem executa precisa ser avisado.
  - **"O que mudou":** obrigatório, de 10 a 300 caracteres (espaços repetidos não contam). O servidor confere de novo.
  - Sem alteração desde a última versão, não há o que publicar: o servidor recusa.
- **Aba Versões.** O "Histórico de revisões" digitado à mão, no fim do conteúdo, deu lugar à aba Versões (Conteúdo, Gravações, Versões): uma linha por versão, com data, quem publicou, tamanho e o que mudou. É preenchida sozinha. Todos os POPs só tinham a linha "Rev. 01" que o sistema criava, então nada digitado se perdeu; a coluna `pops.historico` fica no banco, sem uso.
- **Cada versão fica guardada** (tabela `pop_versoes`, migração 0031), com o documento e os prints daquele dia. Na aba, "Ver" abre a versão só para leitura (com aviso quando não é a atual) e o botão ao lado baixa o PDF dela. O print que não mudou de uma versão para a outra é reaproveitado, sem cópia nova.
- **Documentos.** No PDF e na página pública, "Versão" é a publicada e a tabela "Históricos de Revisões" tem uma linha por versão: data, quem publicou e "versão · tamanho: o que mudou" (a coluna "Revisão" ficou mais larga). O PDF baixado do editor sai como "Rascunho" quando o POP nunca foi publicado ou tem alterações não publicadas, com uma linha dizendo isso.
- **POPs que já existiam.** Os publicados com cópia guardada viraram 1.0.0 ("Versão inicial (publicada antes do versionamento)"), tendo como quem publicou o "Elaborado por", porque não havia esse registro. Eles não passam a mostrar "Alterações não publicadas": a comparação com a cópia antiga continua sendo feita do jeito antigo até a próxima publicação. Os 3 publicados sem cópia guardada ganham a 1.0.0 na próxima publicação. Os rascunhos ficam sem versão.
- **Duas pessoas publicando ao mesmo tempo:** a segunda é recusada, com aviso para recarregar.
- **Processo:** o versionamento do processo fica para uma etapa posterior (ver "Em aberto").

## 139. Versionamento do processo

O processo ganhou versão, com a regra sugerida na decisão 138 e aceita pelo Rafael: a mesma mecânica do POP, sem medir o fluxograma.

- **Versão própria, independente dos POPs.** Publicar um POP não muda a versão do processo, e publicar o processo não muda a dos POPs.
- **Muda só ao publicar o processo**, que guarda o nome, a descrição e o fluxograma. A primeira publicação é a **1.0.0**.
- **A pessoa escolhe o tamanho**, na mesma janela do POP, com as palavras do processo:
  - **Correção** (Z): não muda como o processo funciona (erro de digitação, texto mais claro, aparência do fluxograma).
  - **Ajuste** (Y): muda um detalhe; o caminho continua o mesmo (etapa mais detalhada, anotação nova, descrição complementada).
  - **Mudança no processo** (X): o caminho mudou (etapas, decisões ou responsáveis diferentes); quem participa precisa ser avisado.
  - "O que mudou" obrigatório, de 10 a 300 caracteres, como no POP. Sem alteração desde a última versão, o servidor recusa.
- **Aba Versões** na página do processo (depois de Visão geral, POPs, Entrevistas e Regras de negócio), o selo da versão ao lado de "Publicado" e a versão no resumo.
- **Cada versão fica guardada** (`processo_versoes`, migração 0032), com a descrição e a imagem do fluxograma daquele dia. "Ver" abre a versão só para leitura, com aviso quando não é a atual. O processo não tem PDF, então não há botão de baixar. Os POPs não aparecem na leitura da versão: cada um tem as suas.
- **Página pública do processo:** o rodapé diz "Versão X.Y.Z publicada em …".
- **Processos que já existiam:** nenhum estava publicado na data desta decisão, então todos começam pela 1.0.0 na primeira publicação.
- **Código comum:** as regras da versão ficam em `lib/versao.ts`; a janela de publicar (`components/PublicarVersao.tsx`), a aba (`components/VersoesPublicadas.tsx`) e o repositório das versões (`lib/server/versoes.ts`) servem ao POP e ao processo.

## 140. Desenho novo do documento do POP (página pública e PDF)

O Rafael mandou um exemplo em HTML com o desenho novo do POP e pediu para aplicar. Perguntei onde, e ele escolheu a página pública e o PDF. O editor não muda.

- **O desenho.** Cabeçalho com a logo num bloco preto sobre o padrão cinza; "POP - Procedimento Operacional Padrão" e a área como título, com régua laranja; cada seção com uma faixa em degradê do azul ao laranja e um ícone; ficha do procedimento (nome, mês/ano e versão; data de criação, código do procedimento e identificação; executor); os envolvidos numa tabela; cada etapa com uma faixa escura ("Etapa N" numa caixa branca e o nome ao lado); cada passo num cartão com o número num selo laranja, o print em cima e o texto embaixo numa caixa creme com barra laranja, e uma linha ligando os passos da etapa; histórico de revisões; rodapé com a identificação, o código e a organização.
- **Onde vale.** Na página pública do POP (`/p/<link>`), na leitura de uma versão dentro do app (decisão 138) e no PDF, nas três saídas dele: o do editor, o de uma versão e o da página pública. A página e o PDF usam a mesma lista de etapas e passos (`etapasDoDocumento`, em `lib/pop/documento.ts`).
- **O que ficou diferente do exemplo, e por quê:**
  - **Toda etapa tem a faixa escura** "Etapa N | nome". No exemplo só algumas tinham; o POP guarda etapas com nome, então a regra é uma só.
  - **Os passos são numerados do início ao fim do POP** (decisão 24), e não recomeçam em 1 a cada etapa.
  - **O passo não tem título.** O exemplo tinha um título em negrito em cada passo; o POP guarda um texto só por passo, que aparece como foi escrito. O rótulo "Passo N:" saiu: o número já está no selo.
  - **Sem o índice "Neste POP"** e sem tema escuro, que o exemplo trazia.
  - **Fonte:** a página usa a fonte do app; o PDF, a Roboto, como antes.
  - **"Baixar PDF"** fica ao lado de "POP - Procedimento Operacional Padrão". A imagem do fluxograma continua na página, em "Recursos do processo", abaixo da linha com "Abrir diagrama".
  - **Seção vazia não aparece** (objetivo sem texto, nenhum envolvido), na página e no PDF. Antes o PDF mostrava a seção com um traço.
- **PDF.** O gerador (`lib/pop/pdf.ts`) foi refeito no desenho novo; o do Modelo POP v3 (decisão 24) saiu.
  - **O print não é cortado:** ocupa a largura do cartão; o que é mais alto (tela de celular) fica menor e centralizado. Na página, o print em pé é cortado e amplia ao clicar; no papel não há clique.
  - **O passo não se parte entre páginas**, e a faixa da etapa fica na mesma página do primeiro passo dela (a da seção, na da primeira etapa). O passo de texto muito longo é a exceção: o selo e o print ficam juntos e o texto continua na página seguinte.
  - **Rodapé em todas as páginas:** identificação e código à esquerda; organização e "Página X de Y" à direita.
  - **Arquivos:** a logo e o padrão ficam em `templates/pop/imagens/` (para o PDF) e em `public/pop/` (para a página). As imagens do modelo antigo (faixa, ícones e decoração) saíram; os ícones agora são desenhados no código. O `Modelo_POP_v3.docx` fica no repositório só como registro do desenho anterior.
- **Sem mudança no banco.** POPs já publicados passam a aparecer no desenho novo, na página e no PDF, sem precisar publicar de novo: o que se guarda é o conteúdo, não a aparência.

## 141. Gestão de arquivos no POP

O Rafael mandou a especificação (anexar, descrever, ligar a etapas, visualizar no navegador, controlar a validade e reunir tudo na tela do processo, sem versões do arquivo). Três pontos dependiam dele, e ele respondeu: os arquivos aparecem na página pública **ao publicar**; o prazo do aviso de vencimento é **por arquivo**; o arquivo expirado **ninguém abre**.

- **Aba Arquivos no POP** (entre Gravações e Versões). Para anexar: o arquivo (até 50 MB, que é o limite do armazenamento), a descrição (obrigatória), as etapas relacionadas (opcional) e a validade. O arquivo em si não se troca: cada atualização é um arquivo novo. Dá para editar a descrição, as etapas e a validade, e excluir.
- **Etapas.** Um arquivo pode estar em várias etapas ou em nenhuma ("Geral do POP"), sem cópia. A ligação é feita na janela do arquivo ou dentro da própria etapa, no editor ("Adicionar arquivo": escolhe um já anexado ou anexa um novo). Fica guardada no conteúdo do POP (`procedimentos[].arquivos`), então acompanha a etapa quando ela muda de lugar e sai com ela.
- **Validade.** "Sem validade definida" ou uma data. O arquivo vale até o fim do dia da data e expira no dia seguinte (horário de Brasília). Situações: **Vigente**, **Próximo do vencimento** (faltam os dias do aviso ou menos; 30 por padrão, de 0 a 365, escolhido em cada arquivo) e **Expirado**.
  - **Expirado:** continua guardado e listado, marcado, mas não abre para ninguém, em lugar nenhum, até alguém alterar a validade ou excluir. Some da página pública e do PDF, e não é oferecido para entrar numa etapa. Quem recusa é o servidor, na hora de abrir.
- **Visualização dentro da plataforma**, em tela cheia, sem sair da tela: PDF com páginas e zoom (pdf.js, porque o leitor do navegador não mostra PDF dentro da página no celular); imagem ampliada, passando pelas outras imagens da lista; vídeo e áudio com os controles do navegador; nos outros formatos, o download. SVG e HTML só baixam, porque podem trazer script.
- **Central de arquivos no processo:** aba "Arquivos" na tela do processo, com os arquivos de todos os POPs ativos, agrupados por POP e, dentro dele, por etapa; resumo por situação e filtros por POP, etapa e situação. É só consulta: anexar, editar e excluir é em cada POP.
- **Publicação** (segue a regra "nada vai ao ar sem publicar"):
  - Arquivo novo, exclusão e mudança de descrição ou de etapa são alterações a publicar: o POP mostra "Alterações não publicadas" e o arquivo novo só aparece na página pública depois de "Publicar alterações". A versão publicada guarda a lista dos arquivos, com o nome e a descrição daquele dia.
  - **O que sai, sai na hora:** arquivo excluído ou expirado some da página pública sem publicar. A validade também vale na hora (alterar a data não pede publicação).
  - Na página pública e na leitura de uma versão, os arquivos da etapa ficam logo abaixo da faixa dela e os gerais, em "Recursos do processo". O PDF lista os mesmos arquivos; "Abrir" leva ao arquivo na página pública, quando ela está no ar.
  - Qualquer pessoa com o link da página pública abre os arquivos da versão publicada, como já acontece com os prints.
- **Copiar e excluir o POP:** a cópia leva os arquivos (arquivos novos, nas mesmas etapas); excluir o POP apaga os arquivos dele.
- **Não tem:** versões ou histórico do arquivo (pedido expresso) e aviso por e-mail de vencimento. A aba do POP e a do processo mostram em laranja quando há arquivo expirado ou perto de vencer.
- **Onde está:** tabela `pop_arquivos` (migração 0033); `lib/anexos.ts` (regras da validade, formatos, chamadas do navegador) e `lib/server/anexos.ts`; telas em `components/arquivos/`. No código o nome é "anexo", para não confundir com "arquivar"; na tela é sempre "arquivo". Os endereços dos arquivos são temporários e pedidos ao servidor na hora de abrir.

## 142. Etapas no editor do POP: faixa escura e lista no índice

O Rafael pediu para navegar pelas etapas a partir do índice "Nesta página" (mandou um esboço) e para deixar o título da etapa mais evidente: no editor, ela se parecia muito com um passo.

- **Faixa da etapa.** O topo da etapa no editor virou a mesma faixa escura do documento publicado (decisão 140): "Etapa N" numa caixa branca com texto laranja, o nome em branco e maior, e quantos passos ela tem. O nome continua editável ali mesmo; os botões de subir, descer e excluir ficam na faixa. Há mais espaço entre uma etapa e outra. No celular, o nome desce para uma linha própria.
- **Índice.** Embaixo de "Procedimentos", em árvore, a lista das etapas ("Etapa N" e o nome; "Sem nome" quando não tem). Clicar leva à etapa e a destaca por um instante; ao rolar a página, a etapa que está na tela fica marcada. A lista acompanha na hora o que muda: etapa nova, nome digitado, ordem. Com muitas etapas, a lista rola dentro do índice.
- **De passagem:** o "Mover para…" de cada passo ficava da largura do nome de etapa mais longo e, com um nome comprido, a tela do celular passava a rolar para o lado. Agora tem largura máxima.

## 143. Botão de voltar: sobe um nível

O Rafael pediu um botão de voltar no topo das telas do POP e do processo e, depois, também nas telas da área (as pastas dos processos) e da gravação.

- **Onde:** um botão redondo com seta, à esquerda do caminho (organização › área › processo › POP), no topo das telas do POP, do processo, da área e da gravação.
- **O que faz: sobe sempre um nível na hierarquia**, venha a pessoa de onde vier. Da gravação vai para o POP (aba Gravações; sem POP, para o processo), do POP para o processo (aba POPs), do processo para a área e da área para a organização. A dica do botão diz para onde ele leva. Para voltar à tela anterior, continua valendo o voltar do navegador.
  - A primeira versão voltava à tela anterior; o Rafael pediu que voltasse ao nível anterior.
- **No POP**, antes de sair, o botão salva o que estiver pendente, como "Pausar e sair".

## 144. "Adicionar passo" em amarelo; sai o "Adicionar passo com print"

O Rafael pediu mais destaque para o "Adicionar passo" no editor do POP. Validamos em HTML: quatro opções (contornado, tom suave, próximo passo, sólido), depois cinco cores do botão sólido e, por fim, seis versões em amarelo. Ficou o amarelo cheio.

- **O botão:** amarelo (#FFC531) com texto escuro e uma borda mais escura embaixo, como uma tecla, no fim de cada etapa. O amarelo não aparece em outro lugar do app, então o botão se destaca sem competir com os botões índigo (Publicar, Baixar PDF). O contraste do texto é de 8,5:1.
- **Sai o "Adicionar passo com print":** fazia o mesmo que criar o passo e usar o "Anexar print" dele.

## 145. Encerrar pela janela flutuante traz a aba do INCFlow de volta

Durante a gravação, a pessoa trabalha em outros programas e janelas, e a aba do INCFlow fica escondida. O Rafael pediu que, ao encerrar, a tela da gravação voltasse sozinha.

- **O que acontece:** ao clicar em **Encerrar** (ou em "continuar outro dia", na pausa) na janela flutuante, a aba do INCFlow volta para a frente e a janela flutuante fecha. Na aba, a pessoa acompanha o envio das últimas partes e, em seguida, vai para a página da gravação, como antes.
- **Como:** o navegador deixa a janela flutuante trazer de volta a aba que a abriu, desde que o pedido parta dela e seja no próprio clique. Por isso a aba volta no momento do clique, e não ao fim do envio, que pode levar mais tempo. O pedido é feito de dois jeitos no mesmo clique: por um script da própria janela flutuante (a forma prevista no padrão) e, como reforço, pela página.
- **Navegadores:** Chrome e Edge 123 ou mais novos (o Edge usa a mesma base do Chrome). No Firefox (151 ou mais novo, quando ganhou a janela flutuante), usamos a forma do padrão, que os testes do próprio Firefox cobrem; não foi possível testar nele daqui. No Safari não há janela flutuante: os controles já ficam na aba.
- **Limites:** se a pessoa parar pelo "Parar compartilhamento" do navegador, não há clique na janela flutuante e a aba não volta sozinha (a gravação termina do mesmo jeito). Se algum navegador recusar o pedido, a janela flutuante fecha e a gravação termina normalmente; a pessoa só precisa clicar na aba.

## 146. Explicar as opções da janela de compartilhamento antes de gravar

O Rafael pediu que a tela de iniciar a gravação mostrasse, com imagens e texto simples, o que cada aba da janela de compartilhamento do navegador grava.

- **Onde:** na tela "Gravar a tela para o POP", acima das dicas, três cartões com a imagem de cada aba e uma frase curta.
- **Tela inteira (recomendada):** grava tudo o que aparece no monitor, e a pessoa troca de programa à vontade; a janelinha de controles aparece nos prints, então ela deve ficar num canto. O seletor do navegador já abre nesta aba.
- **Janela:** grava só o programa escolhido; o que for aberto fora dele não entra.
- **Guia:** grava só uma aba do navegador, para sistemas que abrem no navegador. O nome é só "Guia" porque cada navegador chama de um jeito ("Guia do Chrome", "Guia do Microsoft Edge").
- Na primeira versão a recomendada era a Janela; o Rafael preferiu a Tela inteira.
- As imagens são as que o Rafael enviou, recortadas (`public/gravacao/`). A dica antiga sobre qual opção escolher saiu da lista, porque os cartões já explicam.

## 147. Login: avisar quem não tem cadastro

Quem digitava um e-mail do domínio sem cadastro via "Se o e-mail estiver cadastrado, o código chega em instantes" e ficava esperando um e-mail que nunca chegava. O Rafael pediu uma mensagem clara.

- **O que muda:** e-mail sem cadastro fica na etapa do e-mail com "Este e-mail não está cadastrado no INCFlow. Para ter acesso, fale com um administrador da sua empresa." Nenhum código é gerado nem enviado. Quem tem cadastro vê "O código chega em instantes".
- **O que se perde:** a resposta igual para todos (decisão 50) escondia quem tem cadastro. Agora dá para saber se um e-mail do domínio está cadastrado. Ficam os freios: só e-mails do domínio da empresa, e os limites de 5 pedidos a cada 10 minutos por IP e 5 por hora por e-mail, contados antes da consulta.

## 148. Login aceita qualquer domínio de e-mail

O INCFlow vai ser oferecido ao mercado, então o login não pode valer só para `@meuinc.com.br`. O Rafael pediu para tirar a regra do domínio.

- **O que muda:** o login e o cadastro em Pessoas e acessos aceitam e-mail de qualquer domínio. Continua entrando só quem um administrador cadastrou; quem não tem cadastro vê o aviso da decisão 147. A variável `INC_AUTH_DOMINIO` deixou de existir.
- **O que se perde:** o domínio era um freio a mais contra quem testa e-mails. Ficam os limites de 5 pedidos a cada 10 minutos por IP e 5 por hora por e-mail.
- **Carteiro:** a conferência do envio também recusava e-mails de fora do domínio. Foi ajustada para o login aceitar qualquer domínio; só os convites ficam restritos ao domínio da empresa.

## 149. Cabeçalho em duas linhas e prévia antes de publicar (POP e processo)

O Rafael pediu dois ajustes nas telas do POP e do processo.

**Cabeçalho.** Os botões ficavam ao lado do título, desalinhados dos selos, e tomavam o espaço do nome. Agora o título ocupa a largura toda e, embaixo, os selos ficam à esquerda e os botões à direita, na mesma linha.

**Prévia antes de publicar.** O botão "Ver prévia" abre o POP (ou o processo) como está agora no editor, no formato da página pública, para conferir antes de publicar.

- **O aviso:** fica preso no topo enquanto a pessoa rola. Com versão publicada, o texto (do Rafael) é: "**Prévia de alterações não publicadas.** O conteúdo exibido abaixo é apenas uma prévia e não possui validade oficial. Até que uma nova versão seja publicada, a versão oficial permanece sendo a **1.0.0**. Esta página é visível exclusivamente para você, responsável pela criação deste POP." No que nunca foi publicado, o título é "Prévia de POP ainda não publicado" e o texto diz que ainda não há versão oficial. No POP, a ficha mostra "Versão: Prévia" e o histórico ganha a linha "Prévia: ainda não publicado".
- **Quem vê: só quem criou.** A prévia fica dentro do app (`/app/pops/<id>/previa` e `/app/processos/<id>/previa`) e o servidor só a entrega a quem criou o documento. Outra pessoa, mesmo logada e com o endereço em mãos, vê só o aviso de que a prévia é restrita; o botão nem aparece para ela. É para a prévia não circular com cara de documento oficial.
- **Quem criou:** passa a ficar guardado em `criado_por_id` (migração 0034), ao criar e ao copiar. No que já existia, a migração deduz: no POP, a pessoa do "Elaborado por"; senão, quem publicou a primeira versão. O que ficar sem criador só abre para administradores, para não ficar sem prévia para ninguém.
- **Quando o botão aparece:** quando há o que conferir, ou seja, documento nunca publicado ou com alterações não publicadas. Antes de abrir, o que estiver pendente é salvo.
- **Processo:** a prévia mostra o nome, a descrição e o fluxograma de hoje, e os POPs que já estão no ar. Cada POP tem a sua prévia.
- **Fora da prévia:** o "Baixar PDF" do POP continua igual; o PDF de um POP com alterações já sai marcado como "Rascunho" (decisão 138). O editor continua aberto a quem já tinha acesso.

## 150. Prévia para todos os perfis e aviso de alterações

O Rafael pediu que o "Ver prévia" apareça para todos os perfis de acesso e que a prévia deixe claro quando o documento tem alterações ainda não publicadas. Muda a regra de acesso da decisão 149.

- **Quem vê:** qualquer pessoa logada, de qualquer perfil (comum, gestor ou administrador), no POP e no processo. Sai a regra de "só quem criou" e, do aviso, a frase "Esta página é visível exclusivamente para você…". A prévia continua dentro do app: sem login, ninguém a abre. Quem criou continua guardado (`criado_por_id`), mas não decide mais o acesso.
- **Quando o botão aparece:** sempre, menos no que está arquivado. Antes só aparecia com alterações a publicar.
- **O aviso diz se há alterações:**
  - Com alterações: "Prévia de alterações não publicadas. Este POP foi alterado depois da versão 1.0.0 e as alterações ainda não foram publicadas. Última alteração em dd/mm/aaaa." Em seguida, o texto da decisão 149 sobre a validade oficial.
  - Nunca publicado: "Prévia de POP ainda não publicado", sem validade oficial, com a data da última alteração.
  - Sem alterações: "Prévia sem alterações", igual à versão oficial, em verde.

## 151. Selo do POP em verde-claro

O Rafael pediu o selo "POP" (abaixo do nome do POP) no estilo de uma referência: fundo verde-claro, texto verde-escuro e cantos arredondados, sem o ícone da referência.

- **O selo:** fundo #E8FBD3, texto #14612E (contraste de 7:1), cantos de 8 px, sem borda. Continua com o ícone de documento do INCFlow. Troca o violeta da decisão 134.
- O selo "Processo" continua azul.

## 152. Fundo do processo em azul-céu

O Rafael pediu o degradê azul da tela do processo no azul de uma imagem de referência (um céu azul-ciano). Validamos três opções em HTML: o céu inteiro no topo com texto branco, o brilho de hoje em azul-céu e uma faixa clara no topo. Ficou o brilho no canto.

- **O que muda:** o mesmo desenho da decisão 126 (brilho no canto de cima e no de baixo, à direita, sobre o cinza claro), trocando o azul-lavanda pelo azul-céu: rgba(60, 180, 233, .55) em cima e rgba(158, 221, 248, .6) embaixo.
- **Contraste:** o texto que fica direto sobre o fundo (caminho, selos, abas) tem 5,3:1 ou mais, medido na tela a 1440 px e 1920 px.
- O fundo verde do POP não muda.

## 153. Selo do processo em azul-céu

O Rafael pediu o selo "Processo" (abaixo do nome do processo) no azul-céu do fundo da tela (decisão 152).

- **O selo:** fundo #DDF2FC, texto #075985 (contraste de 6,5:1), cantos de 8 px e sem borda, no mesmo formato do selo do POP (decisão 151). Continua com o ícone do processo. Troca o azul da decisão 125.

## 154. Brilho do fundo até o meio da tela (processo e POP)

O Rafael pediu para estender o azul do fundo do processo até o meio da tela e fazer o mesmo no verde do POP.

- **O que muda:** a mancha de cima (canto direito) ficou mais larga: vai clareando até perto do meio da tela, em vez de sumir logo depois do canto. A cor e a força no canto não mudaram (azul-céu da decisão 152 no processo, verde da decisão 126 no POP). A mancha de baixo continua igual.
- **Contraste:** o texto direto sobre o fundo (caminho, selos, abas) ficou com 4,9:1 ou mais, medido na tela do processo a 1440 px e 1920 px (o mínimo recomendado é 4,5:1).

## 155. Abas não selecionadas mais escuras (processo e POP)

O Rafael pediu as abas não selecionadas das telas do processo e do POP na cor #1f2a3c, mais escura que o cinza de antes.

- **O que muda:** só a cor do texto das abas não selecionadas. A aba selecionada e o passar do mouse continuam em índigo. As outras telas com abas não mudam.
- **Contraste:** as abas passam de 4,9:1 para mais de 12:1 sobre o brilho do fundo. O menor contraste da tela agora é o do caminho no topo (5,2:1).

## 156. Fundo da plataforma em teste: #fafbf7de

O Rafael pediu para testar o fundo da plataforma em #fafbf7de (um off-white levemente esverdeado, com 87% de opacidade) e guardar a cor de antes.

- **O que muda:** o fundo das páginas do app, inclusive a base das telas do processo e do POP (por baixo dos brilhos azul e verde). Os cartões continuam brancos. O tom cinza usado dentro de cartões e menus (passar o mouse, caixas de apoio) continua o de antes, para não sumir sobre o branco. As páginas públicas não mudam.
- **Para voltar:** a cor de antes (#F6F7F9) está guardada em `app/globals.css`, na variável `--fundo-plataforma-anterior`. Basta trocar o valor de `--fundo-plataforma` por ela.

## 157. Pendência da entrevista só entra depois de conferida com a conversa inteira

Na entrevista de regras da Cleise (Recrutamento e Seleção | Obra), a análise deixou em aberto perguntas que ela já tinha respondido: a lista de documentos (respondida em várias falas) e quem cancela a vaga (respondida numa correção durante a recapitulação). A instrução "pergunta respondida está fechada" já existia, mas a análise não conferia cada pergunta contra a conversa toda.

- **O que muda:** nas duas análises (processo e regras), antes da lista de pendências a IA preenche uma conferência para cada pergunta candidata: o que a pessoa já disse sobre o assunto e o que ainda falta. A resposta pode estar numa correção, num "correto" dado a uma recapitulação ou espalhada em várias falas.
- **Quem decide é o código:** só vira pendência a pergunta em que a conferência diz que falta alguma coisa. Se a pessoa respondeu em parte, a pergunta pede só o que falta.
- Nada muda no banco nem nas telas. Na volta para completar (decisão 66), a lista continua saindo da situação de cada pendência anterior.

## 158. Confirmação antes de remover a imagem do passo

O Rafael pediu uma confirmação antes de tirar o print de um passo no editor do POP.

- **O que muda:** "Remover imagem" abre a janela "Deseja remover a imagem deste passo?", só com a pergunta (o Rafael pediu sem texto explicativo). "Remover", em vermelho, tira o print; "Cancelar" mantém.

## 159. Espessura das marcações na tela

O Rafael pediu uma barra deslizante, como a de volume, para ajustar a espessura das setas e das caixas no editor de marcação das telas, e também nas outras marcações em que fizer sentido.

- **A barra:** fica na barra de ferramentas, ao lado das cores, de 0,5× (fino) a 3× (grosso) a espessura padrão, em passos de 0,25. Na caixa e na seta muda a grossura do traço; no número e no texto muda o tamanho, e a barra passa a se chamar "Tamanho". No borrão e no recorte ela fica desligada.
- **Como funciona:** vale para as próximas marcações; com uma marcação selecionada, muda a dela (como a cor). Trocar para uma ferramenta de desenho tira a seleção, para a escolha não mudar a marcação que acabou de ser desenhada.
- **Banco:** cada marcação guarda a espessura junto (`espessura`, opcional, nas anotações). As marcações antigas não têm o campo e continuam com a espessura de antes. Sem migração.

## 160. Mapa de conexões: processos anteriores e posteriores

O Rafael pediu para vincular, em cada processo, os processos que acontecem antes e os que acontecem depois dele, para enxergar a cadeia inteira (ex.: Organização do evento → Porta da Esperança → Entrega dos prêmios). Processos em paralelo ficam para uma etapa futura.

- **Onde aparece:** na visão geral do processo, abaixo da descrição, do fluxograma e da coluna lateral, ocupando a largura toda, no cartão "Mapa de conexões" (nome escolhido pelo Rafael). É um mapa, como um mapa mental: o processo atual no centro, os anteriores à esquerda e os posteriores à direita, ligados a ele por curvas com seta no sentido da sequência. No celular, fica de cima para baixo. Cada processo do mapa é um link para a página dele.
- **Como vincular:** o botão "Vincular processo anterior" (ou posterior) fica no topo de cada lado, como o Rafael pediu. Abre uma janela em que o processo se escolhe por hierarquia, com a mesma lógica do "Mover ou copiar" (decisão 103): organização, área e, por fim, os processos daquela área, com a organização e a área do processo atual marcadas "(atual)". Dá para marcar vários processos, inclusive de áreas diferentes: trocar de área mantém o que já foi marcado, e o rodapé conta quantos estão marcados em outra área. O "×", que aparece ao passar o mouse num processo, remove o vínculo, com confirmação.
- **As setas:** curvas suaves, com um ponto na saída e a ponta da seta na chegada, sempre no sentido da sequência (anterior → atual → posterior). A curva do processo sob o mouse fica em destaque. Os "+" das laterais do processo atual saíram, para as setas chegarem limpas nele (o vincular fica no topo de cada lado).
- **Baixar imagem:** o botão "Baixar imagem", no canto do mapa, baixa um PNG em alta resolução (3×, cerca de 4.000 px de largura), com o título, o processo, a organização e a área, o mapa e a data. A imagem é desenhada à parte, então sai igual em qualquer tamanho de tela. Funciona também em processo arquivado.
- **Vale para os dois lados:** o vínculo é um só. Se A é anterior de B, B aparece sozinho como posterior de A.
- **Regras:** um processo não se vincula a ele mesmo nem pode ser anterior e posterior do mesmo processo ao mesmo tempo. Processo arquivado não entra na seleção e some das conexões enquanto estiver arquivado (volta ao ser restaurado); num processo arquivado as conexões ficam só para leitura. Excluir um processo apaga os vínculos dele. A cópia de um processo nasce sem conexões.
- **Página pública (pedido do Rafael):** o mapa aparece na página pública do processo, abaixo do fluxograma, só leitura. Como todo o resto da página pública, ele entra **só quando alguém publica o processo**: a versão publicada guarda os processos ligados naquele dia (`publicacao.conexoes`), e mudar as conexões passa a contar como "Alterações não publicadas" (as conexões entram na impressão digital da publicação só quando existem, para os processos sem conexões não mudarem). Na página pública, o processo ligado com página no ar vira link para ela; o que não tem página pública aparece só com o nome, em tracejado; o que foi arquivado depois some do mapa. A prévia mostra o mapa como sairia publicado.
- **Cor do processo atual:** o quadro do processo atual tem fundo #FFF6EA (pedido do Rafael), no app, na página pública e na imagem.
- **Ampliar e baixar:** na página pública, clicar no mapa (fora dos links) ou em "Ampliar" abre a visualização ampliada em tela cheia: arrastar move, a roda do mouse, a pinça e os botões +/− dão zoom (até 400%), "Ajustar à tela" volta ao mapa inteiro, clique duplo aproxima, Esc fecha. É a mesma imagem em alta resolução que "Baixar imagem" baixa. O cartão do app ganhou o mesmo "Ampliar".
- **Banco:** tabela `processo_conexoes` (migração 0035), uma linha por par (anterior, posterior). Sem a migração aplicada, a página do processo abre normalmente, sem o cartão.

## 161. Mapa de conexões: "Não possui processo anterior/posterior"

O Rafael pediu uma forma de registrar que um processo não tem processo anterior ou posterior, em vez de o lado vazio parecer algo que falta vincular.

- **Onde fica:** no Mapa de conexões do processo, embaixo do lado que está sem vínculos, a caixa "Não possui processo anterior" (ou "posterior"). Marcada, o lado mostra "Não possui processo anterior · Este processo inicia a sequência." (ou "encerra a sequência"), sem seta, e o botão de vincular daquele lado some. Desmarcar volta ao normal. Só aparece com o lado vazio; num processo arquivado, só leitura.
- **Coerência:** com o lado sinalizado, o processo não recebe vínculo daquele lado, nem a partir de outro processo: na janela de vincular, o processo sinalizado aparece indisponível ("Sem processo anterior" / "Sem processo posterior"), e o servidor recusa com a explicação.
- **Imagem e página pública:** a imagem baixada e o mapa público mostram "Não possui processo anterior/posterior" no lado sinalizado. Na página pública, como o resto do mapa, vale o que foi publicado: marcar ou desmarcar conta como alteração a publicar (só entra na impressão digital quando marcado).
- **Banco:** colunas `sem_processo_anterior` e `sem_processo_posterior` em `processos` (migração 0036). Sem a migração, a opção não aparece e o resto do mapa funciona.

## 162. Sem o cartão das entrevistas na visão geral do processo

O Rafael pediu para tirar o cartão "Entrevistas com a Maia" (com "Convidar pessoa" e "Ver entrevistas") da visão geral do processo. As entrevistas continuam na aba "Entrevistas", com o convite e a contagem; o "Resumo" continua mostrando quantas há.

## 163. Fluxograma por IA: mais contexto, instruções reforçadas e esforço alto

O Rafael gerou o fluxograma do Onboarding a partir da conversa do Gabriel Motta com a Maia e pediu uma análise da geração. O desenho seguia a entrevista, mas: copiou do resumo da Maia uma etapa com o responsável trocado (o RH "apresentando o colaborador ao setor", quando depois o Gabriel diz que o líder apresenta o time), deixou a restrição "só nos setores administrativos" como alerta em vez de decisão e juntou três anotações num nó. A IA também só recebia o nome do processo e as conversas.

- **Contexto do processo:** a IA passa a receber um bloco com o nome, a área, a descrição cadastrada e o Mapa de conexões (decisão 160), em qualquer origem (conversas com a Maia, descrição ou transcrição). A descrição é contexto: etapa que só aparece nela não é desenhada. Processos anteriores viram "link de entrada" ligados à primeira etapa; os posteriores viram "link de saída" no fim do caminho principal (com mais de um, um paralelo abre um link para cada). Lado marcado como "não possui" (decisão 161) fica sem link.
- **Instruções reforçadas (conversas com a Maia):** resumo e transcrição divergentes: vale a transcrição, com alerta obrigatório no nó; a pessoa dizendo duas coisas: vale a mais recente, também com alerta. Etapa que só vale para parte dos casos vira decisão, com o caminho conhecido e o alerta do que não foi explicado. Exceção comentada sem ponto na sequência, ou que acontece antes do gatilho, fica como nota, sem criar caminho. Ponto em aberto sobre etapa citada e não explicada vira alerta no nó mais próximo. No máximo um alerta e uma nota por nó.
- **Regras gerais do desenho:** o encerramento pode ser "fim" ou "link de saída"; o "link de entrada" não precisa de conexão de entrada.
- **Esforço alto:** a geração do fluxograma passa de esforço médio para alto (limite de 32 mil tokens, por causa do raciocínio). Custa um pouco mais por geração.
- **Como foi testado:** a chave da IA não fica no ambiente de desenvolvimento. As instruções foram simuladas com a conversa real do Gabriel, com e sem Mapa de conexões, e os desenhos passaram pelo gerador do draw.io sem erro. Vale conferir com uma geração de verdade.

## 164. Análise das conversas com a Maia no Claude Opus 4.8

O Rafael perguntou como funciona a análise depois da conversa com a Maia. A Maia (voz, `gpt-live-1`) só conduz a conversa; quem escreve a descrição, a ficha, as pendências e o perfil é uma chamada separada ao Claude, quando a conversa termina. Na análise do Gabriel (Onboarding), o resumo trocou o responsável de uma etapa, apesar da regra "o que foi dito depois vale". Proposta minha: subir o esforço do Sonnet 5.5 para alto. O Rafael preferiu trocar de modelo.

- **Como ficou:** a análise passa a usar o Claude Opus 4.8, com o mesmo esforço médio, raciocínio adaptativo e o mesmo limite. Vale para as conversas de mapeamento do processo e de regras de negócio, e para a reanálise quando a pessoa volta para completar. As consultas no meio da conversa ("vou verificar") continuam no Sonnet 5.5, porque precisam ser rápidas.
- **Troca automática quando o modelo recusa:** o Opus 4.8 não tem esse recurso no servidor (ele é o modelo de reserva dos outros); a chamada vai sem ele.
- **Custo:** US$ 5 / 25 por milhão de tokens (o Sonnet 5.5 é US$ 2 / 10): cada análise sai cerca de 2,5 vezes mais cara, na faixa de US$ 0,05 a 0,18. O custo entra nas métricas de cada entrevista e no Painel da Maia, com o modelo que respondeu.
- **Variável:** `INCFLOW_MODELO_ANALISE` na Vercel continua trocando o modelo; se ela estiver preenchida, vale o que estiver nela.

## 165. Correção das etapas da ficha da entrevista

Nas conversas do Rafael e da Sara com a Maia, as etapas que a análise escreve saíram boas, mas com um detalhe errado aqui e ali. Na da Sara, por exemplo, quem baixa a parcela é o Contas a Receber, e a ficha pôs a Equipe de Cobrança. O Rafael pediu para corrigir só o ponto errado, como já se faz nas regras de negócio.

- **Como ficou:** cada etapa da ficha ganha o botão "Editar". A janela traz o nome da etapa, quem faz, a descrição e as listas (precisa de, resulta em, usa, regras de negócio, exceções), um item por linha. Ao salvar, a etapa ganha o selo "Corrigida por (nome) em (data)".
- **Quem pode:** a pessoa entrevistada e os gestores e administradores. Não aparece em entrevista arquivada nem nas conversas de regras de negócio.
- **O que a correção muda:** a ficha da conversa e o fluxograma gerado a partir dela. A IA do fluxograma recebe a etapa marcada como corrigida por uma pessoa, e a correção vale sobre a transcrição, sem alerta de divergência. A descrição do processo não muda.
- **Voltar para completar:** a reanálise recebe as etapas corrigidas e as mantém. Na ficha nova, o selo volta nas etapas de mesmo nome.
- **Conflito:** se a etapa mudou de nome ou de posição desde que a página abriu (por exemplo, a conversa foi reanalisada), o salvamento é recusado e pede para atualizar a página.
- **Sem migração:** a correção fica no resultado da entrevista, que já é JSON.

## 166. Fluxograma só a partir de conversa com as etapas confirmadas

Pedido do Rafael: o fluxograma só pode ser gerado a partir de uma conversa com a Maia quando todas as etapas descritas por ela estiverem confirmadas por uma pessoa.

- **Confirmar:** cada etapa da ficha ganha "Confirmar", ao lado do "Editar", e a ficha ganha "Confirmar todas" (ou "Confirmar as que faltam"), com o andamento ("3 de 9 confirmadas"). A etapa confirmada mostra o selo "Confirmada por (nome) em (data)". Salvar uma correção (decisão 165) já confirma a etapa.
- **Quem pode:** as mesmas pessoas que corrigem: a pessoa entrevistada, gestores e administradores. Quem não pode vê o andamento e o aviso, sem os botões.
- **Lista do fluxograma:** em "Gerar com IA → Conversa com a Maia" só aparecem as conversas com todas as etapas confirmadas. As outras ficam fora da lista, com um aviso que diz quantas etapas faltam em cada uma e leva à conversa. O servidor também recusa gerar a partir de conversa com etapa a confirmar.
- **Conversas antigas:** também precisam de confirmação.
- **Voltar para completar:** na ficha refeita, continua confirmada a etapa que saiu igual à que já estava confirmada e a etapa corrigida que foi mantida; etapa nova ou alterada pela análise volta a pedir confirmação.
- **Sem migração:** a confirmação fica no resultado da entrevista.

## 167. A Maia não fica presa a um segmento; supervisor da entrevista (avaliado)

- **Princípio:** o INCFlow vai ser usado por empresas de vários segmentos. Nada do que orienta a Maia (a conversa, as consultas, a análise, o fluxograma) pode trazer regra fixa de um negócio: as instruções falam de tipos de lacuna e de pergunta, e o conteúdo vem da conversa. Por isso a análise não corrige siglas e nomes de sistemas ("SACOC" estava certo): quem corrige é a pessoa, na ficha.
- **Supervisor (ideia do Rafael):** antes do resumo final, a conversa inteira vai ao Claude, que devolve até cinco lacunas, com a pergunta pronta, e a Maia pergunta antes de encerrar. Usa o mesmo canal das consultas ("vou verificar").
- **Teste:** as instruções do supervisor foram rodadas sobre as conversas da Sara e do Gabriel, cortadas antes do resumo final, numa simulação (fora da API de produção, sem medir tempo nem custo). Na da Sara apontou o cancelamento sem responsável e sem prazo, a baixa da parcela nos boletos, o caminho dos boletos (termo e negociação), quem gera o boleto e onde se consulta o CRI. Na do Gabriel apontou a contradição sobre quem apresenta a pessoa ao time, os acessos sem responsável, os setores não administrativos e a passagem do RH para o líder.

## 168. Supervisor da Maia: conferência das anotações antes do resumo final

O Rafael aprovou o supervisor avaliado na decisão 167.

- **Como funciona:** na conversa de mapeamento do processo, antes do resumo final, a Maia diz "Só um instante, deixa eu conferir as minhas anotações". O app reconhece a frase, manda a conversa inteira ao Claude e entrega à Maia até cinco perguntas que ainda faltam, em ordem de importância. Ela pergunta uma por vez e só depois faz o resumo e se despede. Sem lacuna, ou se a conferência falhar, ela segue para o resumo.
- **Trava:** se a Maia se despedir sem ter conferido, o app segura o encerramento uma vez e manda ela conferir antes. Se ela se despedir de novo, a conversa encerra (a pessoa não fica presa).
- **Uma vez por sessão**, para não alongar a conversa. Não vale para a conversa de regras de negócio nem para a volta para completar, que já tem a lista de pontos.
- **Modelo:** Claude Opus 4.8, esforço baixo, sem raciocínio estendido, limite de 25 s (`INCFLOW_MODELO_SUPERVISOR` troca o modelo). O tempo e o custo ainda não foram medidos em produção: cada entrevista passa a mostrar, nas métricas, quantas perguntas a conferência devolveu, quanto a pessoa esperou e o custo.
- **Sem segmento:** as instruções do supervisor falam de tipos de lacuna (etapa sem dono, passagem não explicada, decisão sem critério, prazo, caminho sem fim, caso contado pela metade, contradição, pedido de quem convidou) e mandam usar só o que está na conversa (decisão 167).

## 169. Aviso na tela enquanto a Maia confere as anotações

Pedido do Rafael: durante a conferência das anotações (decisão 168), a tela da ligação mostra, entre a esfera e a legenda, uma pílula discreta, nas cores da Maia, com três pontos animados e o texto "Um momento, a Maia está revisando as anotações…" (no celular, "A Maia está revisando as anotações…", para caber em uma linha).

- **Quando aparece:** assim que o app pede a conferência ao Claude.
- **Quando some:** quando a Maia volta a falar depois do resultado. Se ela não falar em 15 s, ou se a ligação acabar, some sozinho.
- **Como:** abre e fecha com uma transição curta, sem empurrar a tela de repente. Com "reduzir movimento" ligado no sistema, sem animação. O leitor de tela ouve o aviso.

## 170. Voz da Maia no GPT-Live 1.1

A Maia usava o `gpt-live-1`. A OpenAI lançou o `gpt-live-1.1` (anúncio de 15/10/2026, segundo um agregador de lançamentos; a página de documentação da OpenAI não traz data) e o Rafael pediu a troca.

- **O que mudou:** só o identificador do modelo na abertura da sessão (`gpt-live-1.1`). O endpoint é o mesmo (`POST /v1/live/sessions`), e a documentação da OpenAI lista o 1.1 como suportado nele. A variável `INCFLOW_MODELO_VOZ` na Vercel continua trocando o modelo; se estiver preenchida com `gpt-live-1`, vale o que estiver nela.
- **Preço:** o mesmo, US$ 0,05 por minuto de sessão ativa. A página nova também cita US$ 0,02 por minuto de espera (sessão WebRTC com a inferência pausada); a Maia ainda não usa isso, e as métricas seguem com o valor ativo.
- **O que a OpenAI diz que melhorou:** transcrição mais precisa e sotaque e voz mais consistentes entre idiomas (um agregador cita também melhor desempenho em francês, alemão, hindi, espanhol do México, coreano e japonês e 13 vozes novas, sem confirmação na página da OpenAI). Nada sobre latência nem sobre mudança de eventos ou parâmetros.
- **Ressalva:** o system card, segundo o agregador, registra pioras em prompts sintéticos de conteúdo sexual, saúde mental, dependência emocional e violência gráfica, sem causa conhecida. Não afeta o uso da Maia, que conduz entrevista de trabalho.
- **O que ainda não foi testado:** uma ligação real no 1.1. Conferir na primeira entrevista: se a sessão abre, se a voz `bossa` continua valendo, a transcrição (nomes de sistemas e siglas) e o tempo de reação da Maia nas métricas. Os limites de sessões simultâneas do 1.1 e do 1 são separados.

## 171. Reprodutor da conversa com a Maia e a conversa em Markdown

O Rafael pediu para ouvir a conversa num reprodutor no estilo de uma referência da OpenAI (o GPT-Live separado em faixas), com as falas acompanhando o áudio, e para baixar a conversa em Markdown.

- **Faixas:** o reprodutor separa quem fala em duas faixas, a pessoa entrevistada (verde) e a Maia (azul), cada uma com a onda nos momentos em que ela fala. Na faixa da Maia, uma linha fina com "OUVINDO" marca os trechos em que a pessoa fala; os "aham" dela aparecem como pequenas barras. O play fica à esquerda, fora do cartão, e a agulha corre com o áudio, com o ponto no alto.
- **A onda:** antes do primeiro play, a onda é desenhada pelos tempos das falas. No primeiro play, a gravação é lida no navegador e a onda passa a mostrar o volume de verdade de cada trecho.
- **Navegação:** clicar ou arrastar nas faixas leva o áudio ao ponto. Sobre as faixas, o cursor muda e uma etiqueta mostra o tempo, quem fala e o começo da fala daquele ponto. Teclado: espaço toca e pausa; setas andam 5 s (15 s com Shift). Velocidade 1×, 1,25×, 1,5× e 2×.
- **A fala do momento:** embaixo das faixas, um bloco fixo, na largura do cartão e com altura fixa, mostra a fala que está tocando, ligado por uma seta ao ponto em que ela começou. A fala entra inteira e as palavras vão sendo destacadas conforme o áudio; se ela não couber, o bloco rola de leve para manter a linha do áudio à vista, e as bordas esmaecem quando há texto acima ou abaixo. O texto não muda de lugar enquanto toca. Uma fala curta dentro de outra que continua (um "entendi" da Maia no meio do relato da pessoa) aparece na onda, mas não troca o bloco. Antes do play, o bloco já ocupa o mesmo lugar, com o aviso para apertar o play. Com gravação, a lista de falas em texto que ficava embaixo do áudio sai (pedido do Rafael): as falas aparecem no reprodutor e a conversa inteira em texto está no Markdown. Sem gravação, a lista continua, com o botão do Markdown, e as cores dos nomes nela passam a ser as do reprodutor.
- **Várias gravações:** cada sessão de voz é uma gravação ("Parte 1", "Parte 2"…); a fala de outra parte abre a parte certa, e uma parte que termina passa para a seguinte. Entrevistas antigas, sem o início de cada sessão guardado, ficam com o tocador simples para as gravações que não dá para alinhar.
- **Markdown:** "Baixar .md" gera a conversa com o cabeçalho (tipo, processo, área, pessoa, data, duração e número de falas) e as falas na ordem, com o tempo de cada uma, sem os "aham" da Maia. A volta para fechar pontos em aberto vira uma seção, com os pontos escolhidos, e as pausas ficam marcadas.
- **Celular:** o play sobe para a linha do relógio, as faixas ficam com a largura toda e o bloco da fala ocupa a largura do cartão.

## 172. Reprodutor: cada gravação na sessão certa

Na segunda entrevista do Fábio (02/12), o reprodutor tocava o fim da conversa com as falas do começo. A conversa teve duas sessões de voz (24 min e 6 min), mas só a gravação da segunda foi guardada: a primeira sessão terminou sem pausa nem encerramento (a página fechou ou recarregou) e a gravação, que fica na memória do navegador até o fim da sessão, se perdeu. O reprodutor supunha que a primeira gravação era sempre da primeira sessão.

- **Correção:** o servidor diz de que sessão é cada gravação. Com menos gravações do que sessões, cada arquivo vai para a sessão de duração mais parecida com a dele, mantendo a ordem (a gravação do navegador sai em cerca de 130 kbps, medido nas entrevistas guardadas). Vale também para "ouvir o trecho" das regras de negócio (decisão 89).
- **Na tela:** as abas mostram o número da sessão ("Parte 2") e um aviso diz qual parte ficou sem gravação; as falas dela estão no arquivo .md.
- **Não recuperável:** o áudio dos primeiros 24 minutos dessa conversa não existe. A transcrição está inteira.
- **A perda em si** foi tratada na decisão 173.

## 173. Gravação da conversa guardada aos poucos

A gravação da ligação ficava na memória do navegador e só ia para o Storage quando a sessão terminava (pausa ou encerrar). Se a página fechava ou recarregava antes, a gravação da sessão se perdia inteira (foi o caso da decisão 172). O Rafael aprovou guardar aos poucos.

- **Durante a ligação:** a cada 10 s, o navegador envia o pedaço que acabou de gravar para o Storage do Supabase (bucket `gravacoes`, pasta da entrevista, subpasta `partes-<sessão>`). Os pedaços vão em ordem, um por vez; se a rede falha, o envio é refeito em 5 s. As URLs de envio são pedidas de 30 em 30 (5 minutos).
- **Sessão que termina bem:** o navegador envia a gravação inteira, como antes (`conversa-<sessão>.webm`), e os pedaços temporários são apagados. Só são apagados depois de a gravação inteira estar guardada.
- **Sessão que não terminou** (a página fechou): na primeira vez que alguém abre a entrevista fora da ligação, o servidor junta os pedaços na ordem em um arquivo só, guarda como a gravação da sessão e apaga os temporários. Se faltar um pedaço no meio, junta até ele.
- **Perda máxima:** os últimos segundos (o pedaço que estava sendo gravado ou enviado quando a página fechou).
- **Espaço:** o mesmo de antes (cerca de 1 MB por minuto); os pedaços são temporários.
- **Verificado:** uma gravação feita no Chromium em pedaços, juntada sem o último pedaço, toca e permite ir a qualquer ponto. O servidor foi testado com um armazenamento simulado; falta a primeira ligação real.

## 174. Maia: conferir, resumir e só então se despedir; tom de voz constante

Na segunda conversa do Fábio (02/12), a Maia se despediu e só depois foi conferir as anotações. O que aconteceu: na primeira sessão ela conferiu as anotações, fez as perguntas e o resumo, na ordem certa; a ligação caiu logo depois do "é isso mesmo?" (decisão 172). Na sessão seguinte, ela se despediu direto, e o app, que guardava a conferência só por sessão, segurou a despedida e pediu uma conferência nova. O Rafael pediu uma sequência fixa: conferir as anotações, resumir e só então se despedir.

- **Ordem fixa nas instruções:** o fim da conversa virou uma lista numerada (tópicos e lista de conferência; conferência das anotações; resumo com "é isso mesmo?"; despedida), com a regra "a despedida é sempre a última coisa": antes da conferência e do resumo confirmado, ela não agradece pela conversa, não diz que deu para entender o processo nem diz a frase de encerramento. Na volta para completar (sem conferência), a ordem é resumo e despedida. Na conversa de regras, o repasse vem antes da despedida.
- **Conferência por entrevista, não por sessão:** se a conferência já foi feita numa sessão anterior, o app não pede outra nem segura a despedida.
- **Aviso no resumo:** se ela começar o resumo final ("resumir", "resumo", "recapitular", depois de pelo menos 12 falas da pessoa) sem ter conferido, o app pede uma vez que ela pare e confira antes. A trava da despedida (decisão 168) continua como último recurso.
- **Volta depois de uma queda:** se a conversa parou no resumo, ao voltar ela pergunta se o resumo ficou certo antes de se despedir; nunca se despede logo ao voltar.
- **Tom de voz:** não havia nenhuma instrução de tom ou personalidade; só de ritmo. A energia variava de uma conversa para outra porque o modelo de voz escolhia o tom sozinho a cada sessão. Entrou a seção "Personalidade e tom": simpática, acolhedora, com sorriso na voz e energia leve e animada, igual do começo ao fim e em toda conversa, sem euforia nem elogios em excesso. A voz continua a `bossa`; o GPT-Live não tem ajuste numérico de tom ou velocidade, então a instrução é o meio de controlar.

## 175. Responsável pela criação do POP

Pedido do Rafael: o gestor ou administrador escolhe uma pessoa para criar um POP, e ela vê essa pendência no Início, como já acontece com a ligação para a Maia.

- **Onde:** no editor do POP, na coluna lateral, o cartão "Responsável pela criação", acima de "Página pública". Segue o desenho de "Quem confirma as regras": a pessoa com o avatar, o botão "Escolher pessoa" (ou "Trocar pessoa") e a lista de pessoas, com "Ninguém" para tirar a escolha.
- **Quem escolhe:** gestores e administradores. Os outros veem o responsável, sem o botão; se não há responsável, não veem o cartão.
- **Situação:** "Criação pendente até a publicação" e quem atribuiu e quando. O POP só conta como criado quando é **publicado**, com ou sem a página pública no ar; publicado, o cartão mostra "Criação concluída em (data)" e a escolha não muda mais.
- **No Início:** a pessoa responsável vê "Você é responsável por criar o POP (nome), do processo (nome)", com o botão "Abrir POP". Com mais de um, uma lista com o link de cada POP. O aviso some quando o POP é publicado ou arquivado, ou quando outra pessoa é escolhida.
- **Banco:** migração `0037_responsavel_pelo_pop.sql` (três colunas em `pops` e um índice), aplicada pelo Rafael. Antes dela, o cartão e o aviso não aparecem e o resto funciona como antes.
- **Fora desta entrega (sugestões):** avisar a pessoa por e-mail quando for escolhida; mostrar o responsável nas listas de POPs.

## 176. POP publicado mostra quem criou e quando (02/12/2026)

No POP publicado, o cartão da lateral deixa de sumir quando não há responsável. Ele passa a se chamar **Criado por** e mostra a pessoa e "Criação concluída em dd/mm/aaaa às hh:mm" (horário de Brasília), sem botão de troca.

- **Quem criou:** o responsável pela criação (decisão 175); sem ele, quem abriu o POP (`criado_por_id`); sem isso, quem publicou a primeira versão.
- **Quando:** a **primeira** publicação (`pop_versoes`), e não `pops.publicado_em`, que muda a cada nova versão.
- O dado vem junto do GET `/api/pops/[id]/responsavel` (campo `criacao`).

## 177. Responsável pela validação do POP (02/12/2026)

Além de quem cria (decisão 175), o gestor ou administrador pode escolher, de forma **opcional**, quem valida o POP. Exemplo: Rafael pede ao João a criação e escolhe a Maria para validar.

- **Cartão "Responsável pela validação"** na lateral do editor, abaixo do de criação. Quem valida precisa ser outra pessoa, diferente de quem cria (a lista já tira a pessoa; o servidor recusa).
- **Aviso no Início** para a pessoa escolhida, desde a escolha: "Você é responsável por validar o POP X. A validação começa quando João concluir a criação." Quando o POP é publicado (criação concluída), o aviso muda para "O POP X está pronto para você validar." Some quando ela valida.
- **Validar:** com o POP publicado, só a pessoa escolhida vê o botão "Validar POP", com confirmação. Fica registrado quem, dia, hora e a versão validada; o cartão passa a "Validado por".
- A validação não publica nada nem muda o POP (a publicação continua sendo sempre do usuário). Uma nova versão publicada depois não apaga a validação: o cartão diz qual versão foi validada.
- Trocar a pessoa zera a validação; depois de validado, o cartão não oferece troca.
- Migração `0038_validador_do_pop.sql` (aplicada pelo Rafael). Sem ela, o cartão e o aviso não aparecem e o resto funciona.
- Rotas: PUT e POST `/api/pops/[id]/validador`, GET `/api/pops/para-validar`.

## 178. Controle de acesso por papéis, com grupos e herança (03/12/2026)

Substitui os três níveis globais (comum, gestor, administrador) por papéis dados em cada lugar, no modelo do Zenkit adaptado ao INCFlow. O guia completo está em `docs/controle-de-acesso.md`.

Definições do Rafael:
- **Quatro papéis:** Gestor, Editor, Colaborador e Leitor. O Editor publica. O Colaborador edita e publica só o POP de que é responsável.
- **Ninguém vê nada até receber acesso.** Administradores veem e gerenciam tudo.
- **Três níveis:** Organização, Área e Processo. Vale o mais específico; o processo herda da área e a área da organização, e a exceção pode ser para mais ou para menos.
- **O papel individual vence o do grupo** (no mesmo nível); entre grupos, vale o maior.
- **Grupos**, com o grupo padrão "Todas as pessoas" (todo mundo, sem lista), que não dá acesso a nada até ser incluído em algum lugar.
- **Acesso restrito** em área e processo: só quem está na lista, sem herdar de cima.
- **Papel como pacote de capacidades:** o servidor confere a capacidade, não o nome do papel.
- **Toda conferência no servidor:** uma tabela única com a regra de cada rota de API (`lib/server/guarda.ts`), aplicada no porteiro antes de qualquer rota. Rota sem regra é recusada.
- **Telas:** "Pessoas e acessos" vira **Controle de acesso** (Pessoas, Grupos, Papéis e Histórico), e Organização, Área e Processo ganham o botão **Acessos**.

Decisões minhas, para o Rafael rever:
- Sem acesso, a resposta é 404; com acesso e sem a capacidade, 403 com o motivo.
- Responsável, validador e quem confirma regras precisam ter acesso ao processo. A pessoa convidada para a Maia não precisa.
- Só administradores criam e excluem organizações.
- Na virada, quem é gestor vira Gestor de todas as organizações; quem é comum fica sem acesso até receber (a migração traz um bloco opcional que dá Leitor a todos).
- Antes da migração 0039, nada muda. `INCFLOW_ACESSOS=desligado` volta ao modo antigo numa emergência.

Limites conhecidos e o que falta: ver "Limites conhecidos" no guia.

## 179. Acesso padrão, POP como quarto nível e acesso que nasce da atribuição (03/12/2026)

Continuação da decisão 178, depois de ver o controle em produção. O princípio do Rafael: o acesso nasce padrão em cima, e os níveis de baixo têm controle específico. Guia em `docs/controle-de-acesso.md`.

Definições do Rafael:
- **Acesso padrão da INC:** Leitor na organização.
- **Conversas de outras pessoas com a Maia:** só Gestor e Editor abrem.
- **Responsável por criar um POP, sem outro acesso:** vê o POP dele e a descrição e o fluxograma do processo, para ter contexto.

O que foi feito, na ordem combinada:
1. **Acesso padrão visível:** campo no topo do popup Acessos (Nenhum, Leitor ou Editor). É o papel do grupo "Todas as pessoas", mostrado à parte da lista; nos níveis de baixo aparece o herdado.
2. **Acesso que nasce da atribuição:** escolher o responsável pela criação, quem valida ou quem confirma as regras já dá o acesso necessário, e ele sai junto com a atribuição. Deixa de valer a exigência de dar acesso antes (decisão 178).
3. **POP como quarto nível:** o POP herda do processo, aceita exceção para mais ou para menos e pode ter acesso restrito. Popup Acessos dentro do POP.
4. **Dentro do processo, controle por capacidade:** nova capacidade "Ver as conversas de outras pessoas com a Maia". Sem lista de acessos por aba.
5. **Por que esta pessoa tem acesso:** em Controle de acesso, cada pessoa tem a lista do que dá acesso a ela, com a origem.

Consequência: **Colaborador e Leitor ficaram iguais**, porque agora qualquer pessoa edita o POP de que é responsável. Resolvido na decisão 180.

Migração `0040_acesso_no_pop_e_padrao.sql` (aplicada pelo Rafael): o POP como recurso de acesso, o acesso restrito do POP e o padrão Leitor nas organizações. Sem ela, os itens 2, 4 e 5 já valem.

## 180. Colaborador: valida, confirma, propõe e cria; o escolhido vence (03/12/2026)

Resolve a pendência da decisão 179 (Colaborador e Leitor tinham ficado iguais), com a ideia do Rafael: o Leitor só lê, e o Colaborador colabora com o processo e com o POP.

- **Colaborador** passa a: validar POPs, propor e confirmar regras de negócio, e criar POPs, editando e publicando só os que criou ou recebeu. Editor e Gestor fazem tudo isso também.
- **O escolhido vence; sem escolhido, vale o papel.** Se há alguém escolhido para validar o POP ou para confirmar as regras do processo, só essa pessoa faz (como antes). Sem ninguém escolhido, faz quem tem a capacidade no papel. Antes, sem escolhido, só administradores confirmavam regras e ninguém validava.
- **Quem criou o POP não valida o próprio POP.**
- **Propor regra:** havendo outra pessoa escolhida para confirmar, a regra de quem propõe entra em "Para revisar", com o nome de quem propôs.
- Quem valida pelo papel fica registrado como o validador do POP.
- Os avisos do Início continuam indo só para a pessoa escolhida e para os administradores.

Sem migração: usa as colunas que já existem.

## 181. Seletor com busca, abas Pessoas e Grupos, e um padrão só de cantos (03/12/2026)

Três ajustes de desenho pedidos pelo Rafael, mais a tabela de papéis à mão.

- **Seletor com busca** (`components/SeletorDePessoa.tsx`): todo campo que escolhe uma pessoa deixou de ser uma lista corrida. A pessoa digita o nome ou o e-mail (sem depender de acento) e escolhe na lista, com avatar, nome e e-mail. Setas percorrem, Enter escolhe, Esc fecha. Vale no popup Acessos, no responsável pela criação do POP, em quem valida o POP e em quem confirma as regras. O convite para conversas e a edição de grupo já tinham busca.
- **Abas Pessoas e Grupos:** onde dá para escolher os dois (o popup Acessos), o seletor tem duas abas, cada uma com ícone e contagem. Onde só cabe pessoa, o seletor mostra só a busca. As abas da tela Controle de acesso ganharam os mesmos ícones. Os ícones das abas usam traço mais fino (1,4) que o dos botões (1,65).
- **"Pessoas", não "Usuários":** a aba se chama Pessoas porque é o termo da plataforma inteira ("Cadastrar pessoa", "Pessoa ou grupo") e porque "Usuário" já é o nome de um nível (Usuário ou Administrador). Usar a mesma palavra para as duas coisas confundiria.
- **Cantos:** eram 11 raios diferentes entre 6 e 16 px (o mais comum, 15 px). Agora são três, em variáveis no `:root` de `app/globals.css`: `--canto` (6 px: campos, botões, cartões, listas), `--canto-p` (4 px: o que fica dentro deles) e `--canto-g` (8 px: diálogos, menus e painéis flutuantes). A referência foi o cartão de contato do Teams (4 px em botões de 32 px); 6 px nos controles de 44 px do INCFlow dá a mesma proporção. Pílulas, avatares e interruptores seguem redondos, e os detalhes miúdos (barras e marcas de 1 a 4 px) ficaram como estavam. Para mudar o padrão, basta trocar as três variáveis.
- **Fora do padrão de cantos, de propósito:** as formas do fluxograma e o PDF do POP, que são conteúdo e documento, não interface.
- **Tabela de papéis** (`components/acesso/TabelaDePapeis.tsx`): a mesma tabela da aba Papéis abre também no popup Acessos, pelo link "Ver o que cada papel pode", ao lado de onde o papel é escolhido.

Sem migração.

## 182. Correção: endereço fixo vence o com parâmetro na tabela de regras (03/12/2026)

**O que aconteceu.** A lista de pessoas para escolher o responsável pela criação, quem valida o POP e quem confirma as regras vinha vazia para todos, inclusive administradores, desde que o controle por papéis foi ligado (migração 0039). O convite para conversas com a Maia usa a mesma lista e também falhava.

**Causa.** Na tabela de `lib/server/guarda.ts`, o porteiro testava os padrões na ordem em que foram escritos. `pessoas/[id]` vinha antes de `pessoas/convidaveis`, então "convidaveis" era lido como um id; como `pessoas/[id]` não tem regra para GET, a rota era recusada. O mesmo acontecia com `regras/pendentes` (lida como `regras/[id]`), que alimenta o selo do menu e os avisos de regras para revisar: eles ficaram calados no mesmo período.

**Correção.**
- O porteiro passa a ordenar os padrões: em cada parte do endereço, o trecho fixo vence o parâmetro. A ordem da tabela deixa de importar.
- `scripts/conferir-regras-de-acesso.mjs` passa a acusar qualquer rota que caia na regra de outra.
- O teste de ponta a ponta do porteiro agora chama as duas rotas esperando sucesso. Antes ele só conferia a recusa para quem não tinha papel, e a recusa vinha, só que pelo motivo errado.
- **Lista que não carrega mostra o erro.** Os três cartões engoliam a falha e mostravam só "Ninguém", que parece lista vazia. Agora aparece "Não foi possível carregar as pessoas. Cancele e tente de novo.", e reabrir tenta de novo.

Sem migração.

## 183. Varredura das regras de acesso: o que foi corrigido (03/12/2026)

Depois do defeito da decisão 182, o Rafael pediu uma varredura. Foram três leituras independentes do código (rotas livres e listas; rotas com id e sub-recursos; lógica central), e cada achado foi conferido antes de corrigir.

**Mudanças de regra**
- **O acesso padrão é um piso.** Antes, definir o acesso padrão num nível mais específico rebaixava todo mundo ali, inclusive quem herdava Gestor de cima: mudar o padrão de uma área para Editor tirava do próprio Gestor a gestão dela, e só um administrador desfazia. Agora o padrão vale só para quem não herda um papel maior; um papel dado à própria pessoa naquele lugar continua vencendo. Papel de grupo comum num nível mais específico segue valendo como antes.
- **Quem escreve o POP não valida, também quando é escolhido.** A regra só era conferida quando ninguém estava escolhido. E "quem escreve" passou a ser a pessoa responsável pela criação ou, sem responsável, quem criou o POP: o gestor que abre o POP e passa a criação para outra pessoa pode validar.

**Vazamentos fechados**
- **Copiar um processo** levava junto os POPs restritos que quem copia não vê. A cópia agora leva só os POPs à vista.
- **Telas dos passos do POP:** o conteúdo aceitava qualquer endereço de arquivo, e o servidor assinava o endereço ao abrir o POP. Agora cada tela nova precisa ser do próprio POP ou de uma gravação que a pessoa vê.
- **Transcrição de áudio avulso** aceitava qualquer arquivo do cliente, inclusive as conversas com a Maia. Agora só a pasta dos áudios enviados para transcrever.
- **Aba de regras:** listava o nome de todos os POPs do processo, inclusive os restritos, e deixava ligar uma regra a um POP que a pessoa não vê.
- **Perfil:** a lista de áreas para escolher trazia todas, inclusive as restritas. Agora só as que a pessoa vê.
- **Fluxograma com IA sem processo:** quem não é administrador criava um desenho solto que só administradores abriam. Agora é recusado, como já era ao criar um fluxograma em branco.

**Bloqueio indevido**
- **Melhorar com IA no perfil** era recusado para Leitor e para quem não tinha papel. O texto do próprio perfil é de qualquer pessoa.

**Robustez**
- Criar ou mover área, processo e POP faz a conferência seguinte ler do banco, em vez de esperar os 5 segundos (o item novo podia sumir da lista de quem criou).
- Pedir ids que não existem não força mais uma releitura completa da estrutura a cada pedido (no máximo uma por segundo).
- As concessões dos grupos são lidas de mil em mil (o banco corta respostas maiores).
- Um "%" solto no endereço responde "não encontrado", não erro interno.

**Não mudou, e por quê** (está em "Limites conhecidos" do guia): o áudio da regra entrega a gravação inteira da sessão; um Gestor consegue rebaixar o próprio acesso; a edição de conteúdo arquivado é bloqueada só na tela.

O teste de ponta a ponta do porteiro ganhou esses casos.

Sem migração.

## 184. Toda conferência de acesso fica no servidor (03/12/2026)

Princípio, registrado a pedido do Rafael para orientar o que vier depois: **quem decide o que cada pessoa pode ver e fazer é o servidor. A tela só esconde o que a pessoa não pode, por conveniência.** Nada que a tela deixe de mostrar é proteção.

**Como está feito**
- **Na entrada:** antes de qualquer rota da API, `proxy.ts` confere a regra da rota na tabela única de `lib/server/guarda.ts`. Rota sem regra é recusada, até para administrador. Na tabela, o endereço fixo vence o com parâmetro (decisão 182).
- **O que vem no pedido:** quando o pedido aponta para outro lugar (o processo de destino ao mover um POP, a área ao criar um processo, a gravação de onde vem uma tela), a própria rota confere o acesso nesse lugar com `exigirEm` (`lib/server/sessao.ts`).
- **Listas:** organizações, áreas, processos, POPs e conversas saem do servidor já filtradas pelo que a pessoa vê (`meuAcesso().visivel` e `pode`). Sem acesso, a resposta é "não encontrado", como se o item não existisse; vendo mas sem a capacidade, "sem acesso".
- **Papel e herança:** calculados no servidor a partir do banco (`lib/server/acesso.ts`), com cache de 5 segundos, zerado a cada mudança de acesso ou de estrutura.

**Exceções que existem de propósito**
- Páginas públicas de POP e processo (`/api/publico/*`) abrem sem login: mostram só a versão publicada, e só com o link público ligado.
- `INCFLOW_ACESSOS=desligado` na Vercel volta ao modo antigo (Usuário e Administrador, sem papéis). Hoje não está ligada; é uma saída de emergência.

**Regras para o que for construído**
- Rota nova entra na tabela de `guarda.ts` antes de ir ao ar; `node scripts/conferir-regras-de-acesso.mjs` acusa rota sem regra, ou capturada pela regra de outra.
- Todo id que chega no corpo ou no endereço, além do recurso principal, é conferido na rota.
- Lista nova sai filtrada no servidor, nunca na tela.
- Cada mudança de regra ganha um caso no teste de ponta a ponta do porteiro (servidor de verdade com banco de mentira).

**Para depois** (também em "Em aberto")
- Recusar no servidor a edição de conteúdo de POP e processo arquivados. Hoje só a tela bloqueia, para quem já tem papel de edição.
- Decidir quem ouve o áudio das regras de negócio: hoje quem vê as regras recebe a gravação inteira da sessão. A recomendação é limitar a quem confirma as regras ou vê as conversas.
- Modo só de leitura no editor do fluxograma e na tela da gravação: hoje quem só lê mexe na tela, mas o servidor não salva.

## 185. O Histórico de acessos sai por enquanto (03/12/2026)

O Rafael pediu para tirar a aba Histórico de Controle de acesso e apagar o que ela guardou no banco. Os acessos ainda estão sendo testados, e o histórico gravado nesse período (testes, grupos montados e desfeitos) não serve de registro.

- **Na plataforma:** sai a aba Histórico, a rota `/api/acessos/eventos` e a gravação de cada mudança (dar, mudar ou tirar um papel, restringir, criar, alterar e excluir grupo). O resto do controle de acesso não muda.
- **No banco:** a migração `0041_remove_historico_de_acessos.sql` apaga a tabela `acesso_eventos` com tudo o que ela guardou. Não mexe em acessos, grupos nem pessoas. Aplicada pelo Rafael no SQL Editor do Supabase.
- **Ordem:** o código novo não usa a tabela, então tanto faz publicar antes ou depois da migração.

**Para depois** (também em "Em aberto"): **voltar com o histórico quando os acessos estiverem validados.** Ele volta com uma tabela nova e com o que a varredura da decisão 183 apontou: gravar também o Gestor que entra na lista ao restringir, registrar os nomes de quem sai de um grupo (não só a quantidade) e não perder o registro em silêncio se a gravação falhar.

## 186. Migração do banco para o PostgreSQL no Coolify: como e quando (03/12/2026)

O Rafael decidiu migrar o banco do Supabase para um PostgreSQL próprio, no Coolify, **depois**. Análise completa em `docs/migracao-banco.md`. Ficam decididos o caminho e as condições; a execução fica para depois.

**Como a aplicação fala com o banco novo**
- Um **PostgREST no Coolify**, o mesmo que o Supabase usa, ligado ao banco pelo **endereço interno** do Coolify. A aplicação não muda: troca só o endereço e a chave na Vercel. A alternativa de reescrever o acesso para SQL direto (opção B) fica descartada para esta migração.
- O **endereço externo** (`db.apps.appinc.com.br:7432`) é só para administração: scripts de conferência e configuração, migrações e a cópia dos dados. O pedido é restringir a porta aos endereços de quem administra.
- Os papéis têm os mesmos nomes do Supabase (`anon`, `authenticated`, `service_role`), mais `inc_flow_dono` (dono da estrutura e das migrações) e `inc_flow_leitura` (só leitura). As extensões ficam no esquema `extensions`. Tabelas futuras já nascem liberadas, e o PostgREST relê a estrutura sozinho depois de cada migração.
- Os arquivos continuam no Supabase até a migração para o Backblaze (`docs/migracao-storage.md`). Por isso, o código vai separar o endereço do banco do endereço dos arquivos.

**Condições para a troca** (sem elas, não migra)
1. **Servidor pronto:**
   - `scripts/configurar-banco-novo.sql` rodado pelo administrador, com superusuário.
   - Postgres 17, SSL ligado, cópia de segurança automática (de preferência com restauração para um ponto no tempo) e registro de consultas lentas.
   - PostgREST no ar.
   - `scripts/conferir-banco-novo.sql` com todos os itens "ok".
2. **Ensaio completo no banco `inc_flow_homolog`**, com uma cópia da produção:
   - Contagem de linhas e resumo dos ids de cada tabela batendo com o Supabase.
   - Testes de acesso de ponta a ponta e testes de tela passando.
   - Login por código, publicar um POP e conversar com a Maia funcionando.
   - Tempo de resposta das telas medido e aceitável.
3. **Troca com volta garantida:** janela curta sem uso (a base tem 26 MB). O Supabase fica intacto por alguns dias, e voltar é trocar as variáveis da Vercel.

**Riscos que só o ensaio responde:** a distância entre a Vercel (São Paulo) e o servidor; a compatibilidade entre a versão do PostgREST e a biblioteca do Supabase usada no código; a cópia de segurança configurada e testada no Coolify.

**Já feito:**
- Análise do banco de hoje.
- `scripts/conferir-banco-novo.sql` (só leitura, item a item) e `scripts/configurar-banco-novo.sql`, testados num Postgres local. O teste pegou e corrigiu dois problemas: funções novas abertas a quem não tem permissão, e o papel de leitura vendo zero linhas.
- Credenciais do banco novo só no `.env` (`NOVO_DB_URL` e `NOVO_DB_URL_INTERNA`).

## 187. Minhas tarefas: a tela de entrada (03/12/2026)

Pedido do Rafael: uma tela que reúne tudo o que a pessoa ainda precisa fazer, para ela não ter de procurar pela plataforma. É a primeira opção do menu lateral e a tela de entrada: a raiz, o login e o logotipo levam para ela.

**O que entra** (só o que é da pessoa, e só no que ela vê; uma tarefa por POP, na mais específica):
- **Validar POPs:** a pessoa foi escolhida para validar. Antes da publicação, aparece como "aguardando a criação", com o nome de quem cria.
- **Confirmar regras de negócio:** a mesma regra do aviso do Início. É a pessoa escolhida para confirmar; os administradores veem também os processos sem ninguém escolhido e os pedidos de ajuste.
- **Conversas com a Maia:** convites e conversas em andamento da própria pessoa, inclusive os pontos em aberto para fechar.
- **Criar POPs:** a pessoa é responsável pela criação, e o POP ainda não foi publicado.
- **Rascunhos não publicados:** POPs que a própria pessoa começou, nunca publicados e sem outra pessoa responsável.
- **Alterações não publicadas:** POPs publicados com alterações depois da última versão. O lembrete vai para quem alterou por último, para o responsável e para quem criou, desde que a pessoa possa publicar. A conta é a mesma da tela do POP.

**Organização** (ajustada pelo Rafael no mesmo dia, depois de ver um protótipo):
- **Duas visualizações**, que a pessoa alterna com "Lista" e "Quadro", sem outro texto. A escolha fica guardada no navegador.
- **Lista:** uma tabela por tipo, com as colunas POP (ou Processo), Processo, Área e Atualizado em. Nas regras e nas conversas, o nome já é o processo.
- **Quadro:** uma coluna por tipo, ocupando toda a largura da tela. Cada cartão mostra o nome, "Área › Processo" e a data. Com colunas demais para a tela, o quadro rola de lado.
- **Uma ação só:** "Abrir", nas duas visualizações. Antes eram "Validar", "Continuar", "Revisar regras", "Ligar para a Maia" e outras.
- **Menos informação:** saíram "Parou em", "Atribuído por" e o nome da organização. Fica só a etiqueta "Aguardando a criação", para ninguém tentar validar um POP que ainda não pode ser validado.
- **Sem números:** sem total, sem contagem por grupo e sem selo no menu.
- **Ordem:** os grupos põem primeiro o que outras pessoas aguardam (validar, regras, conversas, criar, rascunhos, alterações). Dentro de cada grupo, a tarefa atualizada por último vem primeiro.
- **"Atualizado em":** do POP, a última alteração; das regras, a regra para confirmar mais recente do processo; da conversa, a última atualização dela.
- **Estados:** sem tarefas, aparece "Parabéns! 🎉 Você não possui tarefas pendentes. Está tudo em dia!". Se a lista não carregar, aparece o erro com "Tentar de novo", e nunca a mensagem de tudo em dia.

**Como está feito**
- **Servidor:** `lib/server/tarefas.ts` monta a lista. A rota `GET /api/tarefas` é livre no porteiro porque só devolve as tarefas da própria pessoa, filtradas pelo que ela vê.
- **Tela:** `app/app/tarefas/page.tsx`.
- **Migração `0042_quem_alterou_o_pop.sql`:** guarda quem alterou o POP por último (`editado_por_id`, `editado_em`), gravado ao salvar o nome, a identificação ou o conteúdo. Sem ela, tudo funcionaria, e o lembrete de alterações iria só para o responsável e para quem criou.

**O Início saiu.** Minhas tarefas faz o papel do "Continue de onde parou" (decisão do Rafael). Também saíram:
- o resumo e os "Processos sem POP", que eram do Início;
- os avisos do Início, a origem destes grupos;
- as rotas `pops/para-criar` e `pops/para-validar`, que só alimentavam esses avisos.

O endereço `/app/inicio` agora leva a Minhas tarefas, para quem o tem salvo. O aviso flutuante de regras e o selo do menu continuam.

Migração 0042 aplicada e conferida no banco (03/12).

## 188. Arquivos no Backblaze B2: camada de armazenamento e cópia (03/12/2026)

Pedido do Rafael: migrar os arquivos do Supabase Storage para o Backblaze B2, com integridade e sem mudar a lógica de acesso. O plano está em `docs/migracao-storage.md` (versão 2, aprovada em 03/12).

**O que foi decidido:**
- **Mesmo caminho nos dois serviços.** O banco guarda só o caminho do arquivo, então nenhum registro muda.
- **Uma camada única** (`lib/server/armazenamento.ts`): todo o servidor fala com o armazenamento por ela. O navegador continua recebendo um endereço assinado e enviando com `PUT`; as permissões (porteiro e regras por rota) não mudam.
- **Três modos,** pela variável `ARMAZENAMENTO`: `supabase` (padrão), `s3-com-reserva` (grava no B2; lê do B2 e, se faltar, do Supabase; apaga dos dois) e `s3`. A troca é por variável na Vercel, sem parar a plataforma, e voltar é trocar a variável de volta.
- **Tudo privado.** Não há arquivo público: as páginas públicas seguem com endereços assinados pelo servidor. O bucket público do B2 fica sem uso.
- **Apagar é apagar:** no B2 (versões ligadas), a camada apaga todas as versões do arquivo.
- **Limite de 50 MB:** o endereço de envio do S3 não limita o tamanho, então o servidor confere o tamanho ao registrar o arquivo e apaga o que passar.
- **Sem criptografia extra no bucket (SSE-B2),** por decisão do Rafael.
- **O Supabase só é desativado** depois de 14 dias sem leitura na reserva, nova conferência e confirmação explícita do Rafael.

**Feito em 03/12:** camada no código (modo `supabase` por padrão, nada muda em produção), cópia completa (1.696 arquivos, 1.266.541.692 bytes) e conferência total com 100% (MD5 ou SHA-256 de cada arquivo, releitura de 141 arquivos, 3.358 vínculos do banco). Registros em `docs/migracao-storage/`.

**Achado:** o B2 responde 403, e não 404, ao pedido de um arquivo que não existe. A camada confirma a ausência pela listagem.

**Virada em 04/12 (00h03 UTC):** produção em `s3-com-reserva`, sem o teste no preview (sem usuários no momento, a pedido do Rafael). Conferida logo depois: prints e PDFs das páginas públicas servidos pelo Backblaze, idênticos aos de antes; cópia complementar sem novidades e conferência total com 100%. Começa a observação (etapa G).

**Definitivo em 04/12 (00h30 UTC):** por decisão do Rafael, sem esperar os 7 dias: nova varredura (conferência total, auditoria independente dos dados e revisão do código) sem nada que impedisse, e a produção passou para o modo `s3`, só Backblaze. O Supabase Storage fica intacto e sem uso; nada é apagado lá sem a confirmação do Rafael. O que for apagado na plataforma daqui em diante sai só do Backblaze.

**Limpeza de restos (04/12):** a pedido do Rafael, apagados só no Backblaze 13 arquivos (108,5 MB) sem nenhum vínculo no banco: 2 áudios avulsos de transcrição e 11 gravações de 6 conversas com a Maia já excluídas. Conferido antes (nenhum citado pelo banco, nenhum cadastro) e depois (nenhum restou, sem versões escondidas). O Supabase não foi tocado e segue com as cópias (1.696 arquivos).

**Por que sobravam arquivos sem vínculo (04/12), corrigido:**
- **Excluir um processo** apagava os arquivos dos POPs, das gravações e do fluxograma, mas não os das conversas com a Maia: as conversas saem junto pelo banco (cascata) e as gravações delas ficavam no armazenamento. Agora a exclusão do processo apaga também os arquivos de cada conversa.
- **Excluir uma conversa** apagava só os arquivos com o nome atual (`conversa-<número>.webm`); os do formato antigo (`conversa.webm`) ficavam. Agora apaga a pasta inteira da conversa, com as pastas de pedaços.
- **Áudio avulso para transcrever** ("Novo fluxograma") nunca era apagado. Agora sai do armazenamento quando a transcrição termina (pronta ou com erro); o texto já foi entregue.

## 189. "Melhorar com IA" com o GPT-6 Luna (04/12/2026)

Motivo: a Groq avisou que, a partir de 14/12/2026, o plano gratuito passa a ter 10 pedidos por minuto e 100 por dia por modelo, o que pode travar o "Melhorar com IA" num dia de muito uso. Pedido do Rafael: usar a API da OpenAI, que a plataforma já tem (Maia), com o GPT-6 Luna.

- **Modelo principal:** `gpt-6-luna` (OpenAI, Chat Completions), o modelo da OpenAI para tarefas curtas e de alto volume. Custa US$ 0,10 por 1M tokens de entrada e US$ 0,50 de saída: menos de US$ 0,001 por revisão. Limite inicial de 5.000 pedidos por minuto.
- **Reserva:** os modelos da Groq de antes (`openai/gpt-oss-120b` e `openai/gpt-oss-20b`). Se o Luna falhar, demorar mais de 25 s, devolver resposta fora do formato ou a chave faltar ou for recusada, a plataforma tenta a Groq.
- **Pedido:** o mesmo da decisão 30 (uma mensagem só, JSON com schema estrito, raciocínio baixo, médio nos textos longos). Para a OpenAI não vai temperatura, que os modelos de raciocínio não aceitam.
- **Chave:** a mesma `OPENAI_API_KEY` da Maia. `GROQ_API_KEY` continua, só para a reserva.
- **Na tela:** a sugestão mostra quem respondeu ("GPT-6 Luna · OpenAI" ou "GPT-OSS 120B (reserva) · Groq").
- **Código:** `lib/server/ia-texto.ts` substitui `lib/server/groq.ts`.
- **Validado em produção (04/12):** o Rafael testou o "Melhorar com IA" e a sugestão veio do GPT-6 Luna.

## 190. Acesso às regras de negócio, regra por regra (05/12/2026)

Pedido do Rafael: as regras de negócio contam onde estão os controles do processo (alçadas, limites, conferências). Quem conhece os controles sabe onde eles falham, e isso abre espaço para fraude. Os POPs já tinham acesso restrito; faltavam as regras.

**O que foi decidido:**
- **A regra só entra no controle depois de confirmada.** Enquanto está em "Para revisar", ela não tem cadeado e só aparece para quem trabalha nela: quem pode confirmar, quem gerencia o processo, os administradores e quem a propôs. Antes, toda pessoa que via as regras também via as sugestões.
- **A regra confirmada nasce liberada** para quem vê as regras do processo (o Leitor continua vendo). O modelo é "tudo liberado, restringe o que for sensível".
- **Cadeado em cada regra confirmada.** Fechado, a regra aparece só para os administradores, para quem gerencia o processo (Gestor), para a pessoa escolhida para confirmar as regras e para as pessoas e os grupos escolhidos na própria regra. As pessoas escolhidas também precisam ter acesso ao processo.
- **Todas de uma vez:** o menu "Acesso", no topo da lista, restringe ou libera todas as regras confirmadas do processo.
- **Quem mexe no cadeado:** quem gerencia os acessos do processo (Gestor) e os administradores.
- **A regra restrita some por completo** para quem não pode ver: da lista, do PDF, do áudio do trecho e da edição (responde "regra não encontrada"). Só a numeração fica com um salto.
- **Regra restrita e editada continua restrita.** Liberar não apaga a lista de quem via.
- **Sem ninguém escolhido para confirmar,** quem confirma pelo papel (Colaborador, Editor) não vê nem edita a regra restrita.
- **Maia:** nada muda na conversa. Ela continua recebendo todas as regras confirmadas, inclusive as restritas, para não repetir perguntas (decisão do Rafael, para não restringir de forma precipitada). O áudio do trecho de uma regra só toca para quem vê a regra.

**Como está feito:** migração `0043_acesso_nas_regras.sql` (coluna `restrita` nas regras e a tabela `regra_acessos`). A conferência "esta pessoa vê esta regra" fica num lugar só, em `lib/server/regras.ts` (`visaoDe`), usada pela aba, pelo PDF, pelo áudio e pela edição. Rotas novas no porteiro: `regras/[id]/acesso` e `processos/[id]/regras/acesso`, com a capacidade "Gerenciar acessos". Sem a migração aplicada, o cadeado não aparece e as regras confirmadas seguem liberadas.

**Testes:** 41 conferências no servidor (cada pessoa tentando ver, ouvir, baixar, editar e restringir), 21 na tela e os 207 testes de acesso que já existiam.

Migração 0043 aplicada pelo Rafael e conferida no banco em 07/12 (coluna `restrita`, tabela `regra_acessos` com os índices e RLS ligado). Código em produção no mesmo dia. As 23 regras confirmadas começaram liberadas.

## 191. Carteiro fora do ar: o código vai para o log do servidor (07/12/2026)

O carteiro do código de login ficou fora do ar e respondeu 503: ninguém recebia o código e ninguém entrava.

**De onde vem o código:** do nosso servidor (`lib/server/login.ts`). Ele gera os 6 dígitos, guarda só o hash no banco e controla a validade (10 minutos), as tentativas (5) e o uso único. O carteiro só recebe o e-mail, o nome e o código e entrega a mensagem; não gera, não valida e não guarda nada. Por isso a queda dele não afeta a validação: só a entrega.

**O que muda:** quando o envio falha, o código continua valendo e aparece no log do servidor, com o e-mail da pessoa (`[login] falha ao enviar o código: ... Código de <e-mail>: <código>`). A tela vai para a etapa do código e avisa: "Não foi possível enviar o e-mail agora. Peça o código a um administrador da plataforma." Um administrador lê o log na Vercel e repassa. Antes, o código era apagado e a pessoa via só um erro.

**Só quando o envio falha:** com o e-mail funcionando, o código nunca vai para o log. Quem lê os logs da Vercel consegue entrar como a pessoa enquanto o código vale, então o código só aparece quando é preciso.

## 192. Tela do processo: cabeçalho, menu de ações e lista de POPs (07/12/2026)

Ajuste de design pedido pelo Rafael, a partir de imagens de referência (prévia em HTML antes de aplicar).

- **Cabeçalho:** as ações ficam à direita, na linha dos selos e alinhadas pelo meio com eles (ajuste do Rafael no mesmo dia; o nome continua ocupando a largura toda em cima, decisão 149). À vista, só "Ver prévia" e "Publicar" (botão principal, ícone de envio). Acessos, Mover ou copiar e Arquivar (em vermelho, separado) vão para o menu de três pontos ("Mais ações").
- **Botões:** cantos de 8 px em toda a plataforma (antes 6 px, decisão 181).
- **Aba POPs:** título, Novo POP, filtros e busca sobre o fundo da página; a lista num cartão só dela. Em cada POP, o download vira só o ícone, "Abrir POP" vira "Abrir" e "Continuar edição" vira botão secundário com o lápis. O rodapé "Mostrando X de Y" só aparece quando a busca reduz a lista.

## 193. Abas do processo: ícones no lugar dos números (07/12/2026)

Pedido do Rafael: os números saem das abas do processo, porque já aparecem dentro de cada aba. No lugar, um ícone fino e discreto ao lado do nome (Visão geral, POPs, Arquivos, Entrevistas, Regras de negócio e Versões), em cinza, na cor da aba quando ela está aberta ou com o mouse em cima.

O aviso que o número carregava continua, como um ponto pequeno: laranja em Arquivos quando há arquivo vencido ou perto de vencer, rosa em Regras de negócio quando há regra para revisar. O ponto tem descrição para leitor de tela e para o mouse.

## 194. Tela do POP: o mesmo cabeçalho e as mesmas abas do processo (07/12/2026)

Pedido do Rafael: levar para o POP os ajustes das decisões 192 e 193.

- **Cabeçalho:** as ações ficam à direita, na linha dos selos. À vista: "Pausar e sair" (só no rascunho), "Ver prévia", "Publicar" (botão principal, ícone de envio) e o PDF, agora só o ícone de download, como na lista de POPs do processo. Acessos, Mover ou copiar e Arquivar (em vermelho, separado) vão para o menu de três pontos. Quem só lê vê a prévia e o PDF, sem o menu.
- **Abas:** sem os números (Gravações, Arquivos e Versões); o ícone de cada aba fica mais fino, igual ao do processo. Em Arquivos, o ponto laranja avisa de arquivo vencido ou perto de vencer.
- **Celular:** as ações do cabeçalho quebram linha em vez de empurrar a página para o lado (vale também para o processo).

## 195. Janela de publicar e trilha de navegação no padrão novo (07/12/2026)

Pedido do Rafael, a partir de imagens de referência, para todas as telas.

- **Publicar nova versão** (POP e processo): título, "Informe o que mudou antes de publicar." e a versão atual no topo; rodapé com "Nova versão 2.1.1 → 3.0.0", Cancelar e "Publicar versão". Topo e rodapé ficam fixos, só o meio rola. As opções ficam uma embaixo da outra, em primeira pessoa, com o que continua igual e um exemplo: "Corrigi um erro", "Adicionei um detalhe" e "Mudei o processo" (no POP, "Mudei o procedimento"). Na mudança aparece o aviso "Avise as pessoas envolvidas sobre a mudança." (no POP, "Avise quem executa o POP sobre a mudança."). No histórico, os nomes continuam Correção, Ajuste e Mudança. A primeira publicação usa a mesma janela, com a versão 1.0.0 no rodapé.
- **Trilha de navegação:** um componente só (`components/Trilha.tsx`) em todas as telas que tinham caminho (organização, área, processo, POP, versões, gravação, entrevista, Painel da Maia, perfil e controle de acesso). Cada nível tem ícone, o tipo em letra pequena (Organização, Área, Processo, POP…) e o nome. Onde a pessoa está fica em índigo, com "Você está aqui", e não é link. Uma linha fina embaixo separa a trilha da página. No celular aparecem só o nível de cima e o atual; o botão de voltar (decisão 143) continua ao lado. A organização ganhou a trilha e o botão de voltar no lugar do link "Organizações".
- **Termo:** a trilha diz "Organização", como o menu lateral, e não "Empresa" como na imagem, para não usar dois nomes para a mesma coisa.

## 196. Trilha mais limpa (07/12/2026)

Ajuste do Rafael na trilha da decisão 195: saem os ícones de cada nível e o "Você está aqui". Onde a pessoa está continua em destaque, agora com o nome em preto mais forte e em negrito (antes, índigo); os níveis de cima ficam em cinza. O leitor de tela segue sabendo qual é a página atual (aria-current).

## 197. Skill "UI UX Pro Max" no projeto (07/12/2026)

A pedido do Rafael, a skill UI UX Pro Max (github.com/nextlevelbuilder/ui-ux-pro-max-skill, licença MIT) fica em `.claude/skills/ui-ux-pro-max`, para o Claude usar nas sessões deste repositório. É uma busca local em planilhas de referência de UI/UX (estilos, cores, tipografia, acessibilidade, navegação, formulários), em Python sem dependências: não acessa a internet nem instala nada. O conteúdo foi lido antes de entrar; os testes da skill ficaram de fora. A origem e o commit estão em `ORIGEM.txt`.

**Prioridade:** ela é uma referência genérica. A diretriz de UX da plataforma (skill `diretriz-produto-ux`), o design system do INCFlow e as decisões registradas aqui valem mais; a skill serve para consulta e para conferir acessibilidade e boas práticas.

## 198. Skill "UX Writing" no projeto (07/12/2026)

A pedido do Rafael, a skill UX Writing (github.com/content-designer/ux-writing-skill, licença MIT) fica em `.claude/skills/ux-writing`. São só textos de referência para escrever a interface: botões, mensagens de erro, estados vazios, formulários, tom de voz e acessibilidade, com modelos e exemplos de antes e depois. Não tem scripts. O conteúdo foi lido antes de entrar; ficaram de fora o guia de instalação do Figma, os vídeos e o site. A origem e o commit estão em `ORIGEM.txt`.

**Prioridade:** a skill é em inglês e genérica. Os textos do INCFlow continuam em português do Brasil, com os termos e o tom da diretriz de UX da plataforma (skill `diretriz-produto-ux`) e das decisões registradas aqui, que valem mais.

## 199. Aba "Regras do processo" e o quadro das regras confirmadas (07/12/2026)

Aprovado pelo Rafael a partir de um teste em HTML, só para este quadro (as outras telas, inclusive a janela "Quem vê esta regra", ficam como estão).

- **Nome da aba:** "Regras de negócio" passa a "Regras do processo", o mesmo nome do quadro. "Regra de negócio" continua sendo um dos três tipos.
- **Cabeçalho:** título e contagem à esquerda; à direita, "Nova regra" (ou "Propor regra") como botão principal, "Baixar PDF" no mesmo estilo de antes e o menu de três pontos. Os filtros por tipo ficam numa linha só, embaixo; o tipo sem regras aparece mais claro.
- **Acesso de todas:** o botão "Acesso" sai; "Restringir todas" e "Liberar todas" vão para o menu de três pontos, sob "Acesso às regras".
- **Cadeado uma vez só:** a regra restrita mostra o selo "Restrita", que abre "Quem vê esta regra" (é lá que se libera); a liberada mostra só o cadeado aberto, que restringe e abre a mesma janela. Sai o "Acesso restrito" repetido na linha de detalhes.
- **Uma linha de detalhes:** sai o nome do tipo (está no código RN/RC/DF, com o nome completo ao passar o mouse e para o leitor de tela, e no filtro). Ficam de onde veio ("Da entrevista com…" ou "Adicionada por…"), "Aplica-se ao POP…" quando for o caso e a confirmação, em cinza, com o visto verde.
- **Menu da regra** com ícones: Editar e, separado e em vermelho, Arquivar regra. Filtro sem regras: "Nenhuma regra de definição. Escolha outro tipo no filtro ou adicione uma regra."

## 200. Janela "Quem vê esta regra" sem o aviso do rodapé (07/12/2026)

A pedido do Rafael, sai o aviso "Sempre veem: administradores, quem gerencia o processo e [quem confirma]… As pessoas escolhidas também precisam ter acesso a este processo." da janela do cadeado (decisão 190). O resto da janela fica como estava.

## 201. Aviso de "Restringir todas" mais curto (07/12/2026)

A pedido do Rafael, a confirmação de "Restringir todas as regras?" vira só um aviso, sem explicar quem continua vendo: "Todas as regras confirmadas deste processo ficam com acesso restrito."

## 202. Som de teclado enquanto a Maia consulta (07/12/2026)

Pedido do Rafael: um som de digitação, de fundo, sempre que a Maia consulta algo durante a entrevista, nas duas finalidades (mapeamento e regras de negócio).

**O que conta como consulta (levantado no código antes de mudar):** a Maia (GPT-Live) não tem ferramentas com nome. São duas esperas:
- **Consulta comum** ("deixa eu ver aqui"), nas duas finalidades: começa no evento `session.delegation.created` da sessão de voz; o app pergunta ao Claude (`/api/entrevistas/[id]/consulta`, só conhecimento geral) e devolve a resposta (decisão 44).
- **Conferência das anotações**, só no mapeamento (decisão 168): começa quando o app dispara a conferência (`/api/entrevistas/[id]/supervisao`). Ela não tem evento próprio da OpenAI: o app a dispara ao reconhecer a frase dela, ou junto com a consulta aberta nesse momento.
As regras confirmadas, na entrevista de regras, vão nas instruções da sessão (não são consulta).

**Como funciona** (`lib/entrevista/som-de-consulta.ts`, ligado em `lib/entrevista/motor.ts`):
- O som (`public/sons/digitando.mp3`, 10 s, do Pixabay, enviado pelo Rafael) toca em repetição pelo mesmo AudioContext da ligação, a 16% do volume, só na caixa de som: não entra na gravação da conversa.
- Liga quando a consulta começa (pelo evento, não pela frase) e sai com fade de 200 ms quando a resposta chega ou quando ela começa uma fala nova. O resto da frase que ela dizia quando a consulta começou ("deixa eu ver aqui") não desliga o som.
- Duas consultas juntas ou seguidas mantêm o mesmo som: não reinicia nem toca em dobro (uma segunda consulta durante o fade traz o volume de volta).
- Limite de segurança: para sozinho depois de 15 s e só volta numa consulta nova. Ao encerrar ou pausar, para na hora.
- Se o arquivo não carregar, o navegador bloquear o áudio ou não houver AudioContext, fica em silêncio e a conversa segue igual, sem erro na tela.
- O arquivo é baixado uma vez, no início da ligação. O porteiro (decisão 50) passa a deixar abrir arquivos `.mp3` da pasta pública, como já fazia com imagens e fontes.

**Testado:** 28 conferências no motor com um AudioContext simulado (consulta comum, duas ao mesmo tempo, seguidas, fala nova dela, conferência com e sem a consulta junto, limite, falha da consulta, limite de consultas da sessão, encerrar, arquivo que não carrega, áudio bloqueado, sem AudioContext) e 8 no Chromium com o arquivo real (carrega, toca baixo, fade, limite, silêncio sem erro). Os testes antigos da conferência e da gravação em pedaços seguem passando.

**Atenção:** o som sai pela caixa de som e o microfone pode captá-lo; o cancelamento de eco do navegador e o volume baixo devem bastar, mas vale conferir numa entrevista real se a Maia não reage ao barulho.

## 203. Som da consulta mais alto: 70% (07/12/2026)

A pedido do Rafael, o som de teclado da decisão 202 sobe de 16% para 70% do volume do arquivo. No teste no navegador, o nível do som ficou cerca de quatro vezes maior que antes e ainda bem abaixo do volume cheio. O fade, a repetição e o limite de 15 s continuam iguais. Vale conferir numa entrevista real se o microfone não capta o som a ponto de a Maia reagir.

## 204. Som da consulta: o que ela diz logo no começo não desliga (07/12/2026)

O Rafael testou e o som começou e parou na hora. Na entrevista de 07/12 às 19:15, logo depois de a consulta começar, a Maia disse "Claro, rapidinho."; o app tratou essa frase como "ela voltou a falar" e desligou o som, e a resposta só chegou 3,4 s depois. Agora, nos primeiros 2,5 s da consulta, o que ela diz não desliga o som; ele sai quando a resposta chega ou quando ela começa uma fala nova depois disso. O teste reproduz o caso com a linha do tempo real dessa entrevista (falha na versão anterior e passa nesta).

## 205. Tela da entrevista: voltar ao processo, dúvidas editáveis e fim das perguntas para outra pessoa (07/12/2026)

A pedido do Rafael, com imagens de referência, a tela do resultado da entrevista muda em três pontos.

- **Voltar para a origem.** Acima da trilha há um link de volta: "Voltar para o processo" (padrão quando a entrevista é de um processo), "Voltar para Minhas tarefas" ou "Voltar para as conversas". Quem abre a entrevista informa de onde veio no endereço (`?de=processo`, `regras`, `tarefas` ou `conversas`), e a trilha acompanha: Organização › Área › Processo › Entrevista quando a origem é o processo. Abrir uma entrevista pela aba Entrevistas do processo não leva mais ao Laboratório na volta. De carona, a página do processo passou a aceitar o endereço com a âncora repetida (`#entrevistas#entrevistas`), que aparecia ao voltar por link para uma página aberta já com a âncora.
- **Dúvidas da Maia editáveis.** Em "Ficou em aberto", cada dúvida pode ser editada ou descartada pelo entrevistado ou por quem gerencia o processo, sem reabrir a conversa com a Maia (reabrir custa chamadas à OpenAI). O descarte pede confirmação e fica registrado no resultado (`pendencias_descartadas`: pergunta, quem, quando; as 50 últimas), e continua registrado se o resultado for gerado de novo. Rota nova `PATCH /api/entrevistas/[id]/duvidas`; se a ficha mudou enquanto a pessoa editava, nada é alterado e a tela pede para atualizar a página.
- **Sem perguntas para outra pessoa.** Saem de toda a plataforma o cartão "Para outra pessoa responder" (tela da entrevista), o cartão "Perguntas para outras pessoas" (aba Entrevistas do processo) e o atalho "Convidar alguém para responder". O convite normal para uma entrevista continua. A análise da Maia ainda separa o que a pessoa disse não saber, e isso continua guardado e entra no contexto do fluxograma; só não é mais mostrado. Nenhum dado foi apagado.

Também no visual: cantos mais arredondados nesta tela, barra de progresso das etapas confirmadas, botões Confirmar e Editar logo abaixo do nome da etapa e o botão "Arquivar entrevista" com o nome completo. Textos que ficaram diferentes da referência, de propósito: "convite de" (sem gênero) no lugar de "convidado por", e "Ele pode ser gerado a partir desta conversa quando todas as etapas estiverem confirmadas" no lugar de "é gerado assim que", porque o fluxograma não é gerado sozinho.

Ajuste no mesmo dia, a pedido do Rafael: o voltar fica só em cima, com estilo de botão; saem os botões de voltar do fim da página (resultado, gestão do administrador, abertura e conversa arquivada) e o atalho "Custos e métricas", que se acessa só pelo Painel da Maia. Na ficha, a pílula de quem faz a etapa passa para baixo do nome, logo acima de Confirmar e Editar.

## 206. Lembrete quando a Maia recebe o resultado da consulta e fica calada (08/12/2026)

Na entrevista de 08/12 às 00:26 a Maia ficou muda duas vezes (17 s e 31 s). Nas duas, o Rafael pediu uma pesquisa por cima da fala dela, ela disse só "Claro!", a consulta voltou em cerca de 3 s e foi entregue, mas ela não começou a falar até ser chamada. A consulta não falhou: quem não iniciou a fala foi o modelo de voz, e o registro não guarda o horário de cada evento para provar a causa exata. Agora, se o resultado (ou o aviso de que a consulta não deu certo) foi entregue e ninguém falou em 5 s, o app manda um lembrete para ela contar o essencial e seguir. Um lembrete por consulta; não sai se alguém já falou, se há outra consulta andando ou se a ligação acabou. A quantidade de lembretes fica guardada nas métricas da entrevista (`lembretes`). O modelo de voz em uso, `gpt-live-1.1` (na API desde 19/11/2026), é o mais recente; não há versão mais nova para trocar.

## 207. Fluxograma As Is e To Be (08/12/2026)

A pedido do Rafael, o processo passa a ter dois fluxogramas: o **As Is (Processo Atual)**, que mostra como o processo funciona hoje, e o **To Be (Processo Desejado)**, que mostra como ele deve funcionar. Antes havia um só por processo (decisão 31), e ele era sempre o As Is.

- **Na tela do processo:** dois cartões, um para cada fluxograma, cada um com a sua etiqueta colorida: índigo para o As Is e verde para o To Be. (A primeira versão tinha um cartão só, com as etiquetas trocando o desenho e "a fazer" no que faltava; o Rafael preferiu os dois cartões, sem o "a fazer".) O cartão do To Be vazio explica, com o texto do Rafael: "O To Be (Como Deveria Ser) mostra como o processo deve funcionar. Ele não é publicado. A página pública continua mostrando como é o processo atual." A mesma etiqueta aparece no editor e no diálogo de criar, para a pessoa saber em qual dos dois está mexendo.
- **Publicação:** só o As Is é publicado. A página pública, o PDF, as versões do processo e o link do fluxograma nos POPs continuam com o As Is; o To Be fica dentro do app, para quem tem acesso ao processo.
- **Criar o To Be:** "Copiar do As Is" (nasce com o mesmo desenho, para mudar só o que melhora), "Desenhar" ou "Gerar com IA". As duas formas ficam no próprio cartão, sem diálogo intermediário.
- **Tornar o As Is:** quando a melhoria for implantada, quem edita o processo usa "Tornar o As Is" no To Be. Com confirmação, o desenho do To Be entra no lugar do As Is (mesmo id, código e link, para o que já aponta para ele continuar valendo) e o To Be deixa de existir. O As Is anterior só fica guardado nas versões já publicadas do processo. Nada é publicado por essa ação: a página pública só muda quando alguém publicar o processo (a publicação nunca é automática).
- **Cópia do processo:** leva os dois fluxogramas.
- **Banco:** migração `0044_as_is_e_to_be.sql` (coluna `tipo` em `fluxogramas`, com `as_is` como padrão, e um fluxograma de cada tipo por processo). Aplicada pelo Rafael em 08/12/2026. Sem ela, tudo segue como antes, com o As Is, e criar o To Be avisa que falta a migração; depois de aplicada, o app percebe em até um minuto.
- **Código do To Be:** o As Is usa o código do processo; o To Be tem código próprio, porque o banco não aceita código repetido entre fluxogramas. (Na primeira versão o To Be tentava usar o código do processo e criar dava "Erro inesperado"; corrigido no mesmo dia.) Quando um To Be sem As Is vira o As Is, ele passa a ter o código do processo.
- **Limites conhecidos:** nas listas de processos, o aviso "sem fluxograma" some também quando o processo só tem o To Be. Ainda não há botão para descartar o To Be sem torná-lo o As Is.
- **Rotas:** `POST /api/fluxogramas` aceita `tipo` e `copiar_as_is`; `POST /api/ia/fluxograma` aceita `tipo`; nova `POST /api/processos/[id]/fluxograma/tornar-as-is` (quem edita o processo).

## 208. Excluir o fluxograma no próprio fluxograma (08/12/2026)

A pedido do Rafael, o fluxograma (As Is ou To Be) pode ser excluído. Antes não havia como: a rota existia, mas nenhuma tela a usava.

- **Onde:** no próprio fluxograma, no editor, em "Mais ações" (⋯) > "Excluir fluxograma". Só aparece para quem pode editar o processo (a rota também exige isso).
- **Quem pode:** quem tem a capacidade de editar o processo (a mesma de editar o desenho): Administrador (em qualquer processo), Gestor e Editor. Colaborador e Leitor não excluem; quem não tem acesso ao processo nem vê o fluxograma. O papel pode vir da organização, da área ou do próprio processo, direto ou por grupo. O servidor confere mesmo que a rota seja chamada direto (`DELETE /api/fluxogramas/[id]`, regra `['fluxograma', 'editar']`), e a opção some da tela para quem não pode. A regra é a mesma para As Is e To Be, publicado ou não: o publicado só ganha o aviso crítico (decisão 209).
- **Confirmação:** diz qual fluxograma é ("Excluir o fluxograma As Is (Processo Atual)?") e que o desenho não pode ser recuperado. No As Is, também avisa que a página pública continua com a versão já publicada até alguém publicar o processo de novo.
- **Depois:** o editor para de salvar e a pessoa volta para a tela do processo (ou para onde tinha vindo, como o POP). O processo fica marcado como alterado; se ele estava publicado, aparece a alteração não publicada.
- **"Processo sem fluxograma":** a pílula amarela mostra o estado real, não a exclusão. Ela aparece em cada cartão (As Is e To Be) sempre que aquele fluxograma não existe, tenha sido excluído ou nunca criado, ao lado da etiqueta colorida do cartão.
- **Página pública:** a publicação nunca muda sozinha. Excluir o As Is não tira o fluxograma da página publicada: a imagem e a página "só o fluxograma" passam a ser achadas pela própria publicação do processo, sem depender da linha do fluxograma. Elas só mudam quando alguém publicar o processo de novo (aí sem fluxograma, se nenhum novo for criado).
- **Sem arquivamento:** a exclusão é definitiva, como pedido. O desenho As Is só continua guardado nas versões já publicadas do processo.


## 209. Aviso crítico antes de excluir um fluxograma publicado (08/12/2026)

A pedido do Rafael, excluir o fluxograma que está na versão publicada do processo pede um aviso crítico, mais forte que a confirmação da decisão 208.

- **Quando aparece:** o fluxograma é o da publicação do processo (a publicação guarda o link dele). Na prática, o As Is de um processo publicado. O To Be e o As Is de um processo nunca publicado (ou criado depois da última publicação) seguem com a confirmação simples.
- **Como é:** faixa vermelha no topo, ícone de alerta, título "Este fluxograma está publicado" e a lista do que acontece: o desenho é apagado e não pode ser recuperado; o processo fica sem fluxograma no sistema; a página pública continua com a versão publicada até alguém publicar de novo e, nessa próxima publicação, fica sem fluxograma se nenhum novo for criado.
- **Para excluir:** a pessoa marca "Entendo que este fluxograma está publicado e que a exclusão não pode ser desfeita." e só então o botão "Excluir fluxograma publicado" libera. O foco começa em "Cancelar", então Enter não exclui por engano. Reabrir o aviso desmarca o "ciente".
- **Reuso:** o aviso crítico virou `confirmarCritico` em `components/Dialogos.tsx`, para outras exclusões de coisas publicadas, se o Rafael quiser.
- **Rota:** `GET /api/fluxogramas/[id]` passa a dizer `publicado` (sim ou não).


## 210. Comentários de ajuste nos passos do POP (08/12/2026)

A pedido do Rafael, quem valida o POP comenta direto num passo para pedir um ajuste a quem cria o POP (corrigir a descrição, uma informação do sistema, um link). Não é um bate-papo: quem cria não responde.

- **Quem comenta:** quem valida o POP. É a pessoa escolhida para validar ou, sem ninguém escolhido, quem pode validar pelo papel (o escolhido vence, decisão 180). Quem cria o POP não comenta o próprio POP. Vale com o POP em rascunho ou publicado.
- **Janela do comentário:** em cada passo, o botão "Comentar" abre a janela com o texto (até 1.000 caracteres). O comentário aparece no passo com quem escreveu, a data e o texto. Sem três pontinhos: só o lápis, para quem escreveu editar (enquanto não foi entendido). Quem comentou pode comentar de novo no mesmo passo.
- **"Entendi" (o like):** só quem cria o POP vê a mãozinha: a pessoa responsável pela criação ou, sem responsável, quem criou o POP. Num POP antigo, sem responsável e sem quem criou, quem pode editar o POP. Ninguém marca o próprio comentário. Ao clicar, o comentário sai do passo e fica um ícone discreto com o total; o ícone abre o que foi pedido, com quem entendeu e quando.
- **Minhas tarefas:** cada comentário que espera o "entendi" aparece para quem cria o POP no grupo "Comentários nos seus POPs", com o passo e o começo do texto. Abrir leva ao POP, direto no comentário, em destaque.
- **Quem só vê o POP:** continua sem editar. O bloqueio de edição passou do bloco inteiro para cada parte da tela, para a área de comentários do passo ficar livre para quem valida.
- **Identidade do passo:** o passo comentado ganha um `id` dentro do conteúdo do POP, dado na hora do primeiro comentário, para o comentário acompanhar o passo se ele mudar de lugar. O `id` não faz parte do documento: fica fora da comparação com a versão publicada (comentar não cria "alteração não publicada") e não muda a data de atualização do POP. Se a tela de quem edita foi aberta antes do comentário e salva sem o `id`, o servidor o devolve ao passo da mesma posição. Se o passo é excluído, o comentário perde o passo: some da tela e das tarefas.
- **Banco:** migração `0045_comentarios_do_pop.sql` (tabela `pop_comentarios`). Sem ela, o POP funciona como antes, sem os comentários.
- **Rotas:** `GET` e `POST /api/pops/[id]/comentarios`; `PATCH /api/pops/[id]/comentarios/[comentarioId]` (editar o texto ou marcar "entendi"). Quem vê o POP lê; quem comenta e quem marca é conferido no servidor.
- **Fora desta entrega:** aviso por e-mail, apagar comentário e comentar fora dos passos (objetivo, envolvidos, etapa). A imagem de referência citada pelo Rafael não chegou na mensagem; o visual seguiu a descrição.


## 211. Gestor e Administrador comentam os passos de qualquer POP (08/12/2026)

A pedido do Rafael, ajuste na decisão 210. Antes, num POP com alguém escolhido para validar, só essa pessoa comentava (a regra "o escolhido vence" da validação); Gestor e Administrador ficavam de fora em 27 dos 80 POPs ativos.

- **Agora comentam:** a pessoa escolhida para validar; sem ninguém escolhido, quem pode validar pelo papel (Colaborador e Editor); e, sempre, o Gestor do POP (pelo papel na organização, área, processo ou POP) e o Administrador.
- **Continua igual:** quem cria o POP não comenta o próprio POP, mesmo sendo Gestor ou Administrador; só quem cria marca "entendi"; cada um edita só o próprio comentário. A validação do POP não muda: o escolhido continua sendo o único que valida.
- **Como é conferido:** pela capacidade de escolher responsáveis ("atribuir"), que só o Gestor e o Administrador têm.


## 212. Tempo e frequência no POP (08/12/2026)

A pedido do Rafael, o POP guarda quanto tempo a atividade leva e de quanto em quanto tempo ela acontece, na percepção de quem executa. É uma estimativa, sem ferramenta de monitoramento.

- **Onde:** um cartão "Tempo e frequência" na coluna lateral do POP, depois dos responsáveis pela criação e pela validação (o lugar indicado pelo Rafael na imagem).
- **Tempo de execução:** um número e a unidade (minutos, horas ou dias). Aceita vírgula ("1,5 hora"), maior que zero e até 9.999.
- **Frequência:** uma lista com as mais comuns (de hora em hora, diariamente, semanalmente, quinzenalmente, mensalmente, trimestralmente, semestralmente, anualmente), "Outra (a cada…)", que abre "A cada N" com a unidade (horas, dias, semanas, meses ou anos, de 1 a 999), e "Sob demanda", para o que não tem frequência fixa. No banco, toda frequência com intervalo é guardada como "a cada N unidades", para dar para somar depois.
- **Quem informa:** quem edita o POP; salva junto com o POP, pelo salvamento automático. Quem só vê lê os valores; se nada foi informado, o cartão não aparece para quem só vê.
- **Fora do documento publicado:** tempo e frequência não entram no PDF, na página pública nem nas versões, e mudar esses campos não gera "alteração não publicada". São dados de gestão da tela do POP, não do documento. Ficam dentro do conteúdo do POP (`conteudo.tempo` e `conteudo.frequencia`), sem migração no banco.
- **Não entrou (sugestões):** o total estimado por mês (tempo × frequência), a soma por processo ou por área e mostrar os dois campos no PDF e na página pública.


## 213. Tempo do POP em dias, horas e minutos (08/12/2026)

- O tempo de execução deixa de aceitar número com vírgula (ex.: 1,5 hora), que confundia quem preenche.
- Agora são três campos inteiros, com o nome embaixo: Dias, Horas e Minutos. Preenche só o que precisar.
- Abaixo dos campos aparece o tempo por extenso (ex.: "1 hora e 50 minutos"), para a pessoa conferir.
- Só aceita dígitos. Minutos acima de 59 viram horas sozinhos (90 minutos vira 1 hora e 30 minutos).
- O formato guardado passa a ser `{ dias, horas, minutos }`. O formato antigo (`valor` + `unidade`) é convertido na leitura, sem migração.
- A frequência não mudou.

## 214. Característica da plataforma: relacional com conteúdo em JSON (08/12/2026)

- O banco é relacional, e o corpo do POP (`conteudo`, `historico`, `publicacao`) é `jsonb`. Campos novos do POP, como tempo e frequência, entram no JSON sem migração.
- Dado que precisa de relatório entre vários POPs ou processos (ex.: somar o tempo) ganha coluna própria, preenchida a partir do JSON, com migração, quando esse relatório for prioridade.
- Detalhes em `docs/banco-de-dados.md`.

## 215. Frequência em "vezes por período" (08/12/2026)

- A frequência ganha a opção "Vezes por semana, mês…": um número e um período (hora, dia, semana, mês ou ano). Ex.: "2 vezes por semana", "1 vez por mês".
- Antes só havia "a cada N" (a cada 3 dias), que não expressa "2 vezes por semana" e distorceria uma soma mensal futura.
- Formato guardado: `{ vezes, por }`, ao lado de `{ cada, unidade }` e `{ sob_demanda }`. Sem migração; os valores já salvos continuam valendo.

## 216. Tempo e frequência entram na versão do POP e no rodapé (08/12/2026)

- Revê a parte da decisão 212 que deixava o tempo e a frequência fora do documento.
- Rodapé do PDF: uma linha a mais, só com o que foi informado. Ex.: "Tempo de execução: 2 horas e 30 minutos · Frequência: 3 vezes por semana". O mesmo no rodapé do documento na tela (leitura da versão, prévia e página pública, que usam o mesmo desenho, decisão 140).
- Versões: o tempo e a frequência vão junto na versão publicada. No "Ver" de cada versão e no PDF dela aparecem os valores daquele dia.
- Mudar o tempo ou a frequência agora é uma alteração a publicar ("alterações ainda não publicadas"), como qualquer mudança no documento. A publicação continua sempre feita pelo usuário.
- POP sem tempo e sem frequência mantém a mesma impressão digital de antes: nada muda para quem não preencheu. POP publicado que já tinha tempo ou frequência passa a mostrar alterações a publicar, porque a versão publicada não os tem.
- O formato antigo do tempo (`valor` + `unidade`) é lido e convertido também no documento e na comparação.

## 217. Tempo e frequência em destaque no documento do POP (08/12/2026)

- Na linha do rodapé, o tempo e a frequência ficavam discretos demais para uma informação importante.
- Agora aparecem no topo do documento, na seção "Procedimento", na mesma linha do "Executor do processo": três colunas alinhadas com a ficha de cima, cada uma com o seu ícone no círculo laranja (pessoa, relógio, setas de repetição), o rótulo e o valor no mesmo tamanho do executor.
- Vale para o PDF e para o documento na tela (leitura da versão, prévia e página pública), no mesmo desenho (decisão 140). No celular, os três itens ficam um embaixo do outro.
- Só aparece o que foi preenchido. POP sem tempo e sem frequência fica como antes, só com o executor.
- O PDF mantém a linha no rodapé (decisão 216), útil quando as páginas são impressas soltas. Na tela, a linha do rodapé saiu: repetiria o que já está no topo.

## 218. Perguntas extras no convite da entrevista e popup novo (08/12/2026)

- Quem convida pode marcar perguntas prontas para a Maia fazer além do roteiro dela. São sete, só no mapeamento do processo ("Como o processo funciona"), nenhuma marcada por padrão:
  1. O que volta para você corrigir, e com que frequência?
  2. Onde você espera alguém? Quanto tempo, na última vez?
  3. Que planilha, anotação ou atalho você usa que não está em nenhum manual?
  4. O que acontece quando você falta ou está de férias?
  5. Quanto tempo leva o seu trabalho em um item, sem contar as esperas?
  6. Quantos itens estão parados com você agora?
  7. Se você pudesse mudar uma coisa neste processo, qual seria?
- Ficaram de fora da lista, por já estarem no roteiro da Maia: o que faz o processo começar, o que a pessoa recebe e de quem, o que faz primeiro e depois, para quem entrega e as decisões.
- Como a Maia faz: cada pergunta quando a conversa chega na parte do processo a que ela se liga, ou antes da conferência das anotações; com as palavras do processo, trocando "item" pelo nome que a pessoa dá à unidade de trabalho (o pedido, o contrato, a nota); pede o número ancorado em algo recente ("das últimas dez", "na última vez"), uma vez só; antes das perguntas sobre o trabalho da própria pessoa (tempo, parados, ausência), diz que não é avaliação dela. Não refaz as perguntas quando a pessoa volta só para fechar pontos em aberto.
- A conferência das anotações (decisão 168) cobra a pergunta marcada que não foi feita; a análise transforma em ponto em aberto a que ficou sem ser feita.
- Resultado da entrevista: dois blocos novos na ficha. "Números relatados" (retrabalho, espera, tempo de trabalho, parados agora, outro), com o valor como a pessoa disse e a que se refere, sem cálculo nem estimativa. "Melhorias sugeridas pela pessoa". Itens parados e esperas relatados como problema entram também em "Dificuldades relatadas". Planilhas e atalhos próprios vão para as ferramentas da etapa, com "(controle próprio)"; o que acontece na ausência da pessoa vai para as exceções da etapa.
- Onde fica guardado: numa linha do contexto da entrevista ("Perguntas extras de quem convidou: [id] pergunta…"), sem migração (decisão 214). Os números e as melhorias ficam dentro da ficha do resultado; resultados antigos não têm e a tela não mostra os blocos.
- Popup do convite refeito, conforme o desenho do Rafael: topo e rodapé fixos, passos numerados ("O que a Maia deve descobrir?", "Quem você quer entrevistar?", "Perguntas que a Maia deve fazer", "Algo que a Maia não pode esquecer?"), as perguntas num bloco que abre e fecha, com "Marcar todas". As finalidades aparecem no convite como "Como o processo funciona" e "Regras do processo". O campo livre continua, com até 500 caracteres.
- Na tela da entrevista ainda não atendida, as perguntas marcadas aparecem junto de "Pontos a abordar".

## 219. Perguntas extras revistas e dificuldades sempre com a etapa (08/12/2026)

- A lista de perguntas extras do convite (decisão 218) passa a ter dez, com o texto do Rafael:
  1. Quais tarefas ou entregas costumam voltar para correção? Com que frequência isso acontece?
  2. Em quais etapas do processo você precisa esperar por outras pessoas? Quanto tempo levou a última espera?
  3. Você usa alguma planilha, anotação ou atalho que não está documentado? Qual?
  4. Como as atividades são realizadas quando você está ausente, de férias ou indisponível?
  5. Quanto tempo você leva para concluir uma tarefa, desconsiderando o tempo de espera?
  6. Quantas tarefas estão aguardando sua execução ou conclusão neste momento?
  7. Se pudesse melhorar uma coisa neste processo, o que você mudaria?
  8. Existe alguma atividade que você considera desnecessária ou que poderia ser simplificada?
  9. Quais informações ou recursos costumam faltar para você realizar seu trabalho?
  10. Existe alguma etapa do processo que depende de uma única pessoa ou área para avançar? Qual?
- A Maia troca "tarefa" pelo nome que a pessoa dá à unidade de trabalho dela (o pedido, o contrato, a nota) ou, sem unidade clara, pela tarefa de que ela estiver contando. Substitui a regra do "item" da decisão 218.
- "Quais são as principais dificuldades ou obstáculos? Em quais etapas acontecem?" não é pergunta marcável: entra no roteiro. Em toda entrevista de mapeamento a Maia pergunta as dificuldades e, para cada uma, em que etapa acontece; a lista de conferência antes da despedida e a conferência das anotações cobram a etapa. Na análise, cada dificuldade começa pela etapa, quando a conversa mostra.
- Resultado: o número da pergunta 6 aparece como "Aguardando agora" (antes, "Parados agora"). As respostas das perguntas 7 e 8 vão para "Melhorias sugeridas pela pessoa"; as das perguntas 9 e 10, para "Dificuldades relatadas", quando a pessoa apontou algo.
- Convites já enviados com as perguntas antigas continuam valendo: a Maia lê a pergunta pelo identificador, com o texto novo.

## 220. Importar fluxograma do Bizagi e de BPMN, sem IA (09/12/2026)

- No diálogo "Fluxograma do processo" entra a terceira opção, "Importar arquivo": traz um desenho pronto do Bizagi (`.bpm`), em BPMN 2.0 (`.bpmn`) ou em XPDL (`.xpdl`), de até 30 MB. Não vale para o "gerar de novo com IA".
- A conversão não usa IA e roda no navegador da pessoa (`lib/importar`): o arquivo original não é enviado nem guardado; só o desenho convertido é salvo, como qualquer fluxograma. Por isso o limite de 30 MB não esbarra no limite de envio do servidor. O desenho convertido tem de caber nos 5 MB que a API aceita.
- Antes de criar, a pessoa vê a prévia do desenho, a contagem de formas e setas e os avisos do que não veio igual ao original (por exemplo, "Ficaram de fora do desenho: 2 formas do original"). A prévia usa o visualizador do draw.io dentro de um quadro isolado (sandbox), sem acesso ao INCFlow.
- O desenho entra como rascunho, editável no editor de sempre, com as formas BPMN do draw.io. Nada é publicado pela importação: publicar continua sendo ato da pessoa. A origem gravada é `manual` (sem mudança no banco).
- Arquivo com vários diagramas: cada diagrama vira uma página do mesmo fluxograma (o processo tem um fluxograma, decisão 31). As páginas saem na ordem do nome do diagrama (o arquivo não guarda ordem). Subprocesso recolhido com conteúdo também vira página.
- O que o conversor trata: Bizagi 1.x (o XPDL solto no `.bpm`) e 2.x a 4.x (um `.diag` por diagrama). Em todas as versões, pools, elementos, setas e textos são medidos a partir da página e só a raia é medida a partir do canto do seu pool; o cabeçalho do pool vai até onde começam as raias (30 nas versões antigas, 50 na 4.x); o rótulo de seta é guardado pelo canto, não pelo centro; o texto formatado solto no desenho (título, legenda) entra como texto simples. O que está dentro de um subprocesso aberto é medido a partir do canto da caixa dele. Mensagem ou associação sem uma das pontas no arquivo (o Bizagi grava assim as mensagens para um pool fechado) liga na caixa em que o traçado encosta; se não encosta em nada, entra como linha solta, com aviso dizendo quantas. Conferido em arquivos públicos das versões 1.5, 2.7, 4.0 e 4.2, um deles comparado com a figura do relatório do autor; BPMN de qualquer ferramenta, com os desvios conhecidos (pool vazio "Processo principal" e raias sem lista de elementos do Bizagi, ids inválidos ou repetidos, prefixo sem declarar, cabeçalho malformado, acento em Latin-1, condição "None" do Signavio, seta ligada a anotação, raia medida pelo canto do pool e repositório de dados com o nome só no dado, como o Bizagi 4 exporta; posição de rótulo com tudo zero, que quer dizer "sem posição", e rótulo só com o canto, sem o tamanho, que ganha o tamanho do texto, como o Bizagi 3 exporta e conferido com a tela do próprio Bizagi); cores e fontes do Bizagi, do Signavio e do padrão "BPMN in Color".
- Limites conhecidos: arquivo só com a estrutura, sem o desenho, é organizado automaticamente (decisão 222); extensões próprias de outras ferramentas ficam de fora e entram na contagem do aviso; coreografia e conversa entram como retângulo pontilhado.
- Segurança: arquivo com DOCTYPE é recusado; limites de 30 MB, 100 MB descompactados, 100 diagramas (há arquivo real com 45) e 5.000 elementos por diagrama; os textos do arquivo entram no desenho como texto, nunca como HTML; erro técnico não chega à pessoa, só mensagem em português.
- Base do conversor de BPMN para draw.io: BPMNioToDrawio (MIT), copiado e adaptado em `lib/importar/conversor.mjs`; dependências novas `bpmn-moddle` e `fflate` (MIT). Avisos em `docs/licencas-de-terceiros.md`.
- Testes: `npm run testar:importador`, com arquivos públicos do BPMN MIWG (CC BY 3.0) e do bpmn-js em `scripts/importador-exemplos` e com `.bpm` montados pelo próprio script. Nenhum arquivo de cliente entra no repositório.
- Como a biblioteca de conversão foi construída (09/12/2026, em produção): a base foi o BPMNioToDrawio, e o resto veio de testar com arquivos de várias origens, sempre trocando o que cada arquivo ensinou por uma regra geral sobre o formato (nenhuma regra cita arquivo, processo ou cliente) e rodando de novo todas as baterias. Fontes: o conjunto do BPMN MIWG (cerca de 1.000 arquivos de umas 40 ferramentas, com capturas do Bizagi), os testes do bpmn-js (378), repositórios públicos com `.bpm` do Bizagi das versões 1.5, 2.7, 3.1, 3.7, 4.0 e 4.2, e os arquivos reais enviados pelo Rafael (nenhum foi para o repositório). Resultado em 09/12: 1000 de 1010 e 364 de 378 convertem; os que não convertem são arquivos sem nenhum elemento ou quebrados.
- O que cada rodada de arquivos acrescentou, além do que está acima: ids inválidos ou repetidos, referências com prefixo, desenho sem id, acento em Latin-1; cores do padrão "BPMN in Color", do Signavio e do Bizagi; fonte em pontos (Bizagi) ou pixels (outras); grupo como moldura sem fundo; subprocesso aberto deduzido pelo desenho; condição "None" e seta ligada a anotação; mensagem ou associação sem uma das pontas (liga onde o traçado encosta, ou entra como linha solta com aviso da quantidade); conteúdo de subprocesso aberto medido pelo canto da caixa; rótulo com posição toda zerada (fica no lugar padrão) e rótulo de seta só com o canto (ganha o tamanho do texto); a conta honesta do que ficou de fora.
- Limites que a pesquisa mostrou e ficam: o draw.io só põe o texto de evento e losango em cima ou embaixo, então um rótulo arrastado para o lado no Bizagi sai embaixo; extensões de outras ferramentas (por exemplo os "milestones" do IBM BlueWorks) não entram.
- Em 09/12 a Biblioteca de formas (decisão 223) passou a valer também na importação: a caixa "Usar a biblioteca do INCFlow" no diálogo escolhe o visual do que for organizado automaticamente. A migração 0046 foi aplicada pelo Rafael e conferida só por leitura (13 fluxogramas, todos `inc`).

## 221. Editor do fluxograma na interface Fusion do draw.io (09/12/2026)

- O draw.io lançou a interface Fusion (padrão para quem instala desde a versão 32.8.0, de 01/12/2026): barra superior enxuta, ferramentas agrupadas à direita, painel lateral com as abas Página e Diagrama. O editor embutido do INCFlow já estava na versão nova (32.8.3), mas abria na interface clássica.
- O editor passa a abrir no Fusion, pelo parâmetro `ui=fusion` na URL do editor (`lib/drawio.ts`). A troca de mensagens com o editor (carregar, salvar, exportar) é a mesma.
- Voltar para a clássica é tirar o parâmetro.

## 222. Importar BPMN sem desenho: organizado automaticamente no padrão INC (09/12/2026)

- Há BPMN que chega só com a estrutura do processo, sem as posições (motores de execução e algumas ferramentas exportam assim: 9 de 34 arquivos de um repositório público, 8 no conjunto do MIWG). Antes, o importador recusava. Agora a estrutura vai para o organizador automático do INCFlow (`lib/fluxo/gerar-xml.ts`, o mesmo dos fluxogramas da IA), sem IA: raias, tarefas, decisões, eventos e setas no padrão INC.
- Vale também quando o desenho do arquivo não corresponde aos elementos do processo (exportação quebrada).
- O que entra: cada raia de último nível vira uma raia (com o nome do pool na frente quando há mais de um pool); o que não está em raia vai para uma raia com o nome do pool; tarefas de todos os tipos, subprocessos e chamadas viram caixa; gateways, início, fim, links e eventos intermediários (tempo, mensagem e os demais) com o símbolo do BPMN; setas com o nome como condição (o nome automático da ferramenta, como "Sequence Flow 2", fica de fora); mensagens entre pools tracejadas; anotação ligada a um elemento vira nota embaixo dele.
- O que não entra, com aviso dizendo quantos: o conteúdo de dentro de subprocessos (o subprocesso aparece como uma caixa), objetos e repositórios de dados, mensagens para pool sem elementos e anotações soltas. O primeiro aviso diz que o desenho foi organizado automaticamente e que as posições não são as do original.
- Os eventos intermediários e a mensagem entre pools entram só no que o organizador desenha (tipos à parte em `lib/fluxo/schema.ts`): o que a IA pode devolver não muda.
- Os textos das células do organizador passam a ser escapados também como HTML (as células usam html=1): um nome com "<b>" vindo de arquivo aparece como texto, nunca como marcação. Para os textos da IA, o resultado na tela é o mesmo.
- Testado com os 16 arquivos sem desenho que temos (Yaoqiang, IBM Process Designer, bpmn-js); 3.000 elementos levam menos de meio segundo.

## 223. Biblioteca de formas por fluxograma: a do INCFlow ou nenhuma (09/12/2026)

- Há organizações que preferem a identidade visual delas à do INCFlow. Em cada fluxograma a pessoa escolhe se usa a biblioteca do INCFlow (formas, cores e fonte do padrão INC) ou nenhuma (as formas padrão do draw.io). Não há padrão por organização: a escolha é feita em cada fluxograma. O envio de uma biblioteca própria da organização fica para depois.
- Onde se escolhe: no diálogo "Fluxograma do processo", a caixa "Usar a biblioteca do INCFlow" (já vem marcada), que vale para Desenhar, Gerar com IA e Importar arquivo; ao gerar de novo com IA, vem com a escolha que o fluxograma já tem. No editor, o botão "Biblioteca" da barra mostra as duas opções, com a atual marcada ("Biblioteca do INCFlow" / "Biblioteca padrão do draw.io"), para quem pode editar; o desenho atual não muda, e o editor recarrega.
- O que a escolha muda:
  - No editor: com a do INCFlow, o painel abre com a Biblioteca de Processos, e as formas e setas novas saem nas cores e na fonte do padrão INC; sem ela, o painel mostra só as formas do draw.io (gerais e BPMN), sem estilo, cores nem fonte do INCFlow.
  - No desenho montado automaticamente (gerado com IA, "Refazer" no editor e arquivo importado sem desenho, decisão 222): com a do INCFlow, sai no padrão INC; sem ela, nas formas BPMN padrão, em preto e branco, nas mesmas posições (`VISUAIS` em `lib/fluxo/estilos.ts`).
  - No arquivo importado com desenho, o desenho é o do original nos dois casos.
- A escolha fica gravada no fluxograma (coluna `biblioteca`, migração 0046: `inc` ou `nenhuma`; os que já existem ficam com `inc`). A cópia de processo, o To Be criado do As Is e o "tornar As Is" levam a escolha junto.
- Enquanto a migração 0046 não for aplicada, tudo segue com a biblioteca do INCFlow, e criar ou trocar para "nenhuma" avisa que falta a migração.
- Texto da opção: "Usar a biblioteca do INCFlow", com a explicação embaixo dizendo o que acontece marcada e desmarcada em cada caminho.

## 224. Importar fluxograma do Microsoft Visio (.vsdx, .vsd e .vdx) (09/12/2026)

- O importador (decisão 220) passa a aceitar arquivos do Visio. Quem desenha é o importador do próprio draw.io, que já lê o `.vsdx` (Visio 2013 em diante) e o `.vsd` (binário, até 2010) no navegador. O `.vdx` (Visio em XML, 2003 a 2010) o draw.io não lê mais; para ele, o INCFlow reescreve o arquivo como `.vsdx` (`lib/importar/visio.mjs`) e entrega ao draw.io. Sem IA, sem enviar o arquivo ao servidor do INCFlow.
- Como funciona: o INCFlow abre o draw.io (`embed.diagrams.net`, o mesmo do editor) num quadro escondido, manda o arquivo no lugar do XML (`data:application/vnd.visio;base64,…`), pede o desenho em `.drawio` e fecha o quadro (`lib/visio-drawio.ts`). Se o draw.io não responde em 60 segundos, a pessoa recebe a mensagem de erro com o caminho: salvar de novo como `.vsdx` no Visio.
- A conversão do `.vdx` é mecânica: as duas versões guardam as mesmas células e seções de cada forma, e muda só a embalagem. Sem mudar nada do que o arquivo diz: células "herdadas" do mestre levam o valor já calculado para aquela forma (sem isso, setas se juntavam num canto); a cor de fundo do texto é numerada de outro jeito e é traduzida; cores e fontes por número viram o nome. Também aceita o `.vdx` sem o namespace do Visio, como o Lucidchart exporta.
- O desenho do Visio entra com a aparência do Visio (o Visio não diz o que é tarefa, evento ou decisão), nos dois casos da biblioteca (decisão 223); a escolha da biblioteca só vale para o editor. Nenhuma publicação é automática (decisão 220).
- O diálogo mostra, antes de escolher o arquivo, a lista "Arquivos aceitos" por ferramenta (Bizagi Modeler .bpm; Microsoft Visio .vsdx, .vsd, .vdx; Lucidchart exportado como Visio, .vsdx ou .vdx; BPMN 2.0 .bpmn; XPDL .xpdl), e, depois, de onde o arquivo veio: "Arquivo de Microsoft Visio (.vsdx)", "Bizagi Modeler (.bpm)", "BPMN 2.0 (.bpmn), exportado por …". O `.vdx` mostra o aviso de que foi convertido.
- Recusas com mensagem: arquivo do Office que não é Visio (Word, Excel), `.vsdx` sem páginas (estêncil), arquivo corrompido, desenho sem formas.
- Também testado com 36 arquivos públicos do Apache POI (pasta `test-data/diagram`, só na sessão, não no repositório): os arquivos reais abrem (até 429 formas e 4 páginas); os arquivos de teste de robustez (corrompidos de propósito) recebem mensagem em português ou, quando o draw.io trava, a mensagem de erro após 60 segundos. Arquivo com extensão de Visio e conteúdo que não bate nunca fala de Bizagi.
- Testado com 15 arquivos de exemplo (5 `.vdx`, 5 `.vsd`, 5 `.vsdx`) contra o draw.io 32.8.3: todos abrem, com formas, setas, textos e cores. Os arquivos de exemplo não vão para o repositório; os testes (`npm run testar:importador`) montam arquivos sintéticos.
- Limites: 30 MB. O draw.io da internet é necessário (o editor já depende dele).

## 225. Outros formatos de fluxograma: pesquisados e deixados de lado por enquanto (09/12/2026)

- Pergunta: além de Bizagi, BPMN, XPDL e Visio (decisão 224), que outro formato de ferramenta popular vale importar? Resposta: nenhum por enquanto. O conjunto atual cobre o uso que temos, e a decisão é revisitar se surgir demanda real.
- Avaliados (pela avaliação de quem pesquisou, sem medição de mercado):
  - ARIS (Software AG), EPC em XML/AML: forte em grandes empresas, formato proprietário e pouco documentado. Segunda candidata se a demanda vier.
  - Archimate Open Exchange (XML): padrão aberto, usado por Archi (código aberto), Sparx Enterprise Architect e BiZZdesign, com especificação pública. Primeira candidata, mas o foco é arquitetura, não fluxograma.
  - Lucidchart nativo (`.lucid`): difícil de ler. O caminho que já temos é exportar como Visio (`.vsdx` ou `.vdx`), listado no popup.
  - Miro e Creately: não têm formato de arquivo prático para importar (só imagem ou PDF). Descartados.
- Pesquisa no GitHub (feita só para estudo, sem copiar código; os arquivos de exemplo ficaram fora do repositório):
  - Leitores de `.vsdx`: dave-howard/vsdx (Python, BSD), wijnberg-net/vsdx-go (Go, BSD-3), firmfooting/vsdxkit (Python), thiezn/visiopy.
  - Conversores de `.vdx` para `.vsdx`: não achamos código aberto que faça isso. olivergardiner/visio lida com `.vdx` mas não se confirmou se escreve `.vsdx`. jprtf/VSDtoVSDX-Converter converte `.vsd` e não lê `.vdx`. Aspose.Diagram faz a conversão, mas é comercial e não foi usado.
  - Arquivos de teste de Visio: Apache POI (`test-data/diagram`, 36 arquivos `.vsd`, `.vsdx`, `.vsdm`, incluindo arquivos corrompidos de propósito), licença Apache. Usados para testar o importador na sessão.
- Quando retomar: começar pelo Archimate Open Exchange, com o Archi para gerar arquivos de teste; a conferência de licença antes de qualquer reaproveitamento é obrigatória.

## 226. BPMN desenhado no Visio vira BPMN de verdade (09/12/2026)

- Muita gente desenha BPMN no Visio, com as formas BPMN do próprio Visio. Pela decisão 224 esse desenho entrava com a aparência do Visio: bonito, mas as formas não eram elementos BPMN (tarefa, decisão, evento, raia). Agora o `.vsdx` e o `.vdx` com formas BPMN viram um BPMN 2.0 com as posições do original e seguem o mesmo caminho do Bizagi (`lib/importar/visio-bpmn.mjs`): pool, raias, tarefas, decisões e eventos editáveis, setas ligadas.
- Como cada forma é reconhecida: pelo nome universal do mestre (NameU, em inglês, igual em qualquer idioma do Visio): Task, Gateway, Start/Intermediate/End Event, Sub-Process, Pool / Lane (raia), CFF Container (pool), Sequence Flow, Message Flow, Association, Data Object, Data Store, Text Annotation. O tipo de tarefa, de decisão e o gatilho do evento vêm do nome ("Start Timer Event", "Parallel Gateway") e, quando o arquivo grava, dos dados BPMN da forma. "Event" sozinho é forma de fluxograma comum e não conta.
- É BPMN quando há pelo menos duas atividades, eventos ou decisões no arquivo. Fluxograma comum do Visio continua com a aparência do Visio, sem escolha.
- As ligações vêm das conexões do Visio (a ponta colada na forma); a ponta solta vale pela forma em que encosta; sem as duas pontas, a linha entra solta e é avisada. Seta entre pools diferentes vira mensagem, que é como o BPMN liga pools. O título do pool e da raia vem da forma de dentro do contêiner, onde o Visio guarda. Forma que não é BPMN entra só com o texto; sem texto, fica de fora; as duas coisas são avisadas.
- No popup, quando o desenho é BPMN feito no Visio, a pessoa escolhe: "Como BPMN (recomendado)" ou "Com a aparência do Visio" (o caminho da decisão 224). A lista de arquivos aceitos diz "BPMN feito no Visio vira BPMN editável".
- O `.vsd` (binário) só o draw.io lê: entra sempre com a aparência do Visio.
- Conferido com um arquivo real de 20 MB do usuário (não foi para o repositório): 16 páginas, 16 pools, 52 raias, 243 tarefas, 43 decisões, 41 eventos e 348 setas, todas ligadas, sem aviso; o desenho resultante tem 360 KB (com a aparência do Visio, 1,5 MB). Testes sintéticos em `npm run testar:importador`.

## 227. Copiar POP com muitos prints: em paralelo, e o popup avisa da espera (09/12/2026)

- O que aconteceu: copiar um POP com 82 prints deixou o popup em "Copiando…" por um minuto e meio. A cópia deu certo, mas o servidor copiava um print de cada vez (cerca de 1 segundo cada), e o POP novo já aparecia na lista logo no começo, então parecia pronto antes de terminar.
- Agora os prints são copiados até 8 ao mesmo tempo, e os arquivos anexados até 6 (`lib/server/paralelo.ts`): o mesmo POP leva alguns segundos. Copiar o processo, que copia cada POP ativo, fica mais rápido do mesmo jeito.
- As rotas de copiar POP e processo podem rodar até 5 minutos (antes valia o limite padrão da Vercel), para POP e processo grandes não pararem no meio.
- Enquanto copia, o popup diz o que está acontecendo e quanto pode levar: "Copiando o POP com os prints e os arquivos. Com muitos prints, pode levar até um minuto. Não feche esta janela." (no processo: "…pode levar alguns minutos").

## 228. Identificação do POP obrigatória para publicar; "Executor do Procedimento" (09/12/2026)

- A Identificação do POP (ex.: IT_DP_003) vai no cabeçalho do documento e é como o POP é procurado. Passa a ser obrigatória para publicar: o rascunho continua salvando sem ela, mas "Publicar" leva a pessoa até o campo, com a mensagem "Preencha a identificação para publicar o POP." embaixo dele; o servidor também recusa ("Preencha a Identificação do POP antes de publicar."). O rótulo do campo diz "obrigatória para publicar".
- Quando foi feito, dos 82 POPs ativos, 7 estavam sem identificação, todos rascunhos: nenhum POP publicado ficou impedido de republicar.
- O campo "Executor do processo" passa a se chamar "Executor do Procedimento", no editor, na página pública e no PDF: o POP descreve um procedimento, não o processo inteiro.

## 229. Executor do Procedimento obrigatório; a cópia não leva identificação nem executor; bloco de Identificação reorganizado (09/12/2026)

- O Executor do Procedimento passa a ser obrigatório para publicar, como a identificação (decisão 228): "Publicar" leva até o primeiro campo que falta, com a mensagem embaixo de cada um; o servidor também recusa ("Preencha o Executor do Procedimento antes de publicar."). Quando foi feito, 4 POPs publicados estavam sem executor: continuam no ar, e para publicar de novo precisam do campo.
- Copiar o POP (sozinho ou junto com o processo) não leva a identificação nem o executor: são de cada POP, e a cópia nasce com os dois em branco, para preencher antes de publicar.
- O bloco "Identificação" do POP ficou em duas colunas alinhadas: em cima, Identificação do POP e Executor do Procedimento (com * de obrigatório; a explicação do * fica embaixo do título); embaixo, nas mesmas colunas, Código do processo e Criado em, com cadeado e fundo cinza, por serem preenchidos pelo INCFlow. Saíram do bloco a versão (continua no selo ao lado do título e na aba Versões) e o "Elaborado por" (continua no PDF).

## 230. Mover e copiar POP: Gestor ou dono do POP, com a mesma regra em todas as telas (09/12/2026)

- Antes havia três regras: a página do POP mostrava "Mover ou copiar" só para quem organiza (Gestor); a lista geral mostrava os botões para todo mundo; o servidor aceitava a cópia de qualquer pessoa que visse o POP. O responsável pela criação não ganhava nem mover nem copiar.
- Regra única (decisão do Rafael): move e copia o POP quem organiza (Gestor) e o dono do POP. Dono é a definição do POP próprio (decisão 179): o responsável pela criação, ou quem criou o POP e ainda pode criar POPs ali. Escolher o responsável dá a permissão; trocar ou remover tira.
- O destino é conferido à parte, igual nas duas ações: a pessoa precisa poder criar POPs no processo de destino (antes, mover pedia "editar" no destino).
- A regra mora num lugar só (`Acesso.moveOuCopia`, exigência `mover` no porteiro, `lib/server/guarda.ts`); a página do POP, a lista geral e o servidor usam a mesma resposta. Quem só vê o POP (Leitor, Colaborador) e o Editor que não é dono deixam de copiar.
- A lista geral de POPs mostra cada ação só para quem pode: mover ou copiar (regra acima), arquivar e restaurar (quem edita o POP), excluir definitivamente (quem organiza). Antes os botões apareciam e o servidor recusava.
- Nas janelas de escolher destino aparece só onde a pessoa pode colocar o item: em "Mover ou copiar" do POP e em "Novo POP", os processos em que ela cria POPs (e só as áreas e organizações que têm um deles); em "Mover ou copiar" do processo, as áreas que ela organiza. Sem nenhum destino, a janela explica e manda pedir o acesso a um gestor.
- Não muda: excluir definitivamente (só quem organiza), copiar o processo inteiro, e a regra de editar e publicar do POP próprio. Depois de mover, o dono continua dono.
- Limite conhecido: o responsável pela criação que não tem papel nenhum no processo não consegue copiar nem dentro do próprio processo, porque não pode criar POPs ali; basta dar a ele o papel de Colaborador no processo.

## 231. Comentários do passo se recolhem (09/12/2026)

- Um passo pode juntar vários comentários de ajuste (decisão 210) e virar uma lista comprida que atrapalha percorrer o POP. Os comentários abertos ganham uma faixa em cima, "N comentários para ajustar", que recolhe e mostra a lista (botão com `aria-expanded`, a faixa inteira é clicável, a seta gira).
- Começam abertos; com 3 ou mais no mesmo passo, começam recolhidos, e a faixa continua mostrando quantos são. O comentário aberto a partir de "Minhas tarefas" sempre aparece, e escrever um comentário novo abre a lista.
- Os comentários já entendidos continuam como antes: escondidos atrás do ícone com a contagem.

## 232. Tempo de execução e frequência obrigatórios para publicar (09/12/2026)

- O tempo de execução e a frequência do POP (decisões 212 a 215) passam a ser obrigatórios para publicar, como a identificação e o executor (decisões 228 e 229). O rascunho salva sem eles; "Publicar" leva até o primeiro campo que falta (identificação, executor, tempo, frequência, nessa ordem), com o aviso embaixo dele; o servidor também recusa.
- No cartão "Tempo e frequência", os dois rótulos ganham o * e a explicação "Os campos com * são obrigatórios para publicar."; a primeira opção da frequência passa de "Não informada" para "Escolha a frequência…". "Sob demanda" vale como frequência.
- Quando foi feito, dos 30 POPs publicados, 26 estavam sem tempo ou sem frequência: continuam no ar, e para publicar uma versão nova precisam dos dois.

## 233. Quem cria e quem valida aparecem para todo mundo que vê o POP (09/12/2026)

- Os cartões "Responsável pela criação" e "Responsável pela validação" (decisões 175 e 177) sumiam quando ninguém tinha sido escolhido, a não ser para o gestor. Quem abriu o próprio POP não via que era a criadora, nem quem valida.
- Criação: sem responsável escolhido, o cartão mostra quem abriu o POP, que é quem cria (decisão 183), com "(você)" quando é a própria pessoa e a nota "Você criou este POP; ninguém foi escolhido para a criação.". Publicado, "Criado por" também marca "(você)" nesse caso.
- Validação: o cartão aparece sempre. Sem pessoa escolhida, diz que quem tem acesso para validar no processo pode validar (decisão 180), antes ou depois de publicado, e, para quem não é gestor, que um gestor pode escolher uma pessoa.
- A lista para escolher quem valida não oferece quem cria o POP (o responsável, ou, sem ele, quem abriu o POP); o servidor já recusava.

## 234. A lateral do POP acompanha a rolagem; botão de ir ao fim da página (09/12/2026)

**Problema.** A coluna lateral do editor do POP ficava presa no topo da tela (`position: sticky`). Como ela é mais alta que a tela (responsável, tempo e frequência, página pública, índice), os cartões de baixo só apareciam no fim da página: para preencher Tempo e frequência era preciso rolar tudo.

**Decisão.**
- A lateral (`components/LateralQueAcompanha.tsx`) continua presa quando cabe na tela. Quando não cabe, rola junto com a página: descendo, para quando o último cartão aparece inteiro; subindo, para quando o primeiro volta ao topo. Todo cartão fica ao alcance em qualquer ponto da página, só com a rolagem normal.
- Não usamos barra de rolagem dentro da coluna: ela cortaria menus e sombras dos cartões e criaria uma segunda rolagem para o usuário descobrir.
- Abaixo de 1100px a coluna já desce para baixo do conteúdo e não fica presa; nada muda ali.
- Junto do botão de voltar ao topo há agora o de ir ao fim da página, em todas as páginas que já tinham o primeiro. Cada um só aparece quando falta mais de uma tela até o destino. Os dois ficam sempre no mesmo lugar (topo em cima, fim embaixo), com 44px de área de toque e rolagem sem animação para quem pede menos movimento.

## 235. Sem "Pausar e sair" e sem "Você parou em" no POP (09/12/2026)

**Problema.** O editor do POP salva sozinho a cada alteração. O botão "Pausar e sair" só salvava e voltava ao processo, e o selo "Você parou em: Passo 2.3 · Ir para lá" levava ao último campo em foco. Os dois ocupavam o cabeçalho sem trazer nada que o salvamento automático e o botão de voltar já não façam.

**Decisão.**
- Saem o botão "Pausar e sair", o selo "Você parou em" e todo o código por trás: o registro do campo em foco no banco (`posicao`), o envio ao sair da página, o `?retomar=1` dos links "Continuar edição" (processo e Minhas tarefas) e o tipo `Posicao`. A API não aceita mais o campo.
- O editor ainda sabe, só na tela, em que passo está o cursor: é o que faz o Ctrl+V de uma imagem entrar no passo certo.
- A coluna `pops.posicao` fica no banco, sem uso, para não apagar dados sem combinar. Pode sair numa migração futura.

## 236. O "Melhorar com IA" do passo põe as ações na ordem de execução (09/12/2026)

**Problema.** O autor nem sempre escreve o passo na ordem em que as coisas são feitas ("Clique em Salvar. Antes disso preencha a data…"). As regras da IA (GPT-6 Luna e, na reserva, os modelos da Groq, o mesmo texto para todos) mandavam manter a ordem do conteúdo, então a sugestão corrigia a escrita e deixava a sequência confusa.

**Decisão.**
- A IA lê o passo inteiro e, quando a ordem está trocada, reorganiza as frases na ordem de execução (acessar antes de preencher, preencher antes de salvar, conferir antes de aprovar, a condição junto da ação que controla), sem mudar o que cada frase diz. Se a ordem já faz sentido, não mexe.
- Itens numerados não mudam de ordem: os números apontam marcas no print.
- Ajuste no mesmo dia: a regra acima vale para números digitados no texto ("1 -", "4."). Listas do editor (`<ol>`, numeradas sozinhas) também são revisadas: a IA pode trocar a ordem dos itens quando a sequência está errada e, nesse caso, avisa para conferir o print.
- A IA não move nada entre passos. O passo anterior e o seguinte servem para a continuidade (sem repetir nem antecipar, mesmos nomes e mesma forma verbal). Se o passo parecer fora de lugar na etapa, ela só avisa, com uma linha "Atenção:" na lista do que mudou.
- Quando reorganiza, diz o que foi para antes do quê. A pessoa continua vendo a sugestão e decidindo se usa (decisão 30).

## 237. "Revisar a ordem" da etapa com IA (09/12/2026)

**Problema.** A decisão 236 põe as ações de um passo na ordem de execução, mas um passo inteiro também pode estar no lugar errado dentro da etapa (salvar antes de preencher, acessar a tela depois de trabalhar nela). Revisando um passo por vez, a IA só consegue avisar.

**Decisão.**
- Cada etapa ganha, na faixa de título, um botão de IA "Revisar a ordem dos passos". A IA (GPT-6 Luna, com a Groq de reserva, como no "Melhorar com IA") lê os passos da etapa juntos e devolve só a ordem: os números dos passos na sequência sugerida e, em poucas frases, o que foi para antes do quê e por quê.
- Ela não reescreve, não junta, não divide, não cria nem remove passos. Só muda a ordem quando há erro claro de sequência; na dúvida, mantém. Passos com itens numerados que continuam de um para o outro (marcas nos prints) ficam na ordem entre si.
- O servidor confere que a resposta traz cada passo exatamente uma vez; se não, a resposta é descartada e tenta o próximo modelo.
- A janela mostra a ordem sugerida, com o número antigo dos passos que mudaram de lugar e a marca de quem tem print. Nada muda até a pessoa clicar em "Aplicar nova ordem" (decisão 30). Cada passo se move inteiro, com o print e os comentários (presos ao id do passo). Se a etapa mudou enquanto a sugestão era gerada, a sugestão é descartada.
- O botão só fica ativo com pelo menos dois passos escritos. Até 60 passos por etapa.

## 238. Ícones próprios e em degradê para as duas IAs do POP (09/12/2026)

**Problema.** O "Melhorar com IA" do passo e o "Revisar a ordem" da etapa usavam o mesmo ícone de estrelas, e não dava para saber qual botão fazia o quê.

**Decisão.**
- "Melhorar com IA" (texto do passo, objetivo, descrição do processo, perfil): um quadro aberto com "AI" e uma estrela no canto.
- "Revisar a ordem" da etapa: um círculo aberto no alto com três estrelas.
- Os dois em degradê com as cores da plataforma: teal (IA), índigo (cor principal) e rosa (Maia), em `components/IconeIa.tsx`. Desenho próprio, no traço dos outros ícones; as imagens enviadas serviram só de referência de forma.
- Os botões têm fundo índigo bem claro e borda índigo (no começo era branco; escurecido um pouco no mesmo dia para o botão se destacar na linha do passo), sem apagar o degradê. Na faixa escura da etapa, o botão de revisar a ordem fica branco, que ali destaca mais. Desativados, o ícone fica cinza. O ícone tem 20px: a 16px as estrelas pequenas se perdem.
- Os outros usos do ícone de estrelas (fluxograma, regras) continuam como estão.

## 239. Marcar vários passos e movê-los juntos para outra etapa (09/12/2026)

**Problema.** O "Mover para…" de cada passo leva um passo por vez. Para levar seis passos de uma etapa para outra, eram seis movimentos.

**Decisão.**
- Cada passo ganha uma caixinha de marcar antes de "Passo X.Y". Ela fica invisível até passar o mouse no passo (ou chegar nela pelo teclado); depois do primeiro marcado, aparece em todos os passos. Em telas de toque, fica sempre à vista, bem clara. O passo marcado ganha borda e fundo índigo suaves.
- Shift+clique marca o intervalo desde o último marcado na mesma etapa.
- Com algum passo marcado, aparece uma barra no pé da tela: quantos estão marcados, "Mover para…" (as etapas de destino) e um botão para desmarcar todos (ou Esc). Pode marcar passos de etapas diferentes.
- Mover leva os marcados para o fim da etapa escolhida, na ordem em que estavam no POP; os que já estão nessa etapa ficam onde estão. Cada passo vai inteiro, com print e comentários. A etapa de destino pisca e a barra diz por alguns segundos quantos passos foram e para onde, com "Ver" para ir até lá.
- A marcação é só da tela: não é salva nem entra no documento. Ela acompanha o passo se ele mudar de lugar ou for editado. Só aparece para quem pode editar e quando o POP tem duas etapas ou mais.
- O "Mover para…" de cada passo continua como estava.

## 240. Revisão das mudanças de 09/12: o que foi corrigido (10/12/2026)

Revisão de tudo o que entrou em 09/12 (decisões 224 a 239), com testes de tela no editor do POP e no popup de importação (API simulada no navegador), os testes do importador, a conferência das regras de rota e o build.

**Defeitos corrigidos.**
- **Janela do "Revisar a ordem" (decisão 237).** A janela nascia dentro da faixa escura da etapa e herdava o texto branco: o título e o botão de fechar ficavam invisíveis. Além disso, o estilo da lista "Ordem sugerida" não tinha sido gravado, e a lista saía sem formatação. A janela agora vai para o fim da página (portal) e o estilo está no lugar.
- **Aviso da IA perdido (decisão 236).** Quando o texto do passo já estava bom, o servidor apagava a lista do que mudou, e o aviso "Atenção: este passo parece fora de lugar" ia junto. Agora os avisos ficam, e a janela mostra a lista como "Para conferir".
- **Importação do Visio (decisão 226).** Um fluxograma comum com duas formas "Subprocess" (o estêncil básico do Visio tem uma com esse nome) era tratado como BPMN, e as outras formas entravam só como texto. A página agora só conta como BPMN se as formas BPMN não forem minoria; num arquivo misto, a página BPMN entra e a outra fica de fora, com aviso.
- **Popup de importação.** Se a troca para "Com a aparência do Visio" falhasse (o draw.io não respondeu), a escolha sumia e não dava para voltar ao BPMN nem escolher o mesmo arquivo de novo. A escolha agora continua na tela, e escolher o mesmo arquivo converte de novo.
- **Faixa da etapa no celular.** Com o botão da IA, a lixeira caía sozinha para a segunda linha. Em tela estreita, a linha de cima fica com o rótulo e os botões, e a de baixo com o nome e a contagem de passos.
- **Botões de topo e fim duplicados.** As prévias e as leituras de versão (POP e processo) punham os botões de rolagem que o layout do app já põe: ficavam dois pares, um em cima do outro. Ficou só o do layout.

**Robustez.**
- As rotas de IA de texto ("Melhorar com IA" e "Revisar a ordem") tentam três modelos de até 25 s cada, mas tinham 60 s de limite; o limite foi para 90 s.
- Shift+clique na marcação de passos acha o último marcado pela identidade do passo, não pela posição (ele pode ter mudado de lugar).
- Arquivo do Visio (.vdx), BPMN e XPDL gravados em UTF-16 são reconhecidos. Imagem com dados inválidos dentro de um .vdx fica de fora, em vez de derrubar a conversão. O .vdx é convertido uma vez só (era convertido duas vezes).
- A barra dos passos marcados não encosta mais nos botões de rolagem em telas entre 560 e 720 px.
- A regra do "dono do POP" (quem edita e quem move ou copia) ficou escrita num lugar só no servidor.
- Cartão da validação: POP validado por uma pessoa removida mostra a data da validação; em POP arquivado, o texto não sugere mais escolher uma pessoa.

**Sem mudança de comportamento:** regras de acesso (conferidas antes e depois, 42 casos), cópia de POP, publicação e os demais formatos do importador.

## 241. Um botão só para criar o fluxograma (10/12/2026)

**Problema.** Sem fluxograma, a página do processo mostrava "Desenhar" e "Gerar com IA". Os dois abriam o mesmo diálogo, que já oferece as três formas de começar (desenhar, gerar com IA e importar um arquivo); mudava só a opção que vinha marcada. Eram dois botões para a mesma ação, e a importação nem aparecia na página.

**Decisão.** Os dois viram "Criar fluxograma", que abre o diálogo com "Desenhar" marcado; a pessoa escolhe ali como começar. No To Be, "Copiar do As Is" continua ao lado. "Gerar de novo com IA", de quem já tem fluxograma, não muda: é outra ação.

## 242. A Maia em reunião: pesquisa e plano, sem construir ainda (10/12/2026)

**Pergunta.** Dá para a Maia participar de uma reunião com várias pessoas, falando só quando fizer sentido?

**O que a pesquisa mostrou.**
- **Google Meet:** a API oficial de áudio em tempo real (Meet Media API) está em pré-lançamento, com inscrições fechadas, e exige que todos os participantes estejam inscritos. Só entra por robô de terceiros.
- **Robôs de reunião:** Recall.ai (US$ 0,50 a 0,65 por hora de robô, pelo que os comparativos dizem), Meeting BaaS (US$ 0,35 a 0,80 por hora), Telnyx (US$ 1,20 por hora). Foram descartados: custo, dependência de fornecedor, audio da call passando por terceiros e a fila de admissão que o Meet passou a aplicar a robôs desde 2026.
- **Telefone (Twilio ligando para o número do Meet):** US$ 1,62 por hora, áudio misturado, sem nomes, e depende da edição do Workspace do cliente. Descartado.
- **Extensão do Chrome** lendo quem está falando na tela do Meet: descartada por decisão.
- **Quem fala numa conversa em grupo é a parte difícil.** Pesquisas de 2026 mostram que os modelos atuais erram muito a decisão de falar ou não em grupo, e só cerca de 20% das falas dizem a quem são dirigidas. A regra de falar tem de ser nossa, não do modelo de voz.

**Decisão (direção, ainda sem código).** Fornecedores só da OpenAI (GPT), AssemblyAI e Claude.

1. **Sala da Maia, dentro do INCFlow, só de áudio.** Quem conduz cria a sala e manda o link; cada pessoa abre, informa o nome e libera o microfone. O navegador liga as pessoas entre si (WebRTC) e a Maia é mais um participante. Cada voz chega por um canal próprio, já com o nome: não há separação de vozes a fazer. O cancelamento de eco do navegador tira do microfone o que toca na própria página, então não vaza som entre microfones e fone deixa de ser necessário.
2. **Transcrição por pessoa**, com a OpenAI (cobra pelo áudio enviado; cada aba só envia quando o dono fala) ou a AssemblyAI (cobra pelo tempo de conexão aberta, por sessão). A escolha sai da prova de conceito.
3. **Claude como maestro:** junta as transcrições numa conversa só, mantém o mapa do processo (etapas, responsáveis, divergências) e decide se a Maia fala e o que diz.
4. **GPT como voz** (a mesma da Maia de hoje), com a resposta automática desligada: fala só quando o maestro pede e para se alguém falar por cima.
5. **Modos:** Ouvinte (só fala se chamada pelo nome; é o padrão), Assistente (pede licença numa pausa longa, se houver dúvida pendente) e Facilitadora (conduz o roteiro). Nunca interrompe, pergunta sempre a alguém pelo nome, registra divergências com o autor de cada versão.
6. **Custo estimado** de uma hora de reunião: US$ 1,20 a 1,40, quase igual para 3 ou 10 pessoas.

**Limites assumidos.** Só áudio no começo (sem vídeo nem compartilhamento de tela), até 6 a 8 pessoas com conexão direta, e redes de empresa fechadas podem exigir um servidor de retransmissão (coturn, no Coolify). Só Chrome e Edge no computador no começo.

**Ordem de construção.** (1) Prova de conceito: sala de 3 pessoas em redes diferentes, qualidade do áudio, eco e cobrança real da transcrição. (2) Maia Ouvinte: transcrição por pessoa e o resultado final no formato da entrevista. (3) Fala quando chamada. (4) Assistente e Facilitadora.

**Preços citados são de comparativos e páginas de fornecedores; confirmar antes de orçar.**

## 243. A Maia no Google Meet: plano em quatro fases, para uma melhoria futura (10/12/2026)

**Contexto.** A decisão 242 propôs a Sala da Maia dentro do INCFlow. Depois, a escolha mudou: partir do Google Meet, com custo baixo ou zero, desempenho em primeiro lugar e só OpenAI, AssemblyAI e Claude como fornecedores. É uma melhoria futura, **ainda sem código**. A Sala da Maia fica como plano B, e o coturn faz parte desse plano B: é o servidor de retransmissão que a Sala usa para quem está em rede de empresa fechada (se o servidor da sala escolhido, como o LiveKit, não trouxer TURN embutido, ou se preferirmos um TURN gerenciado como o da Cloudflare). No plano principal, com o Meet, ele não entra: o robô só precisa de saída para a internet e a OpenAI tem endereço público.

**Como a Maia sabe quem fala.** A identidade vem do canal de áudio de cada participante, não da voz. É assim que o Teams faz com participantes remotos; só em sala com várias pessoas num microfone ele recorre ao perfil de voz, com "Speaker 1, 2" como rótulo padrão e correção pela própria pessoa.

**Robô: Attendee (código aberto, Elastic License 2.0).**
- Cada robô é um Chrome que entra no Meet, então não roda na Vercel: precisa de uma máquina à parte (Docker, Postgres e Redis). O INCFlow continua na Vercel e fala com ele por HTTP, webhook ou websocket.
- Licença: uso interno é permitido; oferecê-lo como serviço a terceiros não. Confirmar se o nosso caso cabe.
- Defeito reproduzido: o decodificador do Attendee sobrescreve campos de mensagem repetidos em vez de mesclá-los, e o áudio de quem some da lista de participantes é descartado. Um teste sintético mostrou só o último participante sobrevivendo; com a mesclagem (cerca de 20 linhas, a regra do protocolo), todos passam. A correção ficaria num fork nosso. Falta validar numa call real.
- Limites que ficam: fala sobreposta perde alguém (o Teams também entrega só os 4 falantes mais ativos), e o Meet não tem API oficial para robô, então o Google pode quebrar o Attendee.
- Reforços no fork, inspirados no Teams: registrar áudio de origem desconhecida, atribuí-lo a "Participante não identificado" em vez de descartar e ressincronizar a lista de participantes de tempos em tempos.
- Alternativas: Vexa (Apache 2.0) como plano B de licença; Meeting BaaS (pago); Recall.ai descartado por custo. Teams seria uma segunda frente, porque lá a API de áudio por falante é oficial (exige .NET em Windows Server).

**As quatro fases.**
0. **Prova de conceito:** Attendee hospedado, reunião real de Meet com 3 ou 4 pessoas. Medir se o áudio por pessoa chega com o nome certo, o que ocorre na fala sobreposta e quando alguém entra ou sai, e o atraso até o texto. Gravar cerca de 30 pausas para escolher o modelo do maestro. Se o áudio por pessoa falhar demais, paramos aqui.
1. **Maia depois da reunião:** buscar a transcrição oficial pela API do Meet (exige Workspace Business Standard ou superior; fica 30 dias) e analisar com o Opus 4.8. Custo quase zero e sem robô.
2. **Maia ouvindo ao vivo:** Attendee em máquina nossa, com o fork; áudio por pessoa para o `gpt-realtime-whisper` (US$ 0,017 por minuto); painel com a conversa e o mapa do processo, consolidado pelo Sonnet 5.5 a cada poucos minutos. Ao entrar, a Maia se apresenta e avisa que transcreve (LGPD).
3. **Maia falando:** maestro em duas velocidades, com regras antes do modelo (chamada pelo nome fala; sem dúvida pendente não fala) e um modelo rápido (Haiku 5.5 ou um modelo pequeno da OpenAI, escolhido nas pausas gravadas) com prazo de 1,5 s; passou do prazo, a Maia fica quieta. A voz sai da OpenAI em streaming contínuo pelo canal de áudio do robô, sem arquivos MP3, e para se alguém falar por cima (a conferir).

**Metas de desempenho.** Até 2 s para a primeira palavra quando chamada, até 0,5 s para parar quando interrompida, painel no máximo 2 s atrás da conversa. **Custo estimado:** US$ 1,20 a 1,40 por hora de reunião em IA; a máquina do robô é à parte e ainda não foi medida.

**Regra que não muda.** A Maia nunca publica processo ou POP: quem publica é sempre o usuário.

**Em aberto, a confirmar na Fase 0.** Horas grátis e preço da versão hospedada do Attendee (a cifra de US$ 0,50 por hora veio de um concorrente); se a OpenAI cobra o silêncio na transcrição; a interrupção da fala da Maia; custo e tamanho da máquina do robô; limite de pessoas com perfil de voz no Teams, se algum dia entrar.

## 244. Maia: o que a entrevista de 10/12 mostrou, e o supervisor silencioso (10/12/2026)

**O que aconteceu.** Numa entrevista de 18 minutos sobre renegociação, a Maia disse "deixa eu conferir aqui as minhas anotações, tá?". O app só chamava a conferência (decisão 168) ao ouvir "conferir as minhas anotações" ao pé da letra, e o "aqui" impediu. Sem a chamada, o Claude não conferiu nada (zero consultas na entrevista), o som de teclado não tocou, ela ficou 29 segundos calada e voltou dizendo que tinha conferido. O resumo saiu em três pedaços e depois inteiro de novo: 4,5 minutos da conversa. Em 02/12, "conferir minhas anotações" (sem o "as") já tinha falhado uma vez.

Outros pontos da mesma conversa: 96 sinais de escuta em 9,5 minutos de fala da pessoa (um a cada 5 segundos, 40 deles "sim"; em novembro ficavam entre 0 e 3 por minuto); 27 das 43 respostas começando com "Entendi", "Certo" ou "Sim"; as perguntas da lista de conferência feitas com as palavras das instruções ("o que acontece quando algo dá errado?"), a ponto de a pessoa perguntar o que a Maia queria dizer; nenhuma etapa aprofundada depois de a pessoa narrar o processo inteiro de uma vez; e o resumo citou algo que estava só na descrição do cadastro.

**Corrigido agora.**
- **A conferência não depende mais da frase exata.** O app aceita as variações da fala (conferir, checar ou revisar, seguido de "anotações" poucas palavras depois). Conferido com as falas da Maia nas 40 últimas entrevistas: casa com as 7 em que ela anunciou a conferência e com nenhuma outra.
- **Sinais de escuta:** o normal passa a ser ouvir em silêncio; no máximo um sinal a cada vinte segundos, nunca dois juntos, e "sim" deixa de ser sinal. Duas respostas seguidas não começam com a mesma palavra.
- **Narração corrida:** se a pessoa contar tudo de uma vez, a Maia volta ao começo e percorre etapa por etapa antes da lista de conferência.
- **Perguntas da lista:** cada uma cita uma etapa, uma pessoa ou uma decisão que a pessoa contou; pergunta solta não serve.
- **Resumo:** um só, de uns trinta segundos, sem parar no meio; só com o que a pessoa disse na conversa (a descrição do cadastro não entra); resumo confirmado não se repete.
- **Sem fingir:** se o resultado da conferência não chegar, ela segue para o resumo sem dizer que conferiu.

As instruções são pedidos ao modelo de voz: os sinais de escuta, em especial, já eram pedidos com moderação e não vinham sendo cumpridos. Medir nas próximas entrevistas (`apoios` por minuto de fala da pessoa).

**Desenho para depois, ainda sem código: o supervisor silencioso.** Em vez de uma conferência anunciada no fim, o Claude acompanha a conversa inteira e a Maia não avisa.
- **Quando é chamado:** (1) a pessoa fala mais de uns 40 segundos seguidos, e a chamada sai ainda durante a fala; (2) a cada 3 minutos, mais ou menos, se nada disparou; (3) a Maia começa a resumir ou a se despedir com pontos em aberto.
- **O que devolve:** no máximo duas perguntas, já com as palavras do processo; contradições a esclarecer; "nada a acrescentar" na maioria das vezes; e o sinal de que já dá para resumir (com ele saem a frase da conferência e a espera).
- **Fila de recados, no app:** um recado por vez (o novo substitui o que ainda não foi entregue); entrega só quando a pessoa termina de falar; o texto diz "na sua próxima fala, pergunte isto", não "fale agora"; recado que esperou demais é descartado.
- **A conferir com a voz de verdade:** como o modelo reage a um recado que chega enquanto a pessoa fala (hoje um recado faz a Maia falar na hora); se ela lê o recado em voz alta; a demora (a conferência com o Opus leva de 10 a 12 segundos; no meio da conversa, Sonnet 5.5 ou Haiku 5.5 com resposta curta); e o custo.
- **Primeiro passo:** passar transcrições já gravadas pelo supervisor, nos pontos em que os gatilhos teriam disparado, e ler os recados que ele daria. É o mesmo desenho do maestro da decisão 243.

## 245. Maia: supervisor silencioso, primeira versão (10/12/2026)

O desenho da decisão 244 virou código, numa primeira versão para testar com voz.

**Como funciona.** Durante a entrevista de mapeamento (não na de regras nem na volta para completar), o app manda ao Claude a conversa até ali e recebe de zero a duas perguntas sobre o que a pessoa acabou de contar. A Maia não avisa, não toca som e a tela não muda.
- **Quando o app chama:** a pessoa fala há 40 segundos sem parar (a chamada sai durante a fala; se a mesma fala crescer mais 45 segundos, olha de novo, para o recado do fim da fala não ficar velho), ou passaram 3 minutos sem nenhuma chamada e há pelo menos 60 palavras novas dela. Mínimo de 45 segundos entre chamadas e no máximo 20 por sessão.
- **Modelo:** Sonnet 5.5, esforço baixo, até 12 segundos (`INCFLOW_MODELO_ACOMPANHAMENTO` troca). As instruções dele dizem quando vale perguntar (etapas contadas de uma vez sem dono, decisão sem o caminho da recusa, algo citado de passagem, contradição, pergunta genérica que a pessoa não entendeu) e que, na maior parte das vezes, a resposta é nenhuma pergunta. Ele não cobra o que a conversa ainda não alcançou e não repete o que já sugeriu.
- **Fila do recado, no navegador:** um por vez. Resposta nova substitui o recado que ainda não foi entregue, e resposta vazia o retira. A entrega só acontece com a pessoa calada (microfone quieto há 0,6 s e nenhum pedaço de transcrição dela há 1,2 s), sem consulta em andamento e nunca nos 10 segundos depois do resultado de uma consulta (um aviso por vez). Recado com mais de 2 minutos de espera é descartado.
- **O recado** diz "na sua próxima vez de falar", manda não interromper e não comentar. As instruções da Maia ganharam uma linha sobre os recados: a pessoa não sabe deles.
- **Se falhar,** a entrevista segue igual e a Maia nem fica sabendo. Depois de três falhas seguidas, o acompanhamento se desliga naquela sessão e isso fica no diagnóstico.
- **Desligar sem publicar código:** `INCFLOW_ACOMPANHAMENTO=0` no ambiente.

**O que não mudou.** A conferência das anotações do fim (decisão 168) continua, com a frase, o som e a trava da despedida. Quando ela começa, ou quando o app avisa a Maia de que o resumo ou a despedida vieram antes da hora, o supervisor silencioso para (dois avisos com ordens diferentes confundiriam a Maia). Tirar a conferência anunciada fica para depois de ver os recados funcionando em entrevistas reais.

**Onde ver.** No Painel da Maia, a entrevista mostra "Recados do supervisor" (quantos recados, quantas perguntas, quantas vezes olhou, a demora e o custo), e cada olhada aparece na lista de consultas com as perguntas que mandou.

**Conferido.** Simulação do motor com relógio e servidor de mentira (37 verificações): fala curta não chama; fala longa chama durante a fala; o recado espera a pessoa calar; não é entregue duas vezes; o novo substitui o velho; resposta vazia limpa a fila; validade; chamada por tempo; desligado; conferência do fim em andamento; aviso do fim já dado; falha e três falhas seguidas; consulta em andamento e recém-respondida; limite por sessão; as olhadas não gastam o limite das consultas da Maia e aparecem na ordem em que aconteceram. Reprise dos tempos da entrevista de 10/12: o supervisor teria olhado 8 vezes em 12 minutos, cerca de 28 mil tokens de entrada, perto de US$ 0,07 (a voz da mesma conversa custou US$ 0,90).

**Não conferido: a voz.** Não foi possível fazer uma ligação de teste. Falta ver, numa entrevista de verdade: se a Maia fala por cima da pessoa quando o recado chega numa pausa curta; se ela lê o recado em voz alta ou diz que foi orientada; se as perguntas do supervisor são boas ou demais; a demora e o custo reais. O primeiro teste deve ser uma entrevista nossa, no preview, antes de uma com colaborador.

## 246. Skills do Superpowers no repositório (10/12/2026)

**Pedido.** Instalar o Superpowers (https://github.com/obra/superpowers), um conjunto de skills de método de trabalho para agentes de código: brainstorming antes de construir, plano escrito, execução do plano, TDD, depuração sistemática, verificação antes de dar por pronto, pedir e receber revisão de código, trabalho em paralelo com subagentes, fechamento de branch e escrita de skills.

**Decisão.** As 15 skills da versão 7.0.2 (commit 22f0b46, licença MIT) foram copiadas sem alteração para `.claude/skills`, ao lado da ui-ux-pro-max e da ux-writing, e valem para toda sessão futura neste repositório. A origem, a versão e a licença ficam em `.claude/skills/SUPERPOWERS.md`.

**O que ficou de fora, por escolha.** O gancho de início de sessão do plugin, que obriga a consultar as skills antes de qualquer resposta. As skills ficam disponíveis e são usadas quando o assunto pede ou quando alguém chama uma pelo nome; as regras de trabalho deste projeto (não publicar processo ou POP sozinho, não apagar dados sem confirmação, migrações aplicadas por quem cuida do banco) continuam valendo acima delas.

**Para saber.** As skills se citam como "superpowers:<nome>"; aqui o nome é só "<nome>". O companheiro visual do brainstorming carrega um logotipo do site do autor, com a versão em uso; a variável `SUPERPOWERS_DISABLE_TELEMETRY` desliga isso. Para atualizar, copiar de novo a pasta `skills/` de uma versão nova.

## 247. Maia: o que o primeiro teste do supervisor silencioso mostrou, e os ajustes (10/12/2026)

**O teste.** Uma entrevista de 18 minutos feita pelo Rafael com a Maia, já com o supervisor silencioso (decisão 245).

**O que funcionou.** O supervisor olhou a conversa 6 vezes (de 3 a 6 segundos cada, US$ 0,03 no total) e mandou 4 recados. A Maia não falou por cima da pessoa (as falas sobrepostas foram todas da pessoa sobre ela) e não revelou o supervisor. A conferência do fim foi reconhecida com a frase dita de outro jeito ("conferir aqui minhas anotações"), devolveu 5 perguntas em 9,5 segundos e o som de teclado tocou. O resumo foi um só, de 29 segundos. "Sim" como sinal de escuta caiu de 40 para 3.

**O que não funcionou, e o que mudou.**
- **Perguntas em bloco.** O recado levava duas perguntas, cada uma já dupla ("quem decide, e o que define isso?"), e a Maia fazia todas na mesma fala; a pessoa reclamou três vezes. **Agora o recado leva uma pergunta só.** O supervisor ainda pode devolver duas, mas elas esperam numa fila e saem uma por vez: a segunda só depois de 40 segundos e de a pessoa ter voltado a falar (um "tá" não conta). As instruções do supervisor passam a exigir uma coisa só por pergunta, com um ponto de interrogação só.
- **Pergunta antes de a pessoa terminar.** A pessoa parou a narração para perguntar o que é um sistema; a Maia respondeu e emendou as perguntas do recado, uma delas sobre uma etapa que a pessoa ia contar em seguida. **Agora:** o supervisor não pergunta sobre o que vem depois do ponto em que a pessoa está quando ela conta o processo em ordem; quando a Maia vai consultar algo, nenhum recado sai antes de ela contar o resultado e a pessoa voltar a falar; e a Maia ganhou a regra de responder e devolver a palavra ("pode continuar de onde você parou") quando a pessoa interrompe a própria explicação para perguntar algo. Fica um caso que depende de a Maia obedecer: se a pessoa disser mais que uma frase curta no meio da narração, o recado pode chegar nessa hora; o texto dele manda guardar a pergunta.
- **Recado perdido.** Um recado novo apagava o que ainda esperava. **Agora** o supervisor recebe o que está na fila e devolve a fila nova: mantém a pergunta que continua valendo e tira a que a pessoa já respondeu.
- **Pergunta confusa repetida.** A mesma pergunta, montada em cima de uma frase que a transcrição embaralhou, foi feita três vezes. **Agora** os dois supervisores (o silencioso e a conferência do fim) não repetem pergunta já feita com as mesmas palavras e não montam pergunta em cima de frase truncada.
- **Depois da conferência, ninguém acompanhava.** A pessoa contou ferramentas e os oito status da esteira depois do resumo, e a Maia só se despediu. **Agora** o supervisor silencioso volta depois da conferência, só para fala longa (assunto novo), e é avisado de que a conferência já aconteceu.
- **Retomada inventada.** A ligação reiniciou antes de a pessoa falar e a Maia "lembrou" de uma conversa que não tinha acontecido. **Agora** só é continuação se a pessoa já falou; sem isso, a conversa começa de novo pela abertura.
- **Teclado por cima da fala dela.** O som começava enquanto a Maia ainda dizia que ia consultar. **Agora** ele entra aos poucos: quase mudo no primeiro segundo e meio e no volume normal aos 3 segundos. Nas consultas rápidas (3 a 4 segundos) ele mal chega ao volume antes de a resposta chegar.

**Sinais de escuta: continua em aberto.** Foram 89 em 9,8 minutos de fala da pessoa (9 por minuto; o pedido era um a cada vinte segundos). A documentação do GPT-Live (lida em 10/12) confirma que não existe parâmetro para isso: só a linha "Backchannel policy" das instruções, com exemplos prontos para "nenhum", "frequente" e "muito frequente", sem um para "raro". A linha passou a começar com uma frase no formato do guia ("Use rare backchannels…"), seguida do detalhe em português. Se não baixar, a saída documentada é desligar os sinais de vez.

**Ficou para depois.** A Maia usou uma consulta ao Claude para montar um resumo que a pessoa pediu, e se despediu quatro vezes; não foram mexidos. A pergunta sugerida some se a ligação for retomada (o supervisor pode repetir).

**Conferido.** Simulação do motor (40 verificações), incluindo a reprise dos tempos reais do teste: 5 olhadas, 4 recados com pelo menos 40 segundos entre eles, uma pergunta em cada, e nenhum recado entre a pergunta sobre o sistema e a pessoa voltar a falar. **Não conferido:** a voz. O próximo teste é outra entrevista nossa.

## 248. Regras de negócio: separação de funções, gatilhos e o teste de uma coisa só (11/12/2026)

**Origem.** Leitura do artigo "Regras de Negócio: o que são e como aplicar?" (Zeev, atualizado em 22/03/2025). É um texto introdutório: a lista de tipos de regra do INCFlow (decisão 89) já cobre mais do que ele, e a redação das regras, o código (RN-01), o trecho que sustenta cada uma, o aviso de conflito e a confirmação por uma pessoa já existem. Três pontos acrescentam:
- **Separação de funções** ("nenhum funcionário pode aprovar sua própria despesa"): entra no tipo "Proibições", que a Maia usa para ampliar a conversa, e na definição de regra da análise.
- **Gatilhos**, as regras do tipo "quando acontece X, faz-se Y" ("quando o pagamento atrasa, o cliente é avisado"): viram um tipo de regra novo, entre "Proibições" e "Cálculos", e entram na definição de regra da análise.
- **Uma coisa só por regra:** a análise ganha um teste simples para separar regras: se a frase exige, permite ou proíbe uma coisa só. Duas exigências que podem ser cumpridas uma sem a outra são duas regras. O que completa uma regra (quem autoriza, a quem se aplica) continua na mesma frase.

**Fica de fora.** A classificação por finalidade do artigo (operacionais, estratégicas, de processo, de decisão), por ser vaga para conduzir uma conversa; os formatos "se... então / senão / somente se / quando" como forma de escrever a regra, porque a frase simples é mais fácil para quem lê; e sistemas que executam regras (BRMS), que são outro produto. Um lembrete de revisão periódica das regras confirmadas fica como ideia, sem decisão.

**Não conferido.** São mudanças de instrução: valem a partir da próxima entrevista de regras (a última foi em 27/11).

## 249. Regras de negócio: situação do caso, dupla negação e desejo de sistema (11/12/2026)

**Origem.** Leitura do artigo "O que são regras de negócio?" (Alura, Juliana Amoasei, 13/03/2023), escrito para quem desenvolve software. Boa parte já está no INCFlow: regra de uma coisa só, frase direta começando por quem ou pelo quê ela vale, identificador (RN-01), o que acontece quando a regra não é cumprida, origem legal ou interna, separação de funções e gatilhos (decisão 248). Três pontos acrescentam:
- **Regras que mudam com a situação do caso** (o exemplo do artigo é a assinatura: paga, pendente, vencida há alguns dias): o tipo "Condições e critérios", que a Maia usa para ampliar a conversa, passa a lembrar de perguntar o que muda conforme a situação em que o caso está (em dia, pendente, vencido, cancelado).
- **Dupla negação:** a redação das regras na análise proíbe ("não pode deixar de" vira "deve").
- **Regra não é requisito de sistema:** o que a pessoa gostaria que um sistema fizesse ("se o sistema travasse acordo fora da regra", como na entrevista de 10/12) é ideia de melhoria, não regra. O que um sistema já faz hoje para garantir uma regra (bloqueia, valida, avisa) continua fazendo parte dela.

**Fica como ideia, sem decisão.** O artigo propõe uma ficha por regra com evento ou gatilho, exemplo, documento de origem (lei, contrato), regras relacionadas, desdobramentos (RN1.1) e responsável. Hoje a regra do INCFlow tem o texto, o código, o tipo, o trecho da fala, o POP e o conflito. Acrescentar campos é mudança de produto e de banco.

**Fica de fora.** Os formatos "se... então / senão" e o pseudocódigo como forma de escrever a regra (a frase simples serve melhor a quem lê), motores de regras e a classificação por caso de uso (compliance, aprovação, assinatura, compras, cadeia de decisões, cálculos), que os tipos do INCFlow já cobrem.

## 250. Maia: entrevista de processo no nível do processo, automação, indicadores e supervisor nas regras (11/12/2026)

**Origem.** Leitura de cinco materiais (dois artigos sobre regras de negócio e três guias da SAP Signavio) e as decisões do Rafael sobre a lista em `docs/maia-ideias-em-avaliacao.md`.

**Entrevista de processo.**
- **Nível do processo, não da tarefa (pedido do Rafael).** A Maia quer saber quem faz cada etapa, o que ela recebe e entrega, como o trabalho passa de mão e onde há decisão, aprovação ou espera; o sistema, só pelo nome. Como entrar no sistema, tela, botão, caminho de pasta ou planilha e sequência de cliques são do POP: ela não pergunta. O teste: se o detalhe mudar, o desenho do processo muda? Se a pessoa descer ao detalhe sozinha, a Maia deixa terminar e volta ao processo. A mesma regra vale para o supervisor silencioso, para a conferência do fim e para a análise.
- **Perguntas novas:** como quem recebe fica sabendo que chegou a vez dela, se o trabalho espera ali e se anda em paralelo (nas passagens de mão que importam); onde o processo termina; quantas vezes a exceção acontece ("de cada dez, quantos?"); se o que foi contado é o jeito real ou o oficial, e o que se faz quando o caminho oficial trava; se todo mundo faz igual; o que se acompanha para saber se o processo vai bem; e, perto do fim, uma pergunta só sobre quem recebe o resultado e do que reclama, sem peso no mapeamento (não vira etapa nem pendência).
- **Análise:** uma etapa, um responsável (duas pessoas, duas etapas); nome da etapa sem verbo vago; modo de executar fora das etapas.
- **Indicadores:** o resultado ganha o bloco "Indicadores do processo", com o que a pessoa ou a área acompanha. Quando ela diz que não acompanha nada, fica registrado "não acompanha", sem pendência.
- **Candidatas a automação:** a análise marca as etapas repetitivas e sem decisão, as feitas à mão em que a pessoa relatou erro e as paradas em que alguém só repassa o trabalho, com o motivo e a fala. É sugestão para o redesenho ("primeiro corrija o processo; depois automatize"); etapa com decisão de pessoa não entra.

**Entrevista de regras de negócio.**
- **Supervisor silencioso próprio.** Até aqui a entrevista de regras não tinha o Claude acompanhando. Agora o supervisor silencioso (decisões 245 e 247) vale também para ela, com instruções próprias: regra sem valor, prazo ou condição; número sem base; grupo citado sem a lista; palavra sem definição; exceção sem quem autoriza; regra sem alcance; regra que saiu de um caso; contradição, inclusive com as regras já confirmadas do processo (que ele recebe do banco); conversa presa num assunto só; e as dúvidas marcadas para esclarecer. A fila, a pergunta única e os gatilhos são os mesmos do mapeamento. A entrevista de regras continua sem a conferência anunciada do fim.
- **Explorar para entender (pedido do Rafael).** A Maia pode perguntar como algo funciona, o que acontece numa situação e por que é assim, sempre que isso ajudar a achar a regra; não precisa pedir licença a cada vez. Explorar não é mapear: sem passo a passo e sem "quem faz cada etapa". O que sai da conversa para validar continua sendo só as regras.
- **O jeito real da regra:** para as regras mais importantes, uma pergunta sobre quem contorna a regra na prática e quem deixa.
- **Devolver a palavra:** a regra do mapeamento (decisão 247) passa a valer aqui também.

**Não feito, para um ajuste futuro.** A ficha de regra com mais campos (origem, documento de referência, exemplo, quando se aplica, responsável e regras relacionadas, escondidos num "ver detalhes" para que quem valida continue vendo só a regra) e a nota de maturidade.

**Conferido.** As instruções das duas entrevistas são montadas sem erro e trazem os trechos novos (11 verificações); o pedido ao supervisor de regras leva as regras confirmadas, as dúvidas, o que já foi sugerido e a fila; o código compila. **Não conferido:** nenhuma entrevista real com essas mudanças. A de regras, em especial, não tem conversa desde 27/11: vale uma entrevista de teste sobre um processo conhecido, comparando as regras extraídas com as que se sabe que existem.

## 251. Maia: revisão dos ajustes de 10 e 11/12 (11/12/2026)

Revisão das decisões 247 a 250 (fila de recados, teclado, regras de negócio, nível do processo, indicadores, automação e supervisor nas regras). Seis correções:

- **Recado repetido.** Se um recado saísse enquanto o Claude olhava a conversa, a pergunta ia no pedido como "na fila" e ele podia devolvê-la; ela voltava para a fila e chegava à Maia duas vezes. O que já chegou à Maia não volta para a fila.
- **Resposta de antes da conferência.** Se a conferência das anotações começasse e terminasse enquanto o Claude olhava, a resposta, feita sem saber dela, enchia a fila com perguntas que a conferência já cobre. Ela é descartada.
- **Teclado.** Um segundo pedido do som logo depois do primeiro (a consulta e a conferência juntas) subia o volume em 0,2 s e anulava a entrada devagar da decisão 247. Agora só volta rápido ao volume quando o som estava saindo.
- **Indicadores na tela.** Se a análise marcasse "acompanha" sem listar nada, a tela dizia "não acompanha". Nesse caso o bloco não aparece.
- **Regra contornada.** A Maia passou a perguntar quem contorna a regra na prática (decisão 250), mas a análise não sabia o que fazer com a resposta e podia registrar o contorno como regra. Agora a regra continua sendo a que a pessoa disse que vale; o contorno só entra como exceção quando ela disse quem autoriza; sem isso, vai para "Ficou em aberto" e para as pendências.
- **Texto do pedido ao supervisor.** A descrição do campo da pergunta falava em "etapa" também na entrevista de regras; ficou neutra.

**Conferido e sem mudança.** A entrevista de regras não ganhou nenhum comportamento do mapeamento além do supervisor silencioso (segue sem a conferência anunciada e sem a trava da despedida). A volta para completar segue sem supervisor. As instruções das duas entrevistas cabem no limite do modelo de voz (cerca de 20 e 24 mil caracteres, mais as regras confirmadas). Resultados antigos, sem indicadores nem automação, abrem como antes. Permissões: 101 rotas com regra.

**Simulação:** 47 verificações do motor e do som, 11 das instruções. Nenhuma entrevista real ainda com as decisões 247 a 251.

## 252. Maia: o supervisor lembra o que já sugeriu quando a ligação é retomada (11/12/2026)

**Problema.** As perguntas que o supervisor silencioso já tinha feito chegar à Maia ficavam só na memória da ligação. Se a ligação caísse ou fosse pausada, a sessão seguinte começava sem essa lista e o supervisor podia mandar a mesma pergunta de novo.

**Decisão.** As perguntas entregues passam a ser guardadas com as métricas da entrevista (`recados`, as 60 mais recentes), que já são salvas a cada 15 segundos e no fim de cada sessão. Ao retomar, a lista volta e vai no pedido ao supervisor como "já sugeridas"; o que já chegou à Maia também não volta para a fila. Vale para o mapeamento e para as regras.

**Sem migração:** as métricas são um campo livre da entrevista. Entrevistas antigas, sem a lista, seguem como antes.

**Conferido** na simulação do motor (51 verificações): o recado entregue fica nas métricas, a sessão nova leva a lista ao supervisor e a pergunta antiga não volta para a fila.

## 253. Fluxograma das conversas com a Maia sai sem caixas de comentário (15/12/2026)

**Problema.** O fluxograma gerado das conversas vinha com muitas caixas de comentário penduradas nos nós: nos 14 fluxogramas gerados por IA até aqui, 86 anotações para 225 nós (46 notas e 40 alertas). As notas repetiam regras, detalhes de sistema e dificuldades; os alertas, perguntas em aberto. O desenho ficava poluído e cada anotação ainda reservava uma linha inteira abaixo do nó, deixando as raias mais altas.

**Decisão (Rafael).** O desenho gerado das conversas com a Maia traz só raias, nós e conexões, sem nenhuma anotação.
- As instruções da IA para essa origem deixam de pedir "nota" e "alerta". Regras, prazos, detalhes de sistema, dificuldades, números, melhorias e dúvidas continuam registrados na conversa (resumo, pendências e perguntas para outra pessoa) e não entram no desenho, nem dentro do texto dos nós.
- Garantia no código: `extrairFluxo` descarta qualquer anotação que a IA devolva quando a origem é `entrevista`.
- Decisão com um caminho não explicado continua sendo desenhada só com o caminho conhecido, agora sem o alerta. O que a pessoa só comentou, sem dizer em que ponto acontece, fica fora do desenho.
- Com mais de quatro processos de um lado do Mapa de conexões, desenha os quatro primeiros, sem a nota com os demais.

**Dois ajustes da revisão, aplicados em seguida (Rafael).**
- Nível do processo: nas conversas com a Maia, passos de execução seguidos da mesma área, sem decisão nem passagem de mão no meio, viram uma etapa só. O desenho mais recente tinha 32 nós em 5 raias.
- Raia vazia: a raia que a IA cria e não usa em nenhum nó é retirada antes de desenhar (aconteceu em 1 dos 14 fluxogramas). Vale para todas as origens geradas por IA.

**O que não muda.** Fluxograma gerado de descrição ou de transcrição de reunião e fluxograma importado de outra ferramenta continuam podendo ter anotações. Fluxogramas já gerados ficam como estão; "Refazer no padrão INC" neles redesenha com as anotações antigas, que podem ser apagadas à mão.

**Conferido:** `tsc` sem erros. Sem teste com a IA neste ambiente (não há chave da Anthropic aqui).

## 254. Fluxograma: rótulo de saída não cobre a pergunta do losango seguinte (16/12/2026)

**Problema.** No fluxograma "Antecipação de Parcelas Adimplentes", dois losangos ficaram em colunas vizinhas. A saída "Não" do primeiro sobe pelo corredor entre eles, e o rótulo, posto à direita da linha, caiu em cima da pergunta do segundo losango ("Pagamento é pela Rede?"), escondendo parte do texto.

**Decisão.** Quando a seta sobe pelo corredor logo ao lado do losango e o nó seguinte da mesma trilha também é um losango, o rótulo sobe para acima da pergunta dele (72 de altura em vez de 34). Nos demais casos nada muda.

**Conferido.** Um verificador de sobreposição (posição dos rótulos contra caixas, perguntas dos losangos e outros rótulos) rodado nos 15 fluxogramas gerados por IA que estão no banco: antes, 1 sobreposição, a da imagem; depois, nenhuma. `tsc` sem erros e os 124 testes do importador passam. O verificador ficou fora do repositório.

## 255. Fluxograma por IA: Opus 5.5 com esforço alto e conversas de regras de negócio como apoio (16/12/2026)

**Decisão (Rafael).**
- **Modelo.** O fluxograma passa a ser gerado pelo Claude Opus 5.5 com esforço alto (antes, Sonnet 5.5, decisão 163). Vale para as três origens (descrição, transcrição e conversas com a Maia). O modelo pode ser trocado pela variável `INCFLOW_MODELO_FLUXO`. A análise de gravação de tela (POP e fluxograma juntos) continua no Sonnet 5.5.
- **Conversas de regras de negócio entram.** Na aba "Conversa com a Maia", as conversas de regras de negócio aparecem na lista, com a etiqueta "Regras de negócio", e podem ser marcadas junto com as de mapeamento (antes eram recusadas, decisão 89). De cada uma vão para a IA as regras que saíram dela (confirmadas e sugeridas) e a transcrição.
- **Como a IA usa as regras.** A sequência, as etapas e os responsáveis saem só das conversas de mapeamento. As regras servem para acertar as decisões: a pergunta do losango, os rótulos e um caminho que o mapeamento citou sem detalhar. Regra que não muda o caminho não entra no desenho. Se a regra e o mapeamento se contradisserem, vale o mapeamento.
- **Pelo menos uma conversa de mapeamento.** Só com conversas de regras não há o que desenhar: o botão fica desligado, com um aviso, e o servidor recusa.
- **Tela.** Saem o texto explicativo acima da lista e a contagem de falas de cada conversa. O texto da opção da biblioteca passa a ser "Desmarque esta opção para utilizar as formas padrão e personalizar os diagramas com a identidade visual da sua organização."

**Ajustes da revisão (16/12/2026).**
- Regras de acesso restrito não vão para a IA do fluxograma: o desenho é visto por todo o processo e pode ser publicado. A busca das regras passou para `regrasParaOFluxograma`, em `lib/server/regras.ts`, que também não quebra em ambiente sem a tabela de regras.
- Só as regras da lista valem. O que a pessoa disse na conversa de regras e não está na lista (regra descartada na revisão ou restrita) não entra no desenho. Regra ainda sugerida só ajuda a redigir uma decisão que o mapeamento já mostra; não cria decisão.
- O rótulo de saída só sobe (decisão 254) quando o losango vizinho tem pergunta escrita; ao lado de um gateway paralelo, sem texto, fica na altura normal.
- A mensagem de espera da geração passou de "até 1 minuto" para "alguns minutos", porque o Opus 5.5 com esforço alto demora mais.
- Conferido com dados reais, só leitura: uma conversa de mapeamento e uma de regras do mesmo processo montam o material com os dois tipos marcados e 9 regras listadas; só a conversa de regras é recusada com o aviso.

**Estimativa de custo (minha, não medida):** cerca de US$ 0,50 por fluxograma com o Opus 5.5, contra cerca de US$ 0,25 com o Sonnet 5.5. Preços de 16/12/2026: Opus 5.5 US$ 4 / 20 por milhão de tokens (entrada / saída), Sonnet 5.5 US$ 2 / 10.

**Alternativa avaliada e descartada: GPT.** Preços da OpenAI lidos na página oficial em 16/12/2026: GPT-6.3 Astra US$ 8 / 40, GPT-6.2 Sol US$ 2 / 10, GPT-6.1 Terra US$ 1 / 5, GPT-6 Luna US$ 0,10 / 0,50. Todos têm 1 milhão de tokens de contexto, saída estruturada e esforço de raciocínio. Em cada faixa há um Claude com o mesmo preço, a OpenAI não tem um modelo na faixa do Opus 5.5, e não achei comparação pública que mostre vantagem do GPT para montar fluxograma. Trocar também misturaria dois fornecedores numa cadeia que hoje é toda Claude.

**Para decidir depois, com dados:** gerar os mesmos 3 ou 4 processos com Sonnet 5.5, Opus 5.5 e GPT-6.2 Sol, todos com esforço alto, e comparar os desenhos. Para o teste com o GPT seria preciso adaptar a chamada (saída estruturada estrita não aceita campos opcionais, e o formato do fluxograma tem dois).

**Conferido:** `tsc` sem erros. Sem teste com a IA neste ambiente (não há chave da Anthropic aqui).

## 256. UX Writing: a inteligência artificial da plataforma se chama Maia em todas as telas (16/12/2026)

**Decisão (Rafael).** Toda mensagem que falava genericamente em "IA" passa a falar da Maia: "Gerar com a Maia", "Melhorar com a Maia", "A Maia está montando o fluxograma", "Sugestão da Maia", "Gerado pela Maia", e as mensagens de erro ("A Maia não respondeu agora"). A revisão foi feita por um agente dedicado só a isso: 36 linhas em 10 arquivos, só texto visível.

**O que não mudou, de propósito.** As instruções enviadas aos modelos (onde a Maia é descrita como uma IA), nomes de código e rotas (`origem: 'ia'`, `/api/ia/...`), comentários, os nomes de provedores e modelos no Painel da Maia e nas métricas, e o ícone "Processador de IA" do seletor de ícones, que é o conceito genérico.

**Pontos que ficaram para decidir.**
- Nenhuma tela diz que a Maia é uma inteligência artificial; hoje isso só está na instrução de voz ("se perguntarem, diga que é uma inteligência artificial"). Com esta padronização a palavra "IA" some da interface. Vale incluir uma frase no "Como funciona" da entrevista e no e-mail de convite.
- O ícone do "Melhorar com a Maia" traz as letras "AI" no desenho.
- As cores separam o rosa "da Maia" do teal "das outras IAs" (decisões 75 e 97). Com tudo chamado Maia, as duas cores passam a conviver sob o mesmo nome.

**Conferido:** `tsc` sem erros, 124 testes do importador e 101 rotas com regra. As telas não foram vistas renderizadas.

## 257. Custos da Maia por organização, área e processo, em reais (16/12/2026)

**Pedido (Rafael).** Um painel simples para acompanhar quanto a plataforma gasta com IA, em três níveis: organização (soma de todas as áreas e processos), área (soma dos processos dela) e processo (só o que foi usado nele). Todos os usos entram, e os valores aparecem em reais.

**Como era.** Só as entrevistas guardavam custo (voz, análise, consultas e supervisão), dentro das métricas de cada uma, em dólar e visível só no Painel da Maia. Fluxograma, revisão de texto, ordem dos passos e transcrição de áudio não registravam nada. Não havia conversão para reais.

**Como ficou.**
- **Onde abre.** "Custos da Maia" no menu de três pontinhos da organização, da área e do processo. Só administradores veem o item, e a rota `/api/custos` só responde a administradores.
- **O painel.** O total em reais (com o valor em dólar ao lado), a divisão por recurso (entrevistas, fluxogramas, revisão de textos, ordem dos passos, transcrição de áudio) e o nível abaixo (as áreas da organização ou os processos da área), do maior para o menor, com atalho para cada um. Períodos: este mês, mês passado, este ano e tudo.
- **De onde vêm os valores.** As entrevistas continuam sendo lidas das métricas (nada foi duplicado). Os outros usos passam a gravar uma linha em `uso_da_maia` (migração 0047) na hora em que acontecem, com o processo, o modelo, o consumo e o custo em dólar. A revisão de texto soma também as tentativas que falharam e foram cobradas. A transcrição grava uma vez só, pelo id dela.
- **Uso sem processo** (o texto do perfil, um fluxograma avulso): entra só no total da organização, como "Sem processo". Se um processo for excluído, o custo dele continua na organização.
- **Conversão para reais.** Pela cotação de referência do dólar no dia de cada uso (api.frankfurter.dev, indicada pelo Rafael). A cotação de cada dia encerrado fica guardada em `cotacoes_do_dolar` e não muda: o custo em reais de um uso antigo não varia com o dólar de hoje. A cotação é pura, sem IOF nem spread (decisão do Rafael: varia de banco para banco e de cartão para cartão). Se a API estiver fora do ar, vale a última cotação guardada; sem nenhuma, o painel mostra em dólar e avisa.
- **É estimativa.** O custo é o consumo (tokens, minutos, horas de áudio) vezes a tabela de preços de cada serviço, não a fatura. Preços usados: voz US$ 0,05 por minuto; Claude pela tabela de preços da Anthropic que o sistema já usava nas entrevistas; GPT-6 Luna US$ 0,10 / 0,50 por milhão de tokens; Groq GPT-OSS 120B US$ 0,33 / 0,71 e 20B US$ 0,17 / 0,36 (tabela de 01/12/2026, vista em duas fontes, não na página oficial); AssemblyAI US$ 0,23 por hora de áudio (Universal-3.5 Pro com identificação de falantes).
- **Cores.** Com tudo chamado Maia (decisão 256), "Melhorar com a Maia", "Gerar com a Maia" e a revisão da ordem dos passos passam do teal para o rosa da Maia (muda a decisão 97). O ícone do "Melhorar com a Maia" também fica em rosa; o desenho com as letras "AI" não mudou.

**Migração 0047** (aplicada pelo Rafael em 16/12 e conferida só por leitura: as duas tabelas existem, o painel as reconhece e a primeira abertura guardou as 52 cotações dos dias encerrados, de 25/10 a 15/12; os totais não mudaram). Cria `uso_da_maia` e `cotacoes_do_dolar`. Antes dela, o painel funciona só com as entrevistas e avisa; os outros usos passam a contar a partir do dia em que ela for aplicada. O que foi gasto antes com fluxogramas (14 gerados), revisões de texto e transcrições não tem como ser recuperado.

**Limites conhecidos.** A entrevista inteira conta no dia em que terminou. Com mais de uma organização, os usos sem processo aparecem no total de todas. Entrevistas de um processo excluído deixam de contar, porque são apagadas junto com ele.

**Conferido.** Com os dados reais, só leitura: 24 entrevistas, US$ 17,59, R$ 99,73 pela cotação do dia de cada uma; a soma das áreas fecha com o total da organização, a dos processos com o da área, e os períodos somados com o "tudo". A contagem do consumo de texto foi testada com respostas simuladas (duas tentativas somadas). O painel foi visto na tela nos três níveis e no celular, num servidor local. `tsc` sem erros e 102 rotas com regra. A gravação dos usos novos não foi testada, porque depende da migração.

## 258. Fluxograma: cada seta com o seu caminho, a pergunta solta do losango e o ícone de cada gateway (16/12/2026)

**Problema (Rafael, com imagens).** O desenho automático ficava confuso para a leitura: as duas saídas de um losango partiam da mesma ponta e andavam juntas um pedaço, o rótulo "Sim" ou "Não" ficava num trecho que era das duas, e duas setas que chegavam no mesmo nó se juntavam numa linha só. Era de propósito: o gerador juntava as saídas e as chegadas num trecho comum, como um barramento. A pergunta era o rótulo do próprio losango, preso acima dele, o que impedia usar a ponta de cima. O losango exclusivo não tinha ícone, e uma decisão de alternativas saía com pergunta de sim ou não ("Pagamento foi por Pix?" com as saídas "Pix" e "Boleto").

**Decisão.**
- **Setas.** Duas setas não dividem um trecho de linha, na saída nem na chegada, e cada ponta de um nó serve a uma seta só. O roteamento foi reescrito: para cada seta, o gerador monta os caminhos possíveis e fica com o de menor custo (dobras, caixas no meio, setas encostadas, cruzamentos). As saídas das decisões escolhem primeiro; para as setas que disputam o mesmo nó, todas as ordens são testadas.
- **Losango.** Cada saída usa uma ponta: a direita, a de cima ou a de baixo, conforme para onde vai. A ponta de cima passou a valer, com a pergunta solta.
- **Rótulos.** No primeiro trecho da própria seta: "Sim", "Não" e as caixas de "Evento ocorrido" sobre a linha; a condição escrita, ao lado.
- **Pergunta.** Deixa de ser o rótulo do losango e vira um texto à parte, a "Condição do gateway" da biblioteca. É filho do losango (acompanha quando ele é arrastado), mas pode ser movido sozinho. O gerador a põe centralizada acima ou, se a ponta de cima estiver em uso, no canto mais livre.
- **Três losangos de decisão, cada um com o seu uso (Rafael).** O losango simples continua existindo e é a condicional: uma pergunta de sim ou não, um caminho ou o outro. O losango com "X" é o exclusivo: só um caminho é seguido, entre várias alternativas (Pix, boleto, cartão). O losango com o pentágono no círculo duplo é o baseado em evento: o caminho depende de qual evento acontece primeiro. O paralelo ("+") e o inclusivo (círculo) continuam como eram.
  - **Na Biblioteca de Processos do editor** são cinco gateways: Condicional (novo nome do losango simples), Exclusivo (novo, com o "X"), Paralelo, Inclusivo e Baseado em evento.
  - **No desenho gerado**, o tipo `gateway_exclusivo` tem os dois desenhos: se as saídas são "Sim" e "Não", sai o losango simples; se alguma saída leva o nome de uma alternativa, sai o do "X". Não foi preciso criar um tipo novo no esquema, e os fluxogramas antigos e importados seguem a mesma regra.
  - **A IA** escreve de duas formas, sem misturar: pergunta de sim ou não com "Sim" e "Não", ou pergunta aberta ("Qual a forma de pagamento?") com o nome de cada alternativa na saída. Antes saía "Pagamento foi por Pix?" com as saídas "Pix" e "Boleto".
  - Uma primeira versão desta decisão trocou o losango simples pelo do "X" em todas as decisões; o Rafael corrigiu no mesmo dia.
  - **Legenda nos dois losangos novos (Rafael).** Para quem lê o fluxograma entender o símbolo, o losango com "X" e o do pentágono saem com um texto pequeno e cinza num canto livre: "Apenas um caminho é seguido" e "Vale o evento que ocorrer primeiro". O do "X" prefere o canto de baixo à esquerda e o do evento, o de cima à direita, como nas marcações que o Rafael mandou; se o canto estiver ocupado, vai para outro. É um texto à parte, filho do losango, como a pergunta: pode ser movido ou apagado. O losango simples, o paralelo e o inclusivo não levam legenda.
- **Sem caixas de comentário, em todo desenho gerado.** A regra da decisão 253 valia para as conversas com a Maia. Passa a valer para as três origens (descrição, transcrição e conversas), e o "Refazer no padrão INC" de um fluxograma antigo gerado pela Maia também não traz as anotações de volta. O fluxograma importado de outra ferramenta continua com as anotações do arquivo.

**Limite.** Quando um nó tem mais setas do que pontas (um paralelo com cinco saídas, uma junção com quatro chegadas), alguma ponta é dividida: primeiro entre chegadas; duas saídas na mesma ponta só em último caso, e aí os rótulos vão para a chegada de cada seta.

**O que não muda.** A posição dos nós (colunas e trilhas), as raias e o importador. Fluxogramas já gerados ficam como estão; "Refazer no padrão INC" redesenha com as regras novas.

**Conferido.** Nos 15 fluxogramas gerados por IA que estão no banco, medidos antes e depois: pares de setas dividindo trecho, de 122 para 10 (os 10 são nós com mais setas do que pontas); cruzamentos, de 52 para 32; dobras, de 316 para 243; nenhuma seta sobre caixa e nenhum rótulo ou pergunta sobre outro elemento. O resultado foi visto renderizado no visualizador do draw.io, com a biblioteca do INCFlow e com as formas padrão, incluindo fluxos de teste com o losango simples (sim ou não), o do "X" (alternativas), o baseado em evento, o inclusivo e o paralelo. `tsc` sem erros e os 124 testes do importador passam. Não foi visto dentro do editor do INCFlow (arrastar o losango e a pergunta).

## 259. Fluxograma gerado pela Maia: toda decisão com duas saídas e nenhum nome de pessoa (16/12/2026)

**Problema (análise de duas gerações do mesmo processo, Rafael).** Na primeira geração com o Opus 5.5, a decisão "Cliente concorda com o valor?" saiu só com o "Sim": quem lê não sabe o que acontece quando o cliente não concorda. A causa estava na instrução: para a etapa que só vale em parte dos casos e para a decisão com um caminho não explicado, ela mandava desenhar "a pergunta e o caminho conhecido". Na segunda geração as decisões saíram completas, mas o desenho trouxe nomes de pessoas: as raias "Assistente administrativo (Fábio)" e "Gerente do setor (Flávio)" e a tarefa "Sinalizar não pagamento ao Fábio". O nome vinha do resumo da conversa, que anota o responsável como "Cobrança (Fábio)".

**Decisão.**
- **Toda decisão tem pelo menos duas saídas.** Vale para o exclusivo, o inclusivo e o baseado em evento. Etapa que só acontece em parte dos casos: uma saída passa por ela e a outra segue direto para a etapa seguinte. Caminho que ninguém explicou, nem numa conversa nem numa regra da lista: a Maia não desenha a decisão e segue pelo caminho conhecido, como sequência. Ela continua sem inventar a resposta.
- **Nome de pessoa não entra no desenho.** Raia, texto de nó e rótulo levam o cargo, o papel ou a área. O fluxograma descreve o processo, e a pessoa muda de função sem que o processo mude. Nomes de sistemas e de empresas continuam valendo.
- **Aviso para quem gerou.** A instrução diminui o erro, mas não garante. Depois da geração o servidor confere as decisões (`lib/fluxo/conferir.ts`) e devolve as que ficaram com um caminho só. O fluxograma é salvo como veio e abre no editor com um aviso por cima: "Uma decisão ficou com um caminho só", com a pergunta da decisão. Gerar de novo sozinho custaria outra chamada (cerca de US$ 0,30) e mais minutos de espera; a pessoa que conhece o processo completa o caminho em segundos. O losango sem texto que só junta caminhos não conta como decisão.

**O que não muda.** O desenho, os três losangos, as setas e as legendas. Fluxogramas já gerados ficam como estão. A conferência não olha nomes de pessoas: não há como o código distinguir um nome de um cargo.

**Conferido.** A conferência aponta "Cliente concorda com o valor?" na primeira geração e nada na segunda; nos 15 fluxogramas antigos gerados por IA, aponta um ("Setor é administrativo?", o caso que a instrução antiga criava). O aviso foi visto na tela local, no computador e no celular, com uma e com duas decisões, com a chamada de geração simulada. Não foi feita uma geração real com a instrução nova, porque não há chave da Anthropic no ambiente de desenvolvimento: o efeito das duas regras se confirma na próxima geração em produção.

## 260. Regras de negócio: a sugestão em que alguém mexeu não é apagada quando a conversa é analisada de novo (16/12/2026)

**Problema (pergunta do Rafael: "enquanto uma regra não foi validada, e eu editar, o que acontece?").** A análise roda toda vez que uma conversa de regras é encerrada, inclusive quando a pessoa volta para completar. Ao gravar, ela apagava todas as sugestões ainda em revisão daquela conversa e punha as novas no lugar. A sugestão que quem confirma tinha editado saía junto, e também a que tinha pedido de ajuste ou estava marcada para perguntar na próxima entrevista. O trabalho de revisão se perdia sem aviso.

**Decisão.**
- **Só sai a sugestão em que ninguém mexeu.** A sugestão que uma pessoa editou, pediu para ajustar, marcou para perguntar ou que recebeu um esclarecimento fica como está. O sinal é a data: toda alteração grava `atualizado_em`, e a sugestão que só a análise gravou tem `atualizado_em` igual a `criado_em`.
- **A análise nova não a traz de volta.** As sugestões mantidas entram no bloco das já sugeridas que a análise recebe, com a instrução de não repetir. No código, a sugestão nova parecida com uma mantida (texto quase igual, ou o mesmo trecho da conversa e o mesmo assunto) é barrada, com a mesma comparação que já valia para as regras descartadas (decisão 109).
- **A lista do que fica é lida na hora de gravar**, e não quando a análise começa: ela leva minutos, e alguém pode ter mexido numa sugestão nesse meio tempo.

**O que não muda.** Regras confirmadas, descartadas e arquivadas nunca foram tocadas pela análise, e continuam não sendo. Sugestões de outras conversas também não. Sem nenhuma sugestão mexida, a regravação é a de antes.

**Limite.** Se a pessoa reescreveu a sugestão a ponto de o texto quase não lembrar o que a análise diria do mesmo trecho, a análise nova pode sugerir a regra de novo, e as duas ficam em revisão para quem confirma descartar uma. Contra as regras confirmadas a comparação continua só na instrução da análise, sem barreira no código.

**Conferido.** 24 verificações com um banco em memória: sai só a sugestão intacta; ficam a editada, a com pedido de ajuste e a marcada para perguntar, com o texto e as marcações; confirmada, descartada, de outra conversa e de outro processo não são tocadas; a mantida não volta com outras palavras; sem sugestão mexida, tudo como antes. No banco real, só leitura: as 28 sugestões da Maia em que ninguém mexeu têm as duas datas iguais, e as 47 confirmadas ou descartadas têm `atualizado_em` posterior. Não foi feita uma regravação real em produção.

## 261. Entrevista de regras: o pedido de quem convidou é perguntado e registrado, mesmo quando não é sobre regra (16/12/2026)

**Problema (Rafael, entrevista de regras da Renegociação).** O convite pedia "Possíveis trabalhos manuais que podem ser automatizados". A Maia recebeu o pedido como observação de quem convidou e não perguntou: em 179 falas e 22,7 minutos, nenhuma trata do assunto; ela repassou 13 regras e encerrou. O resumo e as pendências também não trouxeram nada. Três causas no desenho:
- Na entrevista de regras, só a própria Maia (o modelo de voz) cuidava do pedido. A conferência das anotações antes do resumo final, que cobra o ponto do convite não perguntado, só existe no mapeamento (decisão 168), e o supervisor silencioso das regras (decisão 250) só procurava regra incompleta.
- A instrução tratava o pedido como um assunto de regra, a trazer "quando o assunto dele aparecer". Um pedido que não é sobre regra nunca aparece numa conversa de regras, e o resto da instrução afasta a Maia dele: não mapear, não pedir o passo a passo, ideia de melhoria não é regra.
- A análise dizia que ponto não abordado vira pendência, mas definia pendência como o que falta para fechar uma regra, e descartou o pedido.

**Decisão.** O pedido de quem convidou não fica de fora em silêncio, seja qual for o assunto.
- **A Maia** pergunta também o ponto que não é sobre regra, antes do repasse: uma pergunta com as palavras do pedido, uma ou duas de aprofundamento e a confirmação. É a única parte da conversa de regras em que ela pode perguntar como o trabalho é feito. O ponto não entra no repasse das regras.
- **O supervisor silencioso das regras** passa a cobrar o ponto do pedido que ainda não foi perguntado de forma direta, quando a Maia já percorreu os assuntos ou começou o repasse. É a única pergunta dele que pode não ser sobre uma regra.
- **A análise** registra a resposta no resumo, num parágrafo próprio que começa por "Pedido de quem convidou:", e ela não vira regra. Se o ponto não foi tratado, o parágrafo diz isso e o ponto entra entre as primeiras pendências, escrito como a pergunta a fazer. Assim a pessoa pode voltar para completar (decisão 56) e a Maia faz a pergunta.

**O que não muda.** O resultado da entrevista de regras continua sendo só as regras (decisão 250). As perguntas extras marcadas no convite (decisão 218) continuam valendo só no mapeamento. A entrevista de regras continua sem a conferência das anotações do fim.

**Limite.** O supervisor só olha a conversa quando há fala nova da pessoa: se a Maia for direto ao repasse e a pessoa só confirmar, ele pode não rodar de novo. Nesse caso a pendência da análise é a última rede. A entrevista de hoje da Renegociação não é reanalisada sozinha: a pergunta sobre automação precisa ser feita numa nova conversa.

**Conferido.** Só a montagem: com a conversa real, o pedido chega ao supervisor e à análise, e as três instruções trazem o trecho novo. Não foi feita uma entrevista nem uma análise real com as instruções novas, porque não há chave da Anthropic nem da OpenAI no ambiente de desenvolvimento.

## 262. Análise de regras: como um prazo é contado é regra de negócio, não definição (16/12/2026)

**Problema (Rafael, regras da Renegociação).** A DF-01 dizia "O prazo de noventa dias é contado a partir da parcela mais antiga que está vencida." Não é o significado de uma palavra: é uma regra de contagem de prazo, de que outras sete regras do processo dependem. A análise da conversa de 15/12 a classificou como definição porque a instrução dizia só que definição é "o que um termo quer dizer neste processo" e não tratava do esclarecimento de como um prazo é contado.

**Decisão.** Na instrução da análise, definição passa a ser só o significado de um termo ou de uma sigla, na forma "Termo: significado". Como um prazo, um percentual ou um valor é contado ou calculado (a partir de quando, sobre qual base, o que entra na conta) é regra de negócio: entra na regra que completa ou, quando vale para várias, numa regra à parte. Na dúvida entre os dois tipos, é regra de negócio.

**O que não muda.** As regras já gravadas. A DF-01 da Renegociação é corrigida por quem confirma, trocando o tipo na edição: ela ganha o próximo código RN, e o número DF-01 não é reaproveitado.

**Conferido.** Só a montagem da instrução. Não foi feita uma análise real com o texto novo, porque não há chave da Anthropic no ambiente de desenvolvimento.

## 263. Entrevista de regras: o supervisor cobra a pergunta de comportamento (16/12/2026)

**Problema (Rafael, seção "Regra de comportamento" da Renegociação).** A Renegociação tem 26 regras de negócio, 3 definições e nenhuma regra de comportamento. Nenhuma das 26 é de comportamento: a seção está vazia porque a Maia não perguntou. Nas duas conversas de regras do processo ela não fez nenhuma pergunta sobre como as pessoas devem agir, embora a instrução mande perguntar isso na parte de ampliar a conversa, antes do repasse. Das seis conversas de regras no banco, só duas tiveram a pergunta. É o mesmo passo pulado da decisão 261.

**Decisão.** O supervisor silencioso das regras (decisão 250) passa a mandar a pergunta de comportamento quando a Maia já percorreu os assuntos ou começou o repasse sem ter perguntado como as pessoas devem agir ao executar o processo. Uma pergunta só. Não manda se a pessoa já contou uma regra desse tipo ou já disse que não há.

**O que não muda.** A instrução da Maia, que já pedia a pergunta, e a análise. As regras já gravadas: das quatro regras de comportamento que existem na plataforma, três estão no tipo errado (uma conferência, uma alçada e uma recomendação, todas de novembro), e a instrução atual da análise já classifica esses casos do jeito certo; a correção delas é de quem confirma.

**Limite.** O mesmo da decisão 261: o supervisor só olha a conversa quando há fala nova da pessoa.

**Conferido.** Só a montagem da instrução. Não foi feita uma entrevista real com o texto novo, porque não há chave da Anthropic nem da OpenAI no ambiente de desenvolvimento.

## 264. Painel da Maia em layout novo e custos das entrevistas em reais (16/12/2026)

**Pedido (Rafael, com o desenho da tela).** Refazer o Painel da Maia no layout enviado, aplicar o mesmo desenho ao painel de custos de uma entrevista e aos Custos da Maia da organização, da área e do processo, e mostrar o custo das entrevistas em reais, já que a API da cotação do dólar tem histórico.

**Decisão.**
- **Valores em reais.** Nos três painéis o valor principal é em reais, pela cotação do dólar no dia de cada entrevista (o dia em que ela terminou; sem isso, o dia em que começou ou foi criada), a mesma regra dos Custos da Maia (decisão 257). O dólar fica como apoio no custo total e no preço por minuto, porque é como os serviços cobram. Sem cotação (a API fora do ar e nada guardado), os valores aparecem em dólar e a tela avisa. Abaixo de um centavo aparece "< R$ 0,01".
- **Painel da Maia** (`/app/maia`): seis indicadores em cartões, com o custo total em destaque; a tabela por mês, com a barra de proporção e o selo "Mês atual"; a lista de entrevistas com busca, ordem por data e páginas de oito; e a configuração em dois blocos ("Voz e conversa" e "Análise e resultado"), com o resto recolhido em "Ver apresentação e objetivos da Maia". O seletor de período (todo o período, este mês, mês passado, este ano) filtra os indicadores, os meses e a lista.
- **Painel de uma entrevista** (`/app/maia/[id]`): os quatro custos em cartões (total, voz, consultas e supervisão, análise), a cotação usada, e os indicadores da conversa num cartão próprio.
- **Custos da Maia** (organização, área e processo): o total em destaque e as listas em cartões, com a barra em índigo.
- **Um formato só de dinheiro** (`lib/dinheiro.ts`) e um componente de indicador (`components/maia/Indicador.tsx`) para os três painéis.
- **Servidor.** `/api/maia` devolve, em cada entrevista, o dia do custo e a cotação desse dia; `/api/custos/cotacao?dia=` devolve a cotação de um dia para o painel de uma entrevista. Os dois só para administradores.

**Textos (UX Writing).** O valor do texto do desenho foi mantido, com três ajustes para dizer o que o sistema faz: "Consultas em tempo real" tira dúvidas de conhecimento geral (não consulta as regras do negócio); o acompanhamento "sugere à Maia uma pergunta por vez"; e a conferência antes de encerrar vale só no mapeamento de processo.

**Diferenças em relação ao desenho.** O selo ao lado do título diz "Ativa" quando a voz está configurada no ambiente e "Voz não configurada" quando falta a chave: um selo sempre igual não informaria nada. O ícone de ajustes no cartão da configuração e a frase do rodapé ficaram de fora, porque não levam a lugar nenhum. As colunas Reação e Conexão saíram da lista e continuam no painel de cada entrevista. "Entender os custos" leva à configuração, onde estão os modelos e o preço por minuto.

**Conferido.** Visto na tela local com os dados reais, só em leitura: 26 entrevistas, R$ 112,75 no total, igual ao que os Custos da Maia da organização somam para as entrevistas; busca, período, páginas e ordem por data; painel de uma entrevista com a cotação de 16/12; o diálogo nos três níveis; no computador e no celular, sem rolagem lateral e sem erro no console. O selo "Ativa" só aparece em produção, onde a chave da voz existe.

## 265. Painel de uma entrevista: consultas e recados em lista organizada (16/12/2026)

**Problema (Rafael).** No painel de uma entrevista, as consultas da Maia e os recados do supervisor apareciam em texto corrido: uma lista de marcadores com a pergunta em negrito, a resposta, o tempo e o custo na mesma linha, e as perguntas de cada recado emendadas numa frase só ("1. ... 2. ...").

**Decisão.** O bloco vira o cartão "Consultas e recados", com um item por vez, na ordem da conversa:
- **Tipo** numa etiqueta: Consulta, Recado ou Conferência.
- **Consulta:** o que a Maia foi verificar, em destaque, e a resposta que recebeu, embaixo.
- **Recado e conferência:** as perguntas separadas, uma por linha.
- **Tempo e custo** de cada item à direita, em reais.
- **Filtro** Tudo, Consultas e Recados, quando a conversa tem os dois.
- As vezes em que o supervisor olhou a conversa e não mandou pergunta saem da lista e viram uma linha só no fim, com a contagem e o custo.
- O que falhou aparece com a etiqueta em vermelho e o motivo.

**O que não muda.** Os dados guardados e o diagnóstico da sessão de voz.

**Conferido.** Na tela local, só em leitura, com a entrevista de regras da Renegociação (6 consultas, 4 recados e 2 olhadas sem recado) e com um mapeamento que tem a conferência das anotações; filtro, computador e celular, sem rolagem lateral e sem erro no console.

## 266. Painéis da Maia: indicadores de resultado, detalhes técnicos em linhas e custos sem barra (16/12/2026)

**Pedidos (Rafael).** Incluir mais indicadores, no geral e por entrevista; organizar o bloco que mostra os tokens da análise, que era um parágrafo; e tirar a barra do popup de Custos da Maia, que "não diz nada", com um desenho melhor.

**Decisão.**
- **Painel da Maia, segundo grupo de indicadores ("O que as entrevistas produziram"):** regras de negócio sugeridas, com as confirmadas, as descartadas e as em revisão; etapas mapeadas, com a média por mapeamento; custo por regra confirmada e por etapa mapeada; pendências em aberto e quantas entrevistas tiveram retorno para completar; conversas em mais de uma sessão; e cobertura (processos e pessoas entrevistadas). A lista de entrevistas ganhou a coluna "Resultado" ("20 regras, 20 confirmadas" ou "7 etapas, 1 pendência").
- **Painel de uma entrevista:** o cartão "Resultado da conversa"; no custo total, o custo por regra ou por etapa e o custo por minuto de conversa; "Sessões de voz", com pausa, queda ou retorno; e "Respostas lentas da Maia" no lugar da "Reação da Maia", porque a mediana da reação dá 0,0 s em quase toda conversa e não informava nada. Resposta lenta é a que passa de 2 segundos.
- **Detalhes técnicos em linhas:** a análise ao final (modelo, tokens de entrada e de saída, tempo), as sessões de voz, a abertura da ligação etapa por etapa e os sinais de escuta. Cada um com o rótulo à esquerda e o conteúdo à direita.
- **Custos da Maia sem barra:** as listas viraram tabelas com três colunas, nome, participação no total e valor. A participação em porcentagem diz o que a barra só sugeria. As partes das entrevistas (voz, análise ao final, consultas e supervisão) ficam recuadas sob a linha, com o mesmo alinhamento, e cada recurso tem o seu ícone.
- **Servidor.** `/api/maia` devolve, em cada entrevista, as etapas, as pendências, as regras por situação, se a pessoa voltou para completar e as respostas lentas. Com `?entrevista=`, devolve só os números daquela entrevista, com a cotação do dia. A rota `/api/custos/cotacao`, criada na decisão 264, saiu: o painel da entrevista passou a ler daqui.

**Como cada número é calculado.** Regras: as que saíram de cada conversa, pela situação de hoje; a arquivada conta como confirmada, porque foi confirmada antes. Custo por regra confirmada: o custo das conversas de regras dividido pelas regras confirmadas. Custo por etapa: o custo dos mapeamentos com etapas dividido pelas etapas. Pendências: as perguntas que ficaram em aberto no resultado de cada entrevista.

**O que ficou para depois.** Os três indicadores que dependem de coleta nova: se o pedido de quem convidou foi perguntado, se a pergunta de comportamento foi feita e quantos recados do supervisor a Maia usou (feitos na decisão 267). A barra pequena sob o total de cada mês, no Painel da Maia, veio do desenho enviado e foi mantida (saiu na decisão 267).

**Conferido.** Na tela local, só em leitura, com os dados reais: 76 regras sugeridas (63 confirmadas, 4 descartadas, 9 em revisão), 94 etapas em 14 mapeamentos, R$ 0,57 por regra confirmada, 54 pendências, 14 de 26 conversas em mais de uma sessão, 13 processos e 11 pessoas. A entrevista de regras da Renegociação: 20 regras, R$ 0,45 por regra, R$ 0,39 por minuto, 1 resposta lenta em 60. O diálogo de custos nos três níveis, sem barra. Computador e celular, sem rolagem lateral e sem erro no console.

## 267. Como a Maia conduziu: pedido, comportamento e recados avaliados na análise do fim (16/12/2026)

**Pedidos (Rafael).** Implementar os três indicadores que dependiam de coleta nova (decisão 266); tirar a barrinha sob o total de cada mês, no Painel da Maia; manter os valores em reais, sempre pela cotação do dólar do dia.

**Por quê.** A entrevista da Sara (decisões 261 e 263) mostrou três falhas de condução que o painel não via: o pedido de quem convidou não foi perguntado, a pergunta de comportamento não foi feita e não havia como saber quantas perguntas do supervisor a Maia de fato levou à pessoa.

**Decisão.**
- **Coleta.** A análise do fim da conversa (a mesma chamada, sem custo de outra) passa a responder, em `conducao`: se a Maia perguntou sobre o pedido de quem convidou (todos os pontos, em parte ou nenhum); nas conversas de regras, se ela perguntou de forma direta sobre regras de comportamento; e, para cada pergunta do supervisor que chegou a ela, se ela a fez. As perguntas do supervisor vêm das métricas da conversa (`recados`, as que foram entregues à Maia) e entram no pedido da análise num bloco `<recados>`, numeradas. A instrução diz que a avaliação não muda nada do resto do resultado.
- **Conferência no servidor.** Se o convite não trouxe pedido, a resposta vale "sem pedido", qualquer que seja a da análise; se trouxe e a análise disse que não, vale "não perguntado". Recado conta uma vez só e só com número que existe na lista. O resultado guarda `conducao: { pedido, comportamento?, recados?: { total, feitos } }`.
- **Painel da Maia.** Terceiro grupo, "Como a Maia conduziu": pedido de quem convidou perguntado (com quantos em parte e quantos não), pergunta de comportamento feita (nas conversas de regras) e perguntas do supervisor feitas (em quantas conversas com recado). Respeita o período escolhido.
- **Painel de uma entrevista.** As três primeiras linhas de "Como foi a conversa": pedido de quem convidou, pergunta de comportamento (só nas de regras) e perguntas do supervisor feitas.
- **Entrevistas antigas.** Não são reavaliadas: refazer a análise custaria e poderia mudar o resultado. Ficam fora da conta, e o painel avisa em quantas entrevistas o número foi avaliado. Sem nenhuma avaliada, diz que os números começam com as próximas entrevistas.
- **Barrinha do mês.** Saiu, com o estilo dela: o total do mês já está na coluna.
- **Cotação.** Continua como na decisão 264: cada entrevista em reais pela cotação do dia em que terminou; a de hoje vem da API (guardada por até 30 minutos na memória) e os dias encerrados ficam guardados no banco. Antes de sair a do dia, e nos fins de semana, vale a última publicada. A fonte passou a ser a PTAX do Banco Central na decisão 269.

**Conferido.** 17 verificações sintéticas da condução (a conta dos recados, o pedido sem convite, o bloco nos dois pedidos de análise, as instruções e o esquema) e as 24 das regras. Na tela local: com os dados reais, o grupo aparece com o aviso de que os números começam nas próximas entrevistas; com dados simulados, "1 de 3", "1 de 2" e "6 de 9" no painel e as três linhas no painel da entrevista. Computador e celular, sem rolagem lateral e sem erro no console. A análise de uma conversa real com as instruções novas não foi testada (sem chave da IA no ambiente local).

## 268. Rotina diária que grava a cotação do dólar (17/12/2026)

**Pedido (Rafael).** Criar uma rotina para salvar a cotação do dia. Até aqui, a cotação só era gravada quando alguém abria o Painel da Maia, o painel de uma entrevista ou os Custos da Maia (decisão 264).

**Decisão.**
- **Agendamento.** Um cron da Vercel (`vercel.json`) chama `/api/rotinas/cotacao-do-dolar` todo dia às 03:23 UTC (00:23 em Brasília). À meia-noite a cotação do dia anterior já está fechada (desde a decisão 269 é a PTAX do Banco Central, que sai por volta das 13h10). A Vercel só roda o agendamento na produção.
- **O que a rotina faz.** Busca na API (frankfurter) as cotações dos últimos 60 dias e grava as dos dias encerrados que faltam no banco. Dia já guardado não é regravado, mesmo que a API revise o valor, para o custo de uma entrevista não mudar depois de fechado. O dia de hoje não entra. Fim de semana e feriado não têm publicação, e a tela usa o dia anterior, como antes.
- **Proteção.** A rota fica fora do login (`/api/rotinas/` entra nas abertas do `proxy.ts`), mas só roda com o segredo `CRON_SECRET` no cabeçalho `Authorization`, que a Vercel manda sozinha quando a variável existe no projeto. Sem a variável, responde 503; com segredo errado, 401. A comparação não revela pelo tempo quanto do segredo bateu.
- **As telas continuam iguais.** Elas ainda gravam o que faltar quando abrem. A rotina só garante que o histórico fica completo mesmo sem ninguém abrir.

**Para ligar.** Criar a variável `CRON_SECRET` na Vercel (Production), com um valor aleatório de pelo menos 16 caracteres, e publicar.

**Conferido.** A seleção dos dias (hoje fica de fora, dia guardado não é regravado, valor zero recusado). Na rota local: sem cabeçalho e com segredo errado, 401; com o segredo certo, rodou e gravou 7 dias que faltavam no banco (18/10 a 24/10, antes do primeiro guardado). Nenhuma entrevista é desses dias.

## 269. A cotação passa a ser a PTAX do Banco Central (17/12/2026)

**Pedido (Rafael).** Usar a cotação oficial do dia, que não muda depois, e regravar as cotações já guardadas.

**Por quê.** A pesquisa mostrou que a API (frankfurter, versão 2) devolve, sem filtro, a média de cerca de 45 bancos centrais, cada um publicado num horário. O valor de um dia mudava ao longo do dia e às vezes só fechava no seguinte (o 15/12 foi guardado como R$ 5,7706 e depois a API passou a mostrar R$ 5,7725), e havia valor até no fim de semana. Em 26/10, a média deu R$ 5,25, contra R$ 5,50 da PTAX.

**Decisão.**
- **Fonte.** A PTAX de venda do Banco Central do Brasil, pela mesma API, com o filtro do Banco Central (`providers=BCB`). Ela é apurada em quatro consultas aos bancos, entre 10h e 13h10, sai por volta das 13h10 e não muda mais. Conferido com a fonte do Banco Central (Olinda): os valores batem com a cotação de venda.
- **Fins de semana e feriados.** Sem lista de feriados: a PTAX não sai nesses dias, e a rotina simplesmente não grava nada para eles. Na tela, o dia sem cotação usa a do dia anterior mais próximo, que é a do último dia útil, como é praxe. Antes de sair a PTAX do dia (por volta das 13h10), vale a de ontem.
- **Regravação.** As 60 cotações guardadas (18/10 a 16/12) foram regravadas com a PTAX vigente em cada dia, depois de uma cópia de segurança. Os fins de semana e feriados desse período ficaram gravados com a PTAX do último dia útil (o mesmo valor que a tela usaria). Diferença média de 0,07%; entre os dias com entrevista, a maior foi em 27/11 (2% a menos).
- **Telas.** As notas do Painel da Maia, do painel da entrevista e dos Custos da Maia dizem que os valores estão pela PTAX do Banco Central.

**Conferido.** 4 verificações da seleção dos dias (só dias publicados, hoje de fora, dia guardado mantido, valor zero recusado). Depois de regravar, os 60 dias conferidos com a PTAX vigente.

## 270. A Maia troca sozinha o login e a senha escritos no POP (17/12/2026)

**Pedido (Rafael).** Nas duas revisões da Maia no POP, a que confere a ordem dos passos de uma etapa e a que melhora o texto do passo, ela deve identificar login, senha e outros dados de acesso a sistemas e trocar os valores automaticamente, sem confirmação nem ação da pessoa, que só é avisada. A troca tem de acontecer mesmo que a pessoa feche a janela, cancele ou faça outra coisa, e os dados originais não podem continuar expostos. O POP circula pela empresa e não pode levar esses dados. (No mesmo dia houve duas versões antes desta: a primeira esperava um clique em "Ocultar"; a segunda trocava sozinha, mas só com a janela aberta.)

**Decisão.**
- **Quem encontra.** As duas IAs recebem a mesma instrução (`INSTRUCAO_DADOS_DE_ACESSO`, em `lib/pop/dados-de-acesso.ts`): procurar valores de acesso escritos (usuário ou login, senha, PIN, token, chave de API, código de acesso) e devolver o tipo e só o valor, copiado como está. Nome de sistema, de campo ou de botão ("campo Senha"), instrução sem o valor ("digite a sua senha"), link e e-mail de contato não contam. A instrução vale também para o objetivo do POP, a descrição do processo e o "O que você faz" do perfil, que usam a mesma revisão de texto.
- **Como troca.** Não é a IA que troca: o app troca cada valor por `*********` trecho a trecho do texto, então negrito, cores, listas, tabelas e referências ficam como estão. Só troca o valor inteiro ("4567" não vira asteriscos dentro de "S-45678"). Valor que a IA aponta e não está no texto é ignorado, assim como valor partido pela formatação (metade em negrito), que a troca não alcançaria. Na revisão de texto, a sugestão tem de manter os valores exatamente como estavam e, depois da troca, nenhum pode sobrar; se a IA mexeu num deles, a resposta é descartada e vai para o próximo modelo.
- **Gravada no servidor, antes da resposta.** A tela manda o POP e o lugar do texto (etapa e passo, ou o objetivo). Quando a Maia acha dados de acesso, a rota grava a troca no POP (`protegerNoPop`, em `lib/server/dados-de-acesso.ts`) antes de devolver a resposta. Assim a troca não depende da janela aberta, de a pessoa continuar na página nem de a tela salvar. Ela é feita no lugar apontado e, se o valor não está mais lá (o passo mudou de lugar enquanto a Maia lia), em qualquer passo ou no objetivo onde ele apareça inteiro. Pedir a revisão de um POP passou a exigir poder editar aquele POP.
- **Também na tela.** A tela troca no texto aberto assim que a resposta chega, mesmo com a janela fechada ou outra sugestão pedida, usando o texto de agora (o que a pessoa escreveu enquanto isso fica). Assim o salvamento automático, um segundo depois, não traz o valor de volta. A descrição do processo e o perfil não são POP: neles a troca é só na tela, que salva como sempre.
- **O aviso.** Faixa vermelha clara com o cadeado, sem botão: "A Maia identificou dados de acesso neste passo (login e senha) e realizou automaticamente a substituição por *********, garantindo a proteção dos dados." Na janela da ordem, "nesta etapa", com a lista de passos ("Passo 1.1: login e senha", "Passo 1.3: PIN"). O "Antes" da revisão de texto já aparece trocado. "Manter o meu" mantém o texto da pessoa, já sem os dados. Com a janela fechada antes da resposta, a troca acontece e não há aviso.
- **A exceção às decisões 30 e 237.** Nelas a Maia só sugere e a pessoa decide. Os dados de acesso são a exceção: a troca é feita sem perguntar. A revisão do texto e a nova ordem continuam esperando a pessoa.
- **Limites.** A troca só acontece quando alguém usa uma das revisões da Maia. Na revisão da ordem, a IA lê até 1.500 caracteres de cada passo. Versões já publicadas do POP não são alteradas.

**Conferido.** 31 verificações com uma IA simulada: troca em negrito, lista e tabela, valor inteiro, valor mais longo primeiro, referência intacta, filtro do que a IA aponta, sugestão que altera ou parte a senha (descartada), texto já bom com senha, resposta sem o campo novo, a ordem da etapa e a troca no conteúdo gravado (no passo apontado, no passo que mudou de lugar, no objetivo, sem mexer no original). As 6 verificações antigas da ordem continuam passando pela cascata de modelos. Na tela, com a API simulada, em 1440 e 390 px: as duas faixas sem botão, a troca nos passos, o "Antes" trocado, os pedidos levando o POP e a etapa, a troca com a janela fechada antes da resposta e o salvamento automático sem os dados. Ainda não testado com a IA de verdade, porque a chave da OpenAI não fica no ambiente local.

## 271. Código próprio para cada documento, único na plataforma (17/12/2026)

**Pedido (Rafael).** Como a plataforma vai ter vários clientes, os códigos do processo e do POP não podem entrar em conflito. Formato parecido com `xxx-xxx-xxx`, com prefixo PR para processo e PO para POP. A tela do POP mostrava "Código do processo" e deve mostrar "Código do POP". O card "Resumo" do processo deve mostrar o código. Os códigos que já existem também ganham o formato novo.

**Como estava.** O POP não tinha código próprio: usava o do processo (88 dos 93 POPs; um mesmo código aparecia em até 9 POPs) e mudava quando o POP ia para outro processo. O formato era `XXXX-XXXX`, sorteado e único só dentro da organização.

**Decisão.**
- **Formato.** `PR-XXX-XXX-XXX` para processo, `PO-XXX-XXX-XXX` para POP e `FL-XXX-XXX-XXX` para o fluxograma "como deve ser" (o "como é" continua com o código do processo). Usa 31 letras e números que não se confundem (sem 0/O e 1/I/L).
- **Caractere de conferência.** Oito caracteres sorteados e um nono que confere os outros, como o dígito do CPF: a soma ponderada (pesos 1 a 8) módulo 31. Como 31 é primo, ele acusa qualquer caractere trocado e qualquer par de vizinhos invertido. São 852 bilhões de combinações por tipo. A conta está em `lib/codigo.ts` e, igual, na migração 0048.
- **Único na plataforma inteira**, não só na organização: índice único no banco para processos, POPs e fluxogramas. Se o sorteio repetir (chance desprezível), o app sorteia de novo.
- **O código nunca muda.** O POP que vai para outro processo continua com o seu. A cópia de um POP ganha um código novo.
- **Os existentes.** A migração 0048 troca todos pelo formato novo e guarda o anterior em `codigo_antigo`. A busca de referências acha o documento pelo código atual ou pelo antigo. As versões já publicadas guardam o código da época: o PDF e a página pública de uma versão já publicada mostram o código antigo até a próxima publicação.
- **Busca.** Código com ou sem hífens e espaços ("prk7m" acha "PR-K7M-Q2X-9TB"), nas listas de processos e de POPs e na busca de referências.
- **Telas.** O campo no POP passou a "Código do POP" (também no PDF e na página pública, que diziam "Código do procedimento"). O card "Resumo" do processo ganhou a linha "Código".
- **Sem a migração.** Enquanto a 0048 não for aplicada, o banco recusa o formato novo e o app volta ao de antes (o POP com o código do processo).
- **Ordem para subir.** Primeiro promover o app, depois aplicar a 0048. Ao contrário, o app antigo criaria códigos no formato que o banco novo recusa.

**Conferido.** A migração rodou num Postgres 16 local e descartável, com tabelas iguais às de produção e dados inventados: 2 processos, 10 POPs (9 com o código de um processo) e 3 fluxogramas. Todos ganharam códigos novos válidos, com o antigo guardado. O "como é" ficou com o código do processo, o "como deve ser" e o avulso com FL. Aplicar duas vezes não estraga nada. 5.000 códigos gerados pelo SQL conferidos pela função do app, sem repetição. O caractere de conferência acusou todas as trocas de um caractere e todas as inversões de vizinhos. O helper de inserção volta ao formato antigo sem a migração, sorteia de novo quando o código repete e repassa outros erros. 102 rotas com regra de acesso.

## 272. Relatório da organização em Excel (17/12/2026)

**Pedido (Rafael).** Um arquivo Excel para baixar na tela da organização, com o panorama do estado atual: as áreas, os processos de cada área, os POPs de cada processo, a situação de publicação (publicado, offline ou online), versões, datas, responsáveis e pessoas envolvidas. Estrutura lógica, com integridade e consistência dos dados.

**Decisão.**
- **Onde.** Opção "Baixar relatório" no menu de três pontinhos da tela da organização (primeiro foi um botão no topo; Rafael pediu dentro do menu). Aparece para quem organiza a organização (Gestor) e para administradores. O arquivo sai como `Relatório - Organização - AAAA-MM-DD.xlsx`.
- **Sem login.** O endereço do download aberto direto no navegador, sem login (ou com a sessão encerrada), leva à tela de login e, depois de entrar, à tela da organização, em vez da mensagem técnica. O endereço tem o id da organização, não um código do relatório: ele não dá acesso sozinho, porque cada download confere a sessão e o papel de quem pede.
- **Só o que a pessoa vê.** O relatório traz as áreas, os processos e os POPs que quem baixou pode ver. Se ficou algo de fora, o Resumo avisa. A aba Acessos só sai para quem gerencia os acessos da organização.
- **Abas.** Resumo (totais e uma tabela por área), Áreas, Processos, POPs, Versões (uma linha por publicação de processo ou POP), Pessoas (quem cria, valida, publica, confirma regras, conversou com a Maia ou tem papel dado) e Acessos (papéis dados, acesso padrão, atribuições e administradores).
- **Situação e página pública em colunas separadas.** Situação: Publicado; Publicado, com alterações não publicadas; Não publicado; Arquivado. Página pública: Online, Offline ou Sem página pública. As alterações não publicadas usam a mesma conta das telas do POP e do processo.
- **Ligação entre as abas.** Todas seguem a mesma ordem (área, processo, POP, arquivados no fim do grupo). A aba POPs repete a área, o processo e o código do processo; a aba Versões repete o código do documento. Dá para filtrar e cruzar pelo código.
- **Consistência.** Uma leitura só do banco alimenta todas as abas, com a data e a hora no Resumo. Os totais do Resumo são contados nas mesmas linhas das outras abas: o que ele diz é o que se conta filtrando a aba. Os arquivados ficam fora dos totais e são contados à parte.
- **Formato.** Cabeçalho fixo com filtro em todas as tabelas, datas como data do Excel (hora de Brasília) e texto sempre como texto, para nada virar fórmula ao abrir.
- **Como é feito.** O arquivo .xlsx é montado em `lib/planilha/xlsx.ts`, com o `fflate` que o projeto já tinha; nenhuma biblioteca nova. As abas saem de `lib/relatorio/organizacao.ts` e a leitura, de `lib/server/relatorio-da-organizacao.ts`: poucas consultas grandes, por lotes e paginadas, em vez de uma por processo ou por POP.

**Fora desta entrega.** O texto dos passos dos POPs e das regras de negócio não entra no relatório (das regras, só as quantidades por processo). Relatório por área ou por processo, e agendamento por e-mail, ficam para quando houver pedido.

**Conferido.** 46 conferências com dados inventados: o Resumo bate com a contagem de cada aba, as somas por área batem com os totais, a ordem e as ligações entre abas estão certas e a organização vazia gera arquivo válido. O arquivo abre no LibreOffice com acentos, datas e filtros. Com os dados reais, só lendo: 10 áreas, 52 processos, 93 POPs e 61 versões, iguais ao banco; os 32 POPs e os 8 processos publicados conferidos um a um com a conta das telas, sem diferença; nenhuma versão sem documento, POP sem processo ou processo sem área. Quatro pessoas sem papel de gestor receberam só o que veem e sem a aba Acessos. A rota respondeu em cerca de 4 segundos daqui. Botão conferido em 1440 e 390 px. 103 rotas com regra de acesso.

## 273. E-mails enviados pelo próprio servidor, por SMTP (18/12/2026)

**Contexto.** O serviço externo que entregava o código de login (decisão 50) e os convites para entrevista com a Maia (decisões 53 e 89) foi descontinuado. Sem ele, ninguém recebia o código e os convites ficavam "sem e-mail".

**Decisão.**
- **Envio direto do servidor.** O que o serviço externo fazia passou para o próprio servidor: `lib/server/emails.ts` confere os dados e monta os dois e-mails (modelos `codigo-v1` e `convite-v2`), e `lib/server/carteiro.ts` entrega por SMTP com a biblioteca `nodemailer`. Os arquivos desse serviço saíram do repositório.
- **Serviço de e-mail.** A caixa do e-mail da empresa, no Titan (`smtp.titan.email`, porta 587 com STARTTLS, ou 465). Funcionou em produção no primeiro teste, em 18/12/2026.
- **Variáveis.** `SMTP_HOST`, `SMTP_PORTA`, `SMTP_USUARIO` e `SMTP_SENHA` na Vercel (a mesma caixa para o código e para os convites). Opcional: `SMTP_REMETENTE`. As variáveis `AUTH_MAILER_*` e `CONVITE_MAILER_*` deixam de ser lidas. Sem `SMTP_HOST`, vale `smtp.titan.email`, e sem `SMTP_PORTA`, vale 587.
- **As mesmas regras de antes.** Código só com 6 dígitos e e-mail de qualquer domínio (decisão 148). Convite só para `@meuinc.com.br`, com o botão apontando só para o próprio app (`incflow.vercel.app` ou o host de `INC_APP_URL`, caminho `/app/entrevistas/`). Nome, processo e nota escapados no HTML; assunto sempre numa linha só, sem como injetar outro destinatário.
- **Texto simples junto.** Cada e-mail vai também em texto simples, para quem lê sem HTML, e com os cabeçalhos de e-mail automático (sem "fora do escritório" de volta para a caixa).
- **Falha continua como antes.** Se o envio falhar, o código vai para o log do servidor (decisão 191) e o convite fica "sem e-mail", com o botão de reenviar. O log diz a causa provável: usuário ou senha recusados, ou servidor e porta que não conectam.
- **Limites.** O Titan limita o envio por caixa (de dezenas a centenas por hora, conforme o plano): sobra para código de login e convites. O domínio precisa ter SPF e DKIM do Titan para o e-mail não cair no spam.

**Conferido.** 30 conferências contra um servidor SMTP local: STARTTLS e autenticação, remetente, destinatário, assunto, código no HTML e no texto, nome e nota escapados, tentativa de injetar um Bcc pelo nome do processo, os dois textos de convite, as recusas (domínio, link para fora, http, outro caminho, `javascript:`) sem abrir conexão, o host de `INC_APP_URL`, senha errada e servidor fora do ar. Mensagens de erro sem a senha e sem o código. Depois, envio real em produção com o código de login. TypeScript e build sem erros.

## 274. O custo da Maia fica, mesmo quando a entrevista é excluída (21/12/2026)

**Contexto.** O custo de cada entrevista vinha só das métricas guardadas na própria entrevista. Ao excluir a entrevista, ou o processo dela (que leva as entrevistas junto), o custo sumia do Painel da Maia e do diálogo Custos da Maia. Depois de 17/12, quatro entrevistas saíram assim: o painel caiu de 26 para 22 entrevistas, de 310 para 270 minutos e de US$ 19,85 para US$ 17,30. A cotação do dólar não teve parte na queda.

**Decisão.**
- **Guardar antes de excluir.** Antes de apagar uma entrevista, o servidor grava o custo dela em `uso_da_maia`: uma linha de voz (com a duração), uma da análise e uma por consulta da conversa, com o processo, a pessoa entrevistada e a data da entrevista. A origem de cada linha é o id da entrevista (ou `id#n` na consulta `n`), e uma nova tentativa não repete o que já foi gravado. Vale para excluir a entrevista e para excluir o processo.
- **Sem custo guardado, nada sai.** Se não der para gravar, a exclusão para antes de apagar qualquer coisa e avisa para tentar de novo.
- **Onde o custo aparece.** No Painel da Maia, as entrevistas excluídas entram nas entrevistas realizadas ("N excluídas" ao lado das concluídas), no tempo de conversa, nas consultas, nos custos, nas médias e na tabela por mês. A lista de entrevistas mostra só as que existem, com uma nota de quantas foram excluídas e quanto custaram. Os indicadores de qualidade (regras, etapas, condução) contam só as que existem, porque o resultado saiu junto com a conversa. No diálogo Custos da Maia, o custo volta para a linha das entrevistas do processo. Se o processo também foi excluído, o custo fica na organização, em "Sem processo".
- **Sem contar duas vezes.** Se a exclusão falhar depois de gravar o custo, a entrevista continua contando só pelas métricas dela.
- **O que já tinha saído.** As quatro entrevistas excluídas antes desta decisão (US$ 2,55) não voltam: o custo delas não estava gravado em lugar nenhum.

**Conferido.** 11 conferências com dados inventados nas linhas gravadas: convite que não começou não grava nada, voz com a duração, análise, consultas e supervisão separadas, soma igual ao custo da entrevista, data e processo certos. O filtro que procura o que já foi gravado conferido no banco, só lendo. TypeScript e build sem erros.

## 275. Tela da entrevista mais enxuta: etapas com menu, sem regras de negócio e automação para o gestor (21/12/2026)

**Contexto.** A ficha da entrevista de processo mostrava informações que a Maia não foi orientada a levantar com cuidado: regras de negócio (a entrevista de processo não é feita para isso), números ditos de passagem e a fala literal da pessoa nas etapas candidatas a automação. O cabeçalho repetia o que o cartão de quem foi entrevistado já mostra.

**Decisão.**
- **Cabeçalho.** Com o cartão "Quem foi entrevistado" na tela, o selo "Entrevista concluída" vai para dentro dele e a linha "Entrevista com... · convite de..." sai do cabeçalho. Sem o cartão, os dois continuam no cabeçalho. O texto de apoio abaixo de "Ficha do processo" saiu.
- **Etapas.** Cada etapa tem o menu de três pontinhos ao lado do nome, com "Confirmar etapa" (enquanto falta) e "Editar etapa", que abre o diálogo da etapa. Os botões Confirmar e Editar saíram. A etapa que falta confirmar ganha o selo "A confirmar", no lugar onde fica o selo de confirmada. "Confirmar todas" continua no alto. Uma linha pontilhada cinza liga os números das etapas.
- **O que não aparece mais.** Quem faz, o que a etapa usa (sistemas e ferramentas) e as regras de negócio da etapa. Os dados continuam na ficha, no diálogo de edição e no que a Maia recebe (o fluxograma usa quem faz). Precisa de, resulta em e exceções continuam.
- **Números relatados.** Só aparecem os números que quem convidou pediu nas perguntas extras (retrabalho, espera, tempo de trabalho, tarefas paradas; decisão 218). Nesses casos a Maia tem instrução para perguntar o número. Um número dito de passagem não dá a visão do processo e fica de fora. Os dados continuam guardados.
- **Candidatas a automação.** A análise passa a escrever, para cada etapa, a oportunidade (o que pode ser automatizado ou otimizado e de que forma, para quem decide sobre o processo) e o ganho esperado. A fala da pessoa continua sendo pedida, como base, mas não aparece. As entrevistas já analisadas mostram o motivo que já tinham, sem a fala.
- **Dificuldades relatadas** e o restante da ficha continuam como estavam.

**Conferido.** Tela de uma entrevista concluída e de outra com etapas a confirmar, em 1440 e 390 px, sem rolagem lateral; menu abre, fecha com Esc e abre o diálogo da etapa. TypeScript e build sem erros. A nova forma das candidatas a automação aparece nas próximas análises.

## 276. O que a etapa precisa e o que entrega vão na descrição (21/12/2026)

**Contexto.** Depois da decisão 275, cada etapa da ficha ainda mostrava "Precisa de" e "Resulta em" em linhas separadas, e o diálogo de edição tinha um campo para cada um.

**Decisão.**
- **Na tela e no diálogo.** As linhas "Precisa de" e "Resulta em" saíram da etapa, e os dois campos saíram do diálogo de edição. A etapa mostra o nome, a descrição e as exceções.
- **Na descrição.** A análise passa a escrever a descrição da etapa em uma a três frases, com o que é feito, o que a etapa precisa para começar e o que ela entrega, quando a pessoa disse.
- **Os dados continuam.** O que já estava em "precisa de" e "resulta em" fica guardado e segue no que a Maia recebe (o fluxograma usa). Ao salvar uma correção, esses valores são mantidos como estavam. Nas entrevistas já analisadas, a descrição continua a mesma: o que ela não diz pode ser acrescentado editando a etapa.

**Conferido.** Etapa e diálogo de edição vistos na tela. TypeScript e build sem erros.

## 277. Diálogo da etapa só com nome, descrição e exceções (21/12/2026)

**Contexto.** O produto vai para o mercado, para empresas de segmentos diferentes. Separar e rotular demais o que a pessoa contou (quem faz, usa, regras de negócio) pode atrapalhar fora do contexto de hoje, que é o de uma única empresa. O diálogo de edição da etapa ainda tinha esses campos, com exemplos tirados dessa empresa.

**Decisão.**
- O diálogo de edição da etapa fica com o nome, a descrição e as exceções, o mesmo que a tela mostra (decisões 275 e 276). Os campos "Quem faz", "Usa" e "Regras de negócio" saíram.
- Os exemplos dos campos, que citavam sistema e situação de uma empresa, saíram.
- Os valores que já existem nesses campos continuam guardados e não mudam ao salvar uma correção. A Maia continua recebendo todos.

**Conferido.** TypeScript e build sem erros.

## 278. Situação da etapa abaixo do nome, discreta (21/12/2026)

**Decisão.** Na ficha da entrevista, a situação da etapa ("Confirmada por... em...", "Corrigida por... em..." ou "A confirmar") fica sempre na linha abaixo do nome, como texto pequeno com ícone, sem o fundo de selo. Confirmada e corrigida ficam em verde; a confirmar, em cinza. A descrição da etapa ficou um tom mais escura, na cor do texto principal.

**Conferido.** Etapas confirmadas e a confirmar vistas na tela. TypeScript e build sem erros.

## 279. Adicionar à ficha uma etapa que faltou na conversa (21/12/2026)

**Contexto.** Se a pessoa esquecia uma etapa na entrevista, não havia como incluir: só dava para editar as etapas que a Maia escreveu ou voltar à ligação. O fluxograma nasce das conversas, então uma etapa incluída depois também precisa chegar a ele, sem nada ser publicado sozinho (decisão 128).

**Decisão.**
- **"Adicionar etapa"** no fim da lista de etapas da ficha, para quem já pode corrigir (a pessoa entrevistada, gestores e administradores). O diálogo pede o nome, a descrição, as exceções e a posição (no início ou depois de uma etapa). A etapa entra já confirmada, com "Incluída por (nome) em (data)". Nome repetido é recusado.
- **A Maia confere antes de gravar.** Ela recebe as etapas atuais e a nova, com a posição, e avisa em até três frases se a etapa repete outra, se a posição não combina com as vizinhas, se o texto é o modo de fazer outra etapa ou se o nome é vago. É um aviso, não um bloqueio: a pessoa revisa ou clica em "Incluir mesmo assim". Se a Maia não responder, a etapa entra sem conferência. O custo da conferência entra em "outros" nos Custos da Maia.
- **Aviso sobre o fluxograma.** Se o processo tem fluxograma, depois de incluir a tela avisa que ele não tem a etapa e oferece ir até ele para gerar de novo com a Maia.
- **Etiqueta no fluxograma.** Enquanto houver etapa incluída à mão que o fluxograma não tem, o cartão do As Is no processo mostra a etiqueta vermelha "N etapas novas fora do fluxograma" e uma faixa com os nomes das etapas. O aviso some de duas formas, as duas por ação da pessoa: gerar o As Is de novo a partir das conversas, ou "Marcar como atualizado" (para quem já desenhou a etapa no editor). Publicar continua sendo decisão da pessoa; a etiqueta não bloqueia.
- **Geração do fluxograma.** No material que a IA recebe, a etapa incluída vai marcada como incluída por uma pessoa depois da conversa, para entrar no desenho mesmo sem estar na transcrição.
- **Voltar à ligação.** Se a pessoa voltar para completar a entrevista, a análise refeita mantém as etapas incluídas, como já faz com as corrigidas (decisão 165).
- **Sem migração.** A marca de inclusão e a de "já está no fluxograma" ficam na própria etapa, no resultado da entrevista. A descrição do processo não muda ao incluir.
- **Rotas novas:** `PUT /api/entrevistas/[id]/etapas`, `POST /api/entrevistas/[id]/etapas/conferir` e `GET`/`POST /api/processos/[id]/fluxograma/etapas-novas`, todas na tabela de acesso.

**Conferido.** No navegador, com as gravações simuladas para não mexer nos dados reais: o diálogo, os avisos da Maia, "Incluir mesmo assim", a etapa na posição escolhida com "Incluída por", o aviso do fluxograma, a etiqueta e a faixa no processo em 1440 e 390 px e "Marcar como atualizado". A rota de consulta respondeu no banco real, só lendo. TypeScript e build sem erros. A conferência de verdade pela Maia e a gravação real não rodaram aqui (o ambiente não tem a chave da IA).

## 280. A conferência da etapa nova passa para o GPT-6 Luna, com avisos curtos (21/12/2026)

O primeiro aviso real da conferência (decisão 279) saiu confuso: uma frase longa, com parênteses e duas hipóteses ligadas por "ou". A causa principal era o pedido, que mandava apontar o problema e também dizer onde a etapa encaixaria, sem limite de tamanho nem de forma.

- Cada aviso agora tem no máximo 25 palavras: primeiro o problema, depois uma única sugestão. A instrução proíbe "talvez", "ou", parênteses e hipóteses alternativas, e pede "antes da etapa N" ou "depois da etapa N" para sugerir posição. A etapa que a pessoa inclui é chamada de "a etapa nova". Sem uma sugestão clara, a Maia não avisa.
- No máximo dois avisos, em vez de três.
- Quem confere primeiro é o GPT-6 Luna, com esforço médio, pelo mesmo caminho do "Melhorar com IA" (`completarJson`, com as reservas da Groq). Se nenhum responder, o Claude confere com a mesma instrução. O custo continua no Painel da Maia, em "outros".

## 281. Origem da regra de negócio com ícone: microfone na entrevista, lápis na regra escrita (21/12/2026)

Na lista de regras confirmadas, a origem continua na linha de baixo, com o layout diferente do das etapas. A identificação da entrevista não sai nem troca: o texto "Da entrevista com" dá lugar a um microfone cinza e discreto, seguido do nome da pessoa entrevistada, que continua sendo o link para a entrevista. A regra escrita por uma pessoa mostra um lápis e o nome de quem a escreveu. Os dois ícones ficam no mesmo cinza e tamanho do "Confirmada por" (o texto "Da entrevista com" e "Adicionada por" segue para leitores de tela). A regra escrita já nasce confirmada, então passa a mostrar "Confirmada por [nome] em [data]", como as etapas, em vez de só "Confirmada".

## 282. Novo desenho da aba Entrevistas do processo, e o "·" das regras sem sobra na quebra (21/12/2026)

A aba Entrevistas passou pelo protótipo aprovado, que aproveitou o que fazia sentido de uma referência.

- No topo ficam quatro contadores no padrão da aba Regras: Para revisar, Concluídas, Convites em aberto e Tempo de conversa. "Para revisar" soma as regras sugeridas ainda sem revisão e as etapas a confirmar das conversas concluídas, e o "Em N entrevistas" abre o filtro dessas conversas. Os contadores só aparecem para quem vê as conversas de outras pessoas.
- A lista vira um cartão com o título, as ações (Iniciar entrevista agora e Convidar para entrevista), os filtros por situação (Todas, Para revisar, Concluídas, Convites e, quando há, Arquivadas) e a busca por pessoa, que só aparece a partir de seis entrevistas.
- As colunas são Pessoa (avatar, área e tipo), Entrevista (data e duração, ou o convite e quem convidou), Resultado e Situação. Na conversa de regras, o resultado mostra as regras sugeridas e quantas faltam revisar. Na de processo, mostra as etapas e quantas faltam confirmar. As linhas dividem as mesmas colunas (subgrid) e, em telas estreitas, viram blocos.
- O tipo usa a cor do que a conversa gera: índigo para regras, como o código RN, e azul para processo, como o selo Processo.
- "Ver resultado" e "Abrir" viram links, em vez de botões cheios em cada linha. "Ligar para a Maia" e "Continuar" seguem como botão quando a conversa é da própria pessoa. Reenviar e cancelar convite foram para o menu de três pontinhos.
- Ficaram de fora o selo e o subtítulo acima do título, as frases sob os números, os cartões "Regras sugeridas" e "Etapas do processo", a faixa promocional e a ordenação. A contagem de falas e das dúvidas em aberto também saiu da linha: as dúvidas continuam na tela da entrevista.
- A lista de entrevistas do processo passa a trazer o total de etapas da ficha e as regras de cada conversa ainda para revisar.

Na lista de regras confirmadas, o separador "·" entre a origem, o POP e a confirmação ficava no começo da linha quando o texto quebrava. Agora cada item leva o separador antes dele, e a lista começa um pouco para a esquerda, numa faixa escondida: quem quebra para a linha de baixo tem o separador escondido. Os ícones acompanham a primeira linha do texto.

## 283. Claude Opus 5.6 e Claude Sonnet 5.6 (21/12/2026)

A Anthropic lançou o Opus 5.6 e o Sonnet 5.6, e o Rafael pediu para atualizar a plataforma. Preços lidos na página oficial em 21/12/2026: Opus 5.6 US$ 4 / 20 e Sonnet 5.6 US$ 2 / 10 por milhão de tokens, iguais aos da geração 5.5. A leitura de cache custa 0,05x da entrada.

| Uso | Antes | Agora |
|---|---|---|
| Análise da entrevista (decisão 164) | Opus 4.8 | Opus 5.6 |
| Conferência das anotações (decisão 168) | Opus 4.8 | Opus 5.6 |
| Fluxograma (decisão 255) | Opus 5.5 | Opus 5.6 |
| Consultas no meio da conversa (decisão 59) | Sonnet 5.5 | Sonnet 5.6 |
| Supervisor silencioso (decisão 245) | Sonnet 5.5 | Sonnet 5.6 |
| Reserva da conferência de etapa, quando o GPT falha (decisão 280; a ordem mudou na 284) | Sonnet 5.5 | Sonnet 5.6 |

- **O raciocínio não desliga mais.** Os 5.6 recusam `disabled` e `between_tools` com erro 400. As quatro chamadas curtas, que rodavam sem raciocínio, passam a usar o raciocínio adaptativo com esforço baixo. O raciocínio conta no limite de tokens, então os limites subiram: consultas, supervisor silencioso e conferência de etapa para 4 mil, conferência das anotações para 8 mil e análise para 24 mil. Só se paga o que é usado.
- **Tempo durante a ligação.** Medido no banco com os modelos anteriores: consulta com mediana de 3,8 s e máximo de 5,4 s (limite de 12 s); supervisor silencioso, 3,6 s e 6,5 s (12 s); conferência das anotações, 9,7 s e 12,3 s (25 s). Com raciocínio, o 5.6 pode demorar mais. O tempo real ainda não foi medido e aparece no Painel da Maia.
- **O limite de tempo vale para a chamada inteira.** Antes valia por tentativa, e o SDK tentava de novo depois do estouro, com a pessoa esperando.
- **Resposta fora do formato.** Os 5.6 podem parar com `schema_enforcement_failed`, sem erro HTTP. O motivo da parada passa a ser conferido antes de ler o conteúdo, e a pessoa vê "A Maia devolveu uma resposta incompleta. Tente novamente."
- **Retenção de dados.** O Opus 5.6 exige que a Anthropic guarde os dados por 30 dias. Só muda algo para uma conta com retenção zero contratada, em que a API recusaria o pedido.
- **Como voltar.** As variáveis `INCFLOW_MODELO_ANALISE`, `INCFLOW_MODELO_SUPERVISOR`, `INCFLOW_MODELO_CONSULTA`, `INCFLOW_MODELO_ACOMPANHAMENTO` e `INCFLOW_MODELO_FLUXO` trocam cada modelo na Vercel, sem mexer no código. Se alguma já estiver preenchida lá, vale ela, e não o padrão novo.
- **A conferir com uso real:** a qualidade da ficha e do fluxograma, comparada com a dos modelos anteriores.

## 284. Conferência da etapa nova: o Sonnet 5.6 na frente, o GPT de reserva (21/12/2026)

Pedido do Rafael. A conferência da etapa que a pessoa inclui na ficha (decisões 279 e 280) passa a ser feita primeiro pelo Claude Sonnet 5.6, com esforço baixo. Se ele não responder, entram o GPT-6 Luna e as reservas da Groq, com a mesma instrução. O modelo segue a variável `INCFLOW_MODELO_CONSULTA`.

- **Tempo:** até 20 s para o Sonnet e até 12 s para cada reserva, para caber nos 60 s da rota.
- **Custo:** cerca de US$ 0,005 por conferência com o Sonnet, contra US$ 0,0002 com o GPT-6 Luna. A resposta que não serve também é cobrada e agora entra no Painel da Maia.
- **Revisão dos modelos:** nenhuma chamada do código ficou com modelo antigo. Os nomes antigos que restam são a tabela de preços, que calcula o custo quando uma variável ou a troca automática usa um deles, as regras de compatibilidade em `lib/server/ia.ts` e o histórico em `docs/`. O "Onde mudar" do Painel da Maia e o `.env.example` listam agora todas as variáveis de modelo.

## 285. Voz da Maia no GPT-Live 1.2 (21/12/2026)

A OpenAI lançou o `gpt-live-1.2` em 18/12/2026 e o Rafael pediu a troca. Mudou só o identificador do modelo na abertura da sessão; o endereço (`POST /v1/live/sessions`), a voz `bossa` e as mensagens que o app usa são os mesmos.

- **Preço:** o mesmo do 1.1, US$ 0,05 por minuto de áudio (com vídeo seriam US$ 0,07; a Maia não usa vídeo).
- **O que a OpenAI diz que melhorou:** seguir instruções e a hora de falar, sotaques mais consistentes. Nada sobre latência, transcrição ou português em particular. A novidade principal é o vídeo ao vivo, que não usamos.
- **`speech_eagerness`, para um segundo passo:** ajuste novo, definido na abertura da sessão, de quão cedo o modelo fala numa pausa (`low`, `medium`, `high`; o padrão é `medium`). O `low` dá mais tempo para a pessoa terminar. Fica de fora desta troca para dar para separar o efeito do modelo do efeito do ajuste: primeiro uma entrevista no 1.2 sem ele, depois outra com `low`.
- **Ressalvas:** a OpenAI não garante que a configuração do 1.1 funcione igual no 1.2, e nenhuma ligação real foi feita ainda. O relatório de segurança aponta uma piora em conteúdo violento para menores de 18 anos, que não afeta entrevista de trabalho. Sem data de desligamento do 1.1.
- **A conferir na primeira entrevista:** se a sessão abre, a voz, a transcrição de nomes e siglas, o tempo de reação, as falas por cima, os sinais de escuta ("aham") e se as consultas e a conferência das anotações chegam.
- **Como voltar:** `INCFLOW_MODELO_VOZ=gpt-live-1.1` na Vercel, e publicar de novo.

## 286. Primeira entrevista com os modelos novos: limite de uso da conta e despedida depois da pausa (21/12/2026)

Entrevista de teste do Rafael em produção, de 4 minutos, logo depois da troca para o GPT-Live 1.2, o Opus 5.6 e o Sonnet 5.6.

- **As consultas e o supervisor falharam por causa da conta, não dos modelos.** As três consultas e a única olhada do supervisor voltaram com erro 400 da Anthropic. O registro do servidor mostrou o motivo: "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC." É o limite de gasto mensal configurado na conta. Até ele subir no Console da Anthropic (ou o mês virar), toda chamada ao Claude falha: consultas, supervisor, conferência das anotações, análise e fluxograma. A conferência da etapa nova continua, pelo GPT de reserva. O Opus 5.6 e o Sonnet 5.6 seguem sem nenhuma chamada real concluída.
- **Mensagem própria para esse caso.** O app passa a reconhecer a recusa por limite de uso ou falta de crédito e responde "A Maia está indisponível: a conta de IA atingiu o limite de uso. Avise o administrador.", em vez de "A Maia teve um erro (400). Tente novamente.", que mandava tentar de novo sem chance de dar certo. O mesmo texto fica nos erros da entrevista.
- **Despedida depois da pausa.** A Maia disse a frase da pausa, a pessoa respondeu que era para encerrar de vez e a Maia se despediu com a frase final. O app já contava o silêncio para pausar e ignorou a despedida: a entrevista ficou pausada e sem resultado. Agora a despedida dita depois da pausa vale, e a entrevista encerra. O contrário não muda: depois da despedida, a frase da pausa não desfaz o encerramento.
- **O modelo de cada consulta fica guardado** nas métricas da entrevista (consulta, conferência e supervisor), para dar para conferir qual respondeu.
- **"Ah,am."** O GPT-Live 1.2 transcreveu um "aham" assim, e ele não contava como sinal de escuta. Agora conta.
- **O que a entrevista mostrou do GPT-Live 1.2** (amostra pequena): a ligação abriu, a voz `bossa` valeu, nenhuma fala por cima, reação mediana de 0 s e máxima de 2 s. Foram 8 sinais de escuta em 109 segundos de fala da pessoa, cerca de 4 por minuto, contra 9 por minuto nas entrevistas de 10/12 (o pedido é 3). Quando a consulta falhou, ela disse que não conseguiu verificar e seguiu, como as instruções pedem.
- **Avaliado e descartado:** refazer a chamada no modelo anterior quando o novo recusa o pedido. A causa não era o modelo, e a segunda chamada falharia igual.

## 287. A Maia espera mais nas pausas: `speech_eagerness` em `low` (22/12/2026)

Na entrevista de teste de 21/12 com o GPT-Live 1.2, a Maia atropelou o Rafael durante as perguntas da conferência: emendou a pergunta seguinte enquanto ele ainda respondia, e ele teve de pedir calma. O 1.2 trouxe um ajuste para isso, `session.speech_eagerness`, definido na abertura da ligação: `low` dá mais tempo para a pessoa terminar, `medium` é o padrão e `high` responde mais cedo.

- **Como ficou:** a sessão abre com `low`. A variável `INCFLOW_VOZ_PRESSA` (`low`, `medium` ou `high`) troca na Vercel, sem código. O campo só vai no pedido do GPT-Live 1.2 em diante, e `medium` não é enviado. O Painel da Maia mostra o ajuste em uso.
- **O custo esperado:** ela pode demorar um pouco mais para responder também quando a pessoa já terminou.
- **O que o ajuste não faz, pela documentação:** não muda os sinais de escuta ("aham"), que seguem só pelas instruções, e não pode mudar no meio da ligação.
- **Não testado:** nenhuma ligação real com `low`. Se a OpenAI recusar o campo, a ligação não abre e o erro aparece na tela; a saída é `INCFLOW_VOZ_PRESSA=medium`. Conferir na próxima entrevista se ela ainda entra por cima, o tempo de reação e as falas sobrepostas, contra a entrevista de 21/12 (reação mediana de 0 s, máxima de 3,4 s).
- **Outros pontos da mesma entrevista, registrados sem mudança:** a análise do Opus 5.6 (49 s, US$ 0,21) não apontou uma contradição do entrevistado (o cadastro trava por falta de documento, mas ninguém chega sem documento); a Maia escolheu a pausa quando a pessoa pediu para encerrar; e respondeu "não" quando a pessoa perguntou se o supervisor tinha falado com ela. O Rafael pediu para não ajustar as instruções da Maia por ora.

## 288. Dez perguntas sugeridas também na entrevista de regras (22/12/2026)

O convite de mapeamento já oferecia dez perguntas para quem convida marcar (decisões 218 e 219); o de regras só tinha o campo livre. O Rafael pediu o mesmo nas regras e escolheu dez entre quinze propostas:

1. Que regra todo mundo segue, mas não está escrita em lugar nenhum?
2. Qual regra é mais descumprida hoje? Das últimas dez vezes, em quantas isso aconteceu?
3. Em que situação você precisa decidir sem ter uma regra clara?
4. O que muda nas regras quando o caso é urgente?
5. Alguma regra muda conforme o tipo de cliente, o produto, o valor ou o local? Como?
6. Já aconteceu de duas regras se contradizerem, ou de outra área seguir uma regra diferente? Qual vale?
7. Qual regra gera mais dúvida ou discussão na equipe?
8. Que regra quem está começando costuma errar?
9. Alguma regra mudou nos últimos meses? O que valia antes e o que vale agora?
10. Existe alguma regra que não faz mais sentido ou só atrapalha?

- **O critério:** nenhuma repete o que a Maia já procura sozinha (condições, limites, prazos, exceções, consequências). Elas buscam a regra que a pessoa não lembra de citar.
- **No convite:** a mesma lista recolhida do mapeamento. Cada finalidade tem as suas perguntas e as suas marcas: trocar de finalidade e voltar não perde o que foi marcado, e só vão as da finalidade escolhida.
- **Na conversa:** a Maia faz cada uma quando o assunto aparece ou, no máximo, antes do repasse das regras, uma por vez e com as palavras do processo. A resposta que traz regra é levada até o fundo como as outras. Ao falar de descumprimento, erro ou discordância, ela pergunta da situação, não de pessoas, e não pede nomes. Na última pergunta, só ouve.
- **Supervisor silencioso:** aponta a pergunta marcada que ainda não foi feita quando a conversa está perto do repasse.
- **No resultado:** a lista de regras continua só com regras. O que a pessoa respondeu e não é regra (qual é mais descumprida, qual gera dúvida, onde não há regra clara) vai para um parágrafo do resumo, "Perguntas de quem convidou:", sem nomes de pessoas. De uma regra que mudou, entra só a que vale hoje. Pergunta marcada que não foi feita nem respondida vira pendência.
- **Onde fica guardado:** na mesma linha do contexto da entrevista, sem migração.
- **Não testado:** nenhuma entrevista real de regras com as perguntas marcadas. Marcar as dez alonga a conversa.

## 289. Ritmo da conversa à escolha e uma pessoa por convite (22/12/2026)

**Ritmo.** O `speech_eagerness` (decisão 287) deixa de ser um ajuste escondido e vira uma escolha, com os nomes e os textos do Rafael:

| Opção | GPT-Live | Texto na tela |
|---|---|---|
| Calma (padrão) | `low` | A Maia demora um pouco mais para responder, priorizando uma conversa mais tranquila e sem interrupções. |
| Equilibrada | `medium` | A Maia mantém um ritmo intermediário, equilibrando naturalidade e agilidade na conversa. |
| Ágil | `high` | A Maia responde mais rapidamente, tornando a conversa mais dinâmica, com maior possibilidade de antecipar uma resposta. |

- **Onde:** no convite, quem convida deixa um ritmo escolhido; na tela de ligar, a pessoa entrevistada confirma ou troca. Quem inicia a própria entrevista escolhe nessa mesma tela. Só aparece a explicação da opção marcada.
- **No meio da entrevista:** o ritmo vale a ligação inteira. Para trocar, pausar e continuar.
- **Onde fica guardado:** em `metricas.ritmo`, sem migração. É o da última ligação e aparece nos detalhes da conversa, no Painel da Maia.
- **A variável `INCFLOW_VOZ_PRESSA` saiu**, para não haver dois lugares mandando no mesmo ajuste. Ela não existia na Vercel.
- **Se a OpenAI recusar o campo,** a ligação abre sem ele e o motivo vai para o registro do servidor. Antes, a ligação não abriria.

**Uma pessoa por convite.** Eram até três (decisão 53). As perguntas marcadas, o que a Maia não pode esquecer e o ritmo dependem de quem vai responder. Dos 17 convites na base, todos tinham ido para uma pessoa só. Depois do envio, "Convidar outra pessoa" reabre o convite com as mesmas escolhas, para ouvir várias pessoas sobre os mesmos pontos sem marcar tudo de novo.

**Textos do popup, revistos pelo Rafael no mesmo dia:** "Como o processo funciona" (etapas, atividades realizadas, pessoas responsáveis, sistemas utilizados e informações necessárias em cada etapa) e "Quais são as regras do processo" (critérios, condições, prazos, limites e exceções que devem ser seguidos durante o processo). Saiu a linha "A pessoa pode trocar antes de ligar."; a troca continua possível.

**Não testado:** ligação real em nenhum dos três ritmos.

## 290. O ritmo da conversa no Painel da Maia (22/12/2026)

A voz é cobrada por minuto de ligação, com o silêncio incluído: se a Maia espera mais para responder, a ligação dura mais. Pelas 19 entrevistas de mais de 2 minutos na base (14,7 minutos, US$ 0,73 de voz e 45 respostas da Maia em média), cada segundo a mais por resposta custaria uns US$ 0,04 por entrevista, 5% da voz. É uma conta sobre uma espera suposta: não havia entrevista com ritmo registrado.

- **Bloco "Ritmo da conversa"** no painel, com os três ritmos lado a lado: entrevistas, tempo de voz, custo de voz, demora da Maia para responder, custo da espera e falas por cima por minuto. Respeita o período escolhido.
- **Custo da espera:** o tempo até a Maia responder, pelo preço do minuto de voz. É o número que compara os ritmos: a duração total depende mais do processo e da pessoa. A demora sai dos horários da transcrição, que são aproximados.
- **Um registro por ligação:** `metricas.ligacoes` guarda, para cada ligação, o ritmo que valeu, a duração, as respostas, a espera e as falas por cima. Quem pausa e volta em outro ritmo conta em cada um, só com aquela parte. Sem migração. Se a ligação abriu sem o ajuste, porque a OpenAI recusou o campo, ela não entra em nenhum ritmo.
- **As entrevistas anteriores ficam de fora,** porque não têm ritmo. As excluídas também: o custo delas continua nos totais (decisão 274), mas o ritmo sai com a conversa.
- **Nos detalhes de cada conversa,** o ritmo aparece na ordem das ligações ("Calma, depois Ágil").

## 291. Sai a informação de falas por cima da Maia (22/12/2026)

O Rafael avaliou que as falas por cima não são um indicador: falar e ouvir ao mesmo tempo é característica do GPT-Live. A informação sai de toda a plataforma:

- **Painel da Maia:** a coluna do bloco "Ritmo da conversa" (decisão 290) e a medida "Falas por cima da Maia" nos detalhes de cada conversa.
- **Conversa transcrita e o arquivo baixado:** a marca "(por cima da Maia)" ao lado da fala.
- **Métricas:** a contagem deixa de ser calculada e guardada. As que já estão no banco ficam lá, sem uso.

**O que continua, sem aparecer:** a transcrição enviada à análise ainda marca a fala dita junto com a Maia, porque costuma ser uma correção e vale mais que o que foi dito antes.

## 292. Aviso de possível erro de digitação em nomes de tela (22/12/2026, trocada pela 293 no mesmo dia)

Num passo com os campos "DATS PAGTO INICIAL" e "DATA PAGTO FINAL", a melhoria com a Maia (GPT-6 Luna) corrigiu a frase e deixou o "DATS" sem dizer nada. Não foi falha do modelo: a regra manda manter igual o que está em MAIÚSCULAS ou entre aspas, que costuma ser o nome exato na tela, e uma segunda conferência descarta a sugestão que mexe nesses nomes (decisão 30). A Maia não vê o print, e o nome pode estar assim no sistema.

- **O nome continua sem correção automática.** A Maia aponta o que parece erro de digitação, e a pessoa confere.
- **O aviso, com a redação do Rafael:** O campo "DATS PAGTO INICIAL" pode conter um erro de digitação. Como existe também o campo "DATA PAGTO FINAL", confira a informação diretamente na tela antes de prosseguir. Sem outro nome para comparar, sai só o pedido de conferência.
- **Onde aparece:** em "Para conferir", separado de "O que mudou", mesmo quando não há mudança no texto. Vale para passo, objetivo do POP, descrição do processo e perfil.
- **Quem escreve a frase é o app** (`lib/pop/digitacao.ts`); a Maia só devolve o tipo, o nome e o nome parecido. O app confere se os dois existem no texto ou nos passos vizinhos, descarta o que ela já corrigiu, nunca cita dado de acesso (decisão 270) e mostra no máximo três avisos.
- **Para não virar ruído:** abreviação (PAGTO, QTD), sigla, código, palavra em outro idioma e falta de acento em MAIÚSCULAS não geram aviso.
- **Não testado:** o GPT-6 Luna de verdade com a instrução nova; o teste usou respostas simuladas.

## 293. A Maia corrige erro de digitação também em nome de tela (22/12/2026)

O Rafael preferiu a correção direta ao aviso da decisão 292, sem comparar campos. O aviso "Para conferir" sai.

- **Instrução:** corrigir todos os erros de digitação e de ortografia. O nome de tela, campo, botão, menu, aba ou opção com erro evidente de digitação também é corrigido, mesmo em MAIÚSCULAS ou entre aspas ("DATS PAGTO INICIAL" vira "DATA PAGTO INICIAL").
- **"O que mudou" diz qual nome mudou** e pede para conferir na tela, porque a Maia não vê o print e o nome pode estar escrito daquele jeito no sistema. A troca só vale se a pessoa usar a sugestão.
- **A conferência dos nomes continua** (`lib/pop/termos-protegidos.ts`), agora com essa exceção: só passa a correção que a Maia declarou e que muda até duas letras por palavra. Código, número, sigla e nome com maiúscula no meio (eSocial) não entram na exceção; nome mudado sem declarar segue descartando a sugestão.
- **Continuam como estão:** abreviação (PAGTO, QTD), sigla, código, nome de sistema e falta de acento em MAIÚSCULAS, comum em telas de sistema. No texto normal, a acentuação é corrigida como antes.
- **Não testado:** o GPT-6 Luna de verdade com a instrução nova; o teste usou respostas simuladas.

## 294. Fluxograma a partir de quantas conversas forem precisas (22/12/2026)

O diálogo de gerar o fluxograma com a Maia aceitava no máximo cinco conversas (decisão 63). Num processo com seis, a sexta ficava bloqueada sem explicação. O limite sai da tela e do servidor.

- **Todas vêm marcadas**, como antes vinham as cinco primeiras. Quem gera desmarca as que não ajudam.
- **Aviso no rodapé**, ao lado dos botões, só quando há mais de uma conversa: a quantidade marcada e "Quanto mais conversas, maior o tempo e o custo da análise da Maia."
- **O que ainda limita é o tempo:** a geração tem até 5 minutos. Se as conversas não couberem, a mensagem diz o que fazer: "A Maia não conseguiu ler todas as conversas de uma vez. Desmarque algumas e gere de novo."
- **Referência:** as cinco gerações registradas, de 16 a 21/12, custaram de US$ 0,12 a US$ 0,33. Uma conversa típica tem uns 15 mil caracteres.
- **Não testado:** geração real com mais de cinco conversas.

## 295. Losango paralelo: legenda e uso correto (22/12/2026)

O Rafael apontou que o losango paralelo ("+") não tinha texto explicativo na biblioteca do editor e que, no fluxograma da Renegociação, um deles tinha uma saída só.

**O que a análise mostrou.** O "+" tem dois usos com o mesmo símbolo: abrir caminhos (uma entrada, várias saídas) e juntar (várias entradas, uma saída). O de uma saída era a junção, forma válida, mas sem nada que dissesse isso a quem lê. O conteúdo é que não se sustenta: a junção faz "Acompanhar pagamento da entrada" esperar "Fazer última assinatura do termo", e nenhuma das conversas diz que há essa espera (a última assinatura é "só pra finalizar mesmo").

- **Legenda no desenho gerado** (completa a decisão 258): "Todos os caminhos são seguidos simultaneamente" no que abre e "Continua quando todos os caminhos terminarem" no que junta.
- **Biblioteca do editor:** o Paralelo ganha a legenda e há um elemento novo, "Paralelo (junção)". O Exclusivo e o Baseado em evento passam a trazer a legenda que o desenho gerado já tinha. A legenda é filha do losango: acompanha quando ele é arrastado e pode ser editada ou apagada. Condicional e Inclusivo seguem sem legenda.
- **Instrução da Maia:** abrir só quando o texto diz que as etapas acontecem ao mesmo tempo ou que uma não espera a outra; juntar só quando a etapa seguinte precisa de todos os caminhos, senão o outro caminho termina no próprio "fim"; saídas de uma decisão nunca se juntam num paralelo.
- **Conferência depois da geração** (`arrumarParalelos`, em `lib/fluxo/conferir.ts`): sai o paralelo com uma entrada e uma saída, e o que junta caminhos que nenhum paralelo ou inclusivo abriu. Quem chegava nele liga direto na etapa seguinte.
- **O limite da conferência:** ela não percebe a junção que tem a forma certa e o sentido errado, como a da Renegociação. Isso depende da instrução.
- **Fluxogramas já salvos ficam como estão.** "Refazer no padrão INC" traz as legendas, mas mantém a junção, porque parte do que a Maia gerou antes.
- **Conferido:** desenho e folha da biblioteca no visualizador do draw.io, e os 124 testes do importador. Não testado: arrastar os elementos dentro do editor e uma geração real com a instrução nova.

## 296. A esfera nova da Maia (22/12/2026)

O Rafael trouxe a referência de um círculo de cores em que só o interior se mexe, e pediu para testar em HTML antes. Viu a esfera em duas cores e dois fundos, e depois uma versão com traços brancos, que descartou.

- **Como ficou:** um círculo com os rosas da Maia (decisão 96), granulado fino e fundo claro no lugar do azul-escuro. A malha com partículas saiu.
- **A borda nunca se mexe.** A voz da Maia agita só o interior: as cores correm mais rápido, se dobram mais, o centro acende a cada sílaba e uma onda de luz corre para fora. O movimento é mais forte que o do teste, a pedido dele.
- **O que não muda:** a esfera reage só à voz da Maia (decisão 86); enquanto a pessoa fala, fica quase parada.
- **Técnica:** WebGL direto, sem biblioteca nova. Se o navegador não tiver WebGL, ou perder a placa de vídeo no meio, fica o círculo parado com as mesmas cores. Quem pede menos movimento no sistema vê uma versão mais lenta.
- **Tela de espera do resultado:** usa a mesma esfera e também passou para o fundo claro.
- **Ícone ao lado do nome da entrevista:** o quadrado preto com o anel deu lugar à mesma esfera, pequena e parada (`public/maia-esfera.webp`, um quadro do próprio desenho).
- **Não testado:** ligação real, com a voz da Maia de verdade.

## 297. Gravação da entrevista em pedaços de 5 segundos (22/12/2026)

Num teste, o Rafael atualizou a página duas vezes logo depois de ligar (3 s e 7 s de ligação). A conversa escrita das três partes ficou guardada e na ordem, mas a gravação das duas primeiras se perdeu: o primeiro pedaço só era enviado aos 10 s (decisão 173). Ele pediu pedaços de 5 s.

- **O que mudou:** o navegador passa a enviar a gravação a cada 5 s. Ao atualizar ou fechar a página, perde-se no máximo o pedaço que estava sendo gravado ou enviado.
- **O resto fica igual:** a junção dos pedaços, o envio da gravação inteira quando a sessão termina bem e o tamanho dos arquivos. As URLs de envio continuam vindo de 30 em 30 (agora 2 minutos e meio).
- **Limite:** uma ligação que dura menos de 5 s continua sem gravação.
- **Verificado:** no Chromium, com o microfone simulado, o primeiro pedaço sai aos 5 s e a junção dos pedaços toca. Falta uma ligação real.

## 298. Tempo e frequência abaixo da Identificação, com limites de horas e minutos (22/12/2026)

O Rafael pediu para tirar o tempo e a frequência da coluna lateral do POP. O layout foi validado em protótipo, na proporção dos outros cartões.

- **Onde:** um cartão próprio na coluna principal, entre a Identificação e o Objetivo. Tempo à esquerda, frequência à direita, e uma faixa de resumo embaixo ("1 hora e 52 minutos por execução → a cada 2 meses"). Com algo em branco, a faixa diz o que falta. O índice "Nesta página" ganha o item.
- **Limites:** horas de 0 a 23 e minutos de 0 a 59. O campo não aceita o que passa disso: o dígito a mais não entra e o valor anterior fica. Embaixo aparece o motivo, em texto discreto, até a próxima alteração do tempo (não some ao sair do campo, para ninguém deixar "2" pensando que ficou "26"): "Horas vão até 23. 26 horas são 1 dia e 2 horas." Substitui a conversão automática dos minutos (decisão 213). A primeira versão aceitava digitar e mostrava erro em vermelho; o Rafael pediu para bloquear.
- **Número da frequência fora de 1 a 999:** não é salvo e impede publicar; o botão Publicar leva ao campo.
- **POP salvo antes com horas acima de 23:** aparece com o tempo equivalente (1 dia, 999 horas e 59 minutos vira 42 dias, 15 horas e 59 minutos). Nada muda no banco até alguém editar o tempo.
- **Dia de 24 horas:** a conta usa o dia corrido, não a jornada de trabalho.
- **Quem só vê o POP:** o cartão mostra os dois valores, sem campos.

## 299. Etapas do processo em texto, na página e em PDF (23/12/2026)

O Rafael pediu um PDF com as etapas do processo, juntando várias entrevistas. Na conversa, ele notou que a página do processo não tinha essa informação. Por isso as etapas passaram a fazer parte do processo, e o PDF é uma forma de levá-las. O desenho foi validado em protótipo.

- **Papel de cada material:** a descrição diz o que é o processo; as etapas, como ele acontece e quem faz; o fluxograma, os caminhos e as decisões; o POP, como executar. As etapas são para quem precisa entender o processo ("A equipe confere o contrato"), e não dão ordens.
- **Etapa e subetapa:** cada uma tem nome, quem faz (equipe ou cargo, com o setor) e um texto curto. A subetapa existe quando outra equipe faz uma parte da etapa ou quando há um desvio.
- **Onde aparecem:** na Visão geral, entre a descrição e o fluxograma, em lista recolhida (as subetapas ficam dentro da etapa aberta); na página pública, na prévia e nas versões, abertas e no desenho do PDF. Vão para a página pública só quando alguém publica o processo, e entram na conta de "Alterações não publicadas" e na cópia do processo.
- **Como a Maia gera:** a pessoa marca as conversas (sem limite) e, se quiser, o fluxograma As Is e os POPs que ela vê. O Claude Opus 5.6 junta tudo, tira repetições, põe em ordem e aponta onde as fontes não concordam. O GPT-6 Luna reescreve os textos em linguagem simples. Se ele mudar um número, perder um item ou citar uma pessoa, o texto dele é recusado e fica o do Claude.
- **Conferência antes de salvar:** nada é gravado sem a pessoa ver. Ela responde às divergências (ou escolhe "Não informar") e decide se troca a descrição pela sugestão curta. A descrição é uma só, a mesma na página e no PDF.
- **Gerar de novo:** o que alguém editou ou incluiu à mão é mantido; o resto é substituído.
- **Sem nome de pessoa:** a Maia usa o cargo ou o setor. Ao salvar, o servidor procura os nomes das pessoas cadastradas; se achar, avisa, e a pessoa corrige ou confirma que não é um nome.
- **PDF:** textura no topo (imagem enviada pelo Rafael), logo da INC e a fonte da plataforma (Plus Jakarta Sans, licença aberta, em `templates/processo/fontes`). O desenho das etapas está na decisão 300. É montado na hora, sem IA. Na página pública, sai a versão publicada.
- **Custos:** entram no painel como "Etapas do processo".
- **Banco:** coluna `processos.etapas` (migração 0049). Sem ela, a seção não aparece e o resto segue igual.
- **Verificado:** geração com respostas de IA simuladas sobre conversas reais, telas a 1440 e 390 px e PDF com casos extremos. Falta a primeira geração de verdade, que depende da migração e das chaves de produção.

## 300. Desenho do PDF das etapas do processo (23/12/2026)

O Rafael validou o desenho das etapas no PDF em vários exemplos, antes de qualquer mudança no código. Nasceu só para o PDF; a página pública, a prévia e as versões passaram a usar o mesmo desenho na decisão 303. A lista da página do processo segue como na decisão 299.

- **Número:** fica num círculo branco com sombra, em azul-marinho.
- **Título da etapa:** fica num cartão branco de cantos arredondados, com a mesma sombra do número.
- **Equipe:** em azul, com o ícone de pessoa. A palavra "PROCESSO", no topo, usa o mesmo azul.
- **Linha:** feita de pontos redondos, com o mesmo espaço entre eles. Desce de uma etapa à outra e termina numa seta que aponta para o próximo número.
- **Subetapa:** o caminho sai da linha numa curva suave e termina num círculo vazio ao lado do nome. Na última subetapa do processo, a linha acaba nela.
- **Sombra:** a referência do Rafael foi a "shadow-medium" (cinza neutra, curta e caída para baixo). Um contorno cinza bem claro mantém o cartão e o círculo visíveis na página branca e na impressão.
- **Quebra de página:** nenhuma etapa ou subetapa fica dividida entre duas páginas. O título "Etapas do processo" não fica sozinho no fim da página. A regra de quando a etapa leva as subetapas junto mudou na decisão 301.
- **Como é feito:** o pdfmake não tem sombra, ponto redondo nem curva. O texto é montado normalmente e o resto é desenhado no fundo da página, nas posições medidas (`lib/processo/pdf.ts`). A sombra é uma pilha de formas quase transparentes, para sair igual em qualquer leitor de PDF.
- **Verificado:** o exemplo aprovado e casos extremos (40 etapas com subetapas, descrição longa, sem descrição, etapa só com o nome, nomes de mais de uma linha, emoji e símbolos).

## 301. Etapas do processo: resposta no lugar certo do texto e página do PDF mais bem aproveitada (23/12/2026)

Dois ajustes depois da primeira geração de verdade, no processo de Renegociação (10 etapas e 8 subetapas a partir de 4 conversas, US$ 0,33). A conferência com as conversas mostrou os fatos certos e nenhum nome de pessoa.

- **O que estava errado no texto:** a resposta escolhida numa divergência era colada no fim do texto da etapa. Na etapa do boleto, o prazo do banco apareceu depois de "Por fim".
- **Lacuna no texto:** o Claude deixa o ponto em dúvida fora do texto e marca o lugar dele com uma lacuna (`{{A}}` para a primeira divergência, `{{B}}` para a segunda). A frase de cada opção é escrita para aquele lugar. Ao conferir, a lacuna vira a frase escolhida; em "Não informar", ela some.
- **O que continua igual:** sem lacuna no texto (etapa editada por uma pessoa, ou a Maia não marcou), a frase entra no fim, como antes.
- **Só o ponto em dúvida sai:** o que as fontes contam do mesmo jeito continua no texto. Na primeira geração, o prazo de um banco ficou de fora junto com os que estavam em dúvida.
- **GPT-6 Luna:** recebe o texto com a lacuna e precisa mantê-la. Se ele perde, repete ou inventa uma lacuna, só aquele item fica com o texto do Claude.
- **A lacuna nunca aparece:** a lista de "Confira antes de salvar" já mostra o texto com as respostas escolhidas, e muda quando a pessoa troca a resposta. O servidor tira qualquer lacuna que chegar para salvar.
- **PDF, quebra de página:** a etapa leva só a primeira subetapa junto, e só quando as duas são curtas (até um terço da página). As outras subetapas seguem na página seguinte quando não cabem. Antes, a etapa ia inteira com todas as subetapas, e a primeira página da Renegociação ficou com uma etapa e quase metade em branco.
- **Verificado:** geração com respostas de IA simuladas sobre as conversas reais (Luna aceito, Luna sem a lacuna, Luna mudando número e Luna fora do ar), a janela de conferência a 1440 e 390 px e o PDF com as etapas reais e os casos extremos. Falta ver, numa geração de verdade, se o Claude põe a lacuna no lugar certo.

## 302. Etapas do processo: revisão do que entrou em 23/12 (23/12/2026)

A pedido do Rafael, tudo o que entrou no dia (decisões 299 a 301) foi revisado: três leituras independentes (servidor, telas e PDF), a conferência de cada achado e os testes de novo. Nenhuma falha grave. O que foi corrigido:

**Geração com a Maia**
- **Regras de negócio:** as instruções passaram a dizer como ler as conversas, como já acontece no fluxograma. Só as regras da lista valem; o que a pessoa disse numa conversa de regras e não virou regra da lista (descartada ou de acesso restrito) não entra em texto nenhum, e regra sugerida não é escrita como fato. Também ficou dito que o que foi falado depois vale sobre o de antes e que etapa corrigida por uma pessoa vale como está.
- **Proposta sempre salvável:** quem salva a proposta usa como referência as etapas de quando ela foi gerada. Antes, se outra pessoa tinha salvado depois de a página abrir, a geração era paga e recusada no fim.
- **Lacuna só entre frases:** a lacuna que a Maia puser no meio de uma frase sai, e a resposta entra no fim. Tirar a lacuna não junta mais palavras ("arquivo .xml") nem mexe em texto que não tem lacuna.
- **Limites:** com as etapas editadas de volta, a proposta podia passar de 40 etapas ou 12 subetapas e não dava para salvar. Agora sai o que a Maia escreveu, do fim para o começo. Etapa editada que a Maia repete entra uma vez só.
- **Reescrita do GPT:** um nome que já estava no texto do Claude não recusa mais a reescrita (antes, três modelos eram pagos e descartados). Um número mudado recusa só aquele item. A reescrita usa o tempo que sobrou da leitura, para a rota não estourar os 300 s.
- **Material grande demais:** a mensagem diz para desmarcar conversas ou os POPs, em vez de "tente novamente" ou "tente uma gravação menor".
- **Intervalo de números:** "10–15 dias" virava "10, 15 dias"; agora vira "10 a 15 dias".
- **Fluxograma como fonte:** o texto do evento que fica ao lado da forma entra junto, e uma forma sem texto (onde o caminho se divide ou se junta) ganha um nome, para a sequência não se partir.

**Gravação**
- **Duas pessoas ao mesmo tempo:** a gravação só acontece se as etapas ainda forem as que foram lidas; a segunda é recusada em vez de apagar a primeira.
- **Nome de pessoa:** a conferência não depende mais de como o nome foi cadastrado ("JOSÉ LIMA" ou "josé lima").

**Telas**
- **Janela de editar etapa:** fechar com texto digitado pergunta antes; selecionar texto e soltar fora não fecha; salvar sem mudar nada não grava nem marca a etapa como editada; mudar só a posição não marca.
- **Teclado:** nas duas janelas, o foco entra, o Tab não sai, Esc fecha e o foco volta para o botão que abriu.
- **Proposta protegida:** atualizar ou fechar a aba durante a geração ou com a proposta na tela pede confirmação.
- **Descrição:** a descrição escolhida é gravada junto com as etapas (antes, sair da página no segundo seguinte deixava as etapas sem ela).
- **Textos e desenho:** o aviso de nome de pessoa diz o que fazer em cada caso; títulos da janela no tamanho certo; texto longo não estoura a janela no celular; botões pequenos com 44 px no celular.

**PDF**
- **Descrição com tabela:** a linha mais alta que a página sumia inteira; agora continua na página seguinte. Tabela de cinco colunas ou mais cabe na largura (a letra diminui).
- **Negrito com símbolo:** um trecho em negrito ou itálico com um símbolo fora da fonte (≤, por exemplo) perdia a formatação.
- **Sinais sem fonte:** o que nenhuma das duas fontes tem sai, em vez de virar um quadrado. A lista do que cada fonte tem foi lida dos arquivos.
- **Detalhes:** nome comprido não é cortado no rodapé; folga de 1 pt na conta das quebras; a medida segue certa num documento enorme.
- **Rotas:** cada PDF lê só o que usa (antes, lia também o fluxograma, os POPs, as versões e o mapa). Num erro inesperado de download, a mensagem interna fica só no registro do servidor.

**Ficou como está, para decidir**
- A sugestão de descrição da Maia vem marcada ao gerar. Com uma descrição formatada, quem salva sem olhar a troca por texto simples. Alternativas: vir marcado "Manter a atual" ou exigir a escolha.
- A página pública e a prévia seguem com o desenho da decisão 299; o PDF tem o da 300.
- O PDF público não tem cache nem limite de pedidos, como o PDF público do POP.
- A conferência de nomes lê até mil pessoas cadastradas.

**Verificado:** geração com IA simulada sobre as conversas reais (68 conferências), funções de texto (26), gravação sem tocar o banco (9), janelas no navegador a 1440 e 390 px (57), PDFs dos casos anteriores iguais aos de antes e os casos novos (tabelas, símbolos, nome comprido), checagem de tipos e build.

## 303. Etapas do processo: os pontos que a revisão deixou para decidir (23/12/2026)

O Rafael mandou ajustar todos os pontos que a revisão (decisão 302) tinha deixado em aberto.

- **Descrição ao gerar:** com uma descrição já escrita, vem marcado "Manter a atual". Trocar pela sugestão da Maia passa a ser uma escolha de quem confere, porque a troca perde a formatação. Sem descrição, a sugestão entra como antes.
- **Página pública, prévia e versões:** as etapas usam o desenho do PDF (decisão 300): número em círculo com sombra, título em cartão, quem faz em azul, linha de pontos redondos com seta até a próxima etapa e subetapa saindo numa curva até um círculo vazio. A lista recolhida da página do processo não mudou.
- **PDF público:** cada endereço pode pedir 30 PDFs a cada 5 minutos (o mesmo contador do login), e o PDF já montado fica 10 minutos na memória do servidor. A página no ar continua sendo conferida a cada pedido: fora do ar ou arquivado, o PDF não sai, mesmo guardado. Publicar de novo troca o documento na hora.
- **Lista de conversas:** nas janelas de gerar as etapas e de gerar o fluxograma, a lista se atualiza quando a pessoa volta para a aba. A conversa que ficou pronta entra marcada, e o que a pessoa tinha desmarcado continua desmarcado.
- **Conferência de nomes:** lê todas as pessoas cadastradas, em páginas de mil.
- **Etapa 6 da Renegociação:** o texto salvo tinha a frase dos bancos depois de "Por fim". A pedido do Rafael, as mesmas frases foram postas em ordem, pela gravação normal das etapas, e a etapa ficou marcada como editada.
- **Verificado:** janelas no navegador a 1440 e 390 px (65 conferências), o PDF público com banco simulado (11), a página pública nas duas larguras, checagem de tipos e build.

## 304. PDF público do POP: limite de pedidos e documento reaproveitado (23/12/2026)

A pedido do Rafael, o PDF público do POP ganhou o mesmo cuidado do PDF público do processo (decisão 303).

- **Limite:** cada endereço pode pedir 30 PDFs de POP a cada 5 minutos. A contagem é separada da do processo.
- **Reaproveitamento:** o PDF já montado fica 10 minutos na memória do servidor. Montar o PDF do POP é o mais pesado dos dois, porque baixa os prints: num POP com 30 prints, o segundo pedido caiu de 3,1 s para 0,4 s.
- **O que continua a cada pedido:** a conferência de que a página do POP está no ar, os arquivos que ainda valem e a situação das referências do texto. Se qualquer um deles mudar, ou se o POP for publicado de novo, o PDF é montado outra vez.
- **Memória:** até 12 documentos e 48 MB no total; um PDF maior que 12 MB não é guardado.
- **Verificado:** com um POP publicado de verdade (só leitura; a contagem do limite foi simulada), o PDF público do processo de novo, checagem de tipos e build.

## 305. Etapas na página do processo: a ponta do caminho como no PDF e uma linha entre as subetapas (23/12/2026)

Pedido do Rafael, para quem edita reconhecer na tela o que vai sair no PDF.

- **Ponta do caminho:** na lista de etapas da página do processo, a seta até a subetapa deu lugar ao desenho do PDF: a curva de pontos redondos e o círculo vazio ao lado do nome. O desenho é um só (`components/processo/Galho.tsx`), usado aqui e na página pública.
- **Linha sutil:** cada subetapa começa com uma linha fina, mais curta e mais clara que a que separa as etapas.
- **Ícone de quem faz:** num nome de equipe com mais de uma linha, fica na primeira.

## 306. Etapas na página do processo: layout novo e subetapas numeradas (23/12/2026)

O Rafael notou que "Editar etapa" e "Editar subetapa" só se diferenciavam pela palavra. A partir de uma referência que ele mandou, o layout foi validado em HTML antes de ir para o código.

- **Lista:** um cartão só, com uma etapa por linha e um traço fino entre elas. Etapas em cartões separados foram testadas e descartadas, porque ocupavam muito espaço.
- **Etapa:** número com dois dígitos num quadrado lilás. Aberta, mostra "Editar etapa" no topo, com fundo cinza claro (no celular, só o lápis com o fundo).
- **Subetapas:** cartões cinza-claros, com o total em cima e um lápis no canto de cada um. A linha de pontos do PDF sai do número da etapa e entra em cada subetapa por uma curva, até um círculo na borda do cartão.
- **Número da subetapa:** 2.1, 2.2 e assim por diante, igual na página do processo, na página pública, na prévia, nas versões e no PDF. Acompanha a posição: mudar a ordem muda o número.
- **Setas de ordem:** no rodapé da etapa aberta, "Subir etapa" e "Descer etapa" (os mesmos nomes do POP) gravam na hora, sem marcar a etapa como editada. A posição também continua na janela de edição.
- **Nome mantido:** "subetapa". "Atividade paralela" ou "simultânea" diria que as coisas acontecem ao mesmo tempo, o que quase nunca é o caso, e "paralelo" já tem sentido próprio no fluxograma (decisão 295).
- **Verificado:** testes de tela a 1440 e 390 px, tela de quem só lê, PDF com as etapas reais e os casos extremos (mesmo número de páginas de antes), checagem de tipos e build.

## 307. Atividades no lugar de subetapas (23/12/2026)

Ideia do Rafael: a etapa contém atividades, que são as ações feitas dentro dela, como numa linha de montagem de carros (etapas: lataria, pintura e elétrica; atividades da elétrica: passar os fios, testar a bateria, testar o painel). O formato foi validado em HTML, com duas etapas da Renegociação reescritas, antes de ir para o código. Substitui o "Nome mantido" da decisão 306.

- **Conceito:** antes, a subetapa só existia quando outra equipe fazia uma parte da etapa ou quando havia um desvio, e a maioria das etapas não tinha nenhuma. Agora cada ação da etapa é uma atividade, na ordem em que acontece. A parte de outra equipe e o desvio continuam entrando, como atividades.
- **Etapa:** o texto diz o que ela entrega e o que vale para ela inteira, sem repetir a lista das atividades. A etapa de uma ação só fica sem atividades. A Maia não junta a etapa pequena à vizinha: isso mudaria a ordem e a divisão por equipe.
- **Atividade:** nome com verbo no infinitivo. O texto é opcional, só quando há condição, prazo ou valor que o nome não diz. O desvio mostra a condição no nome ("Recusar o pedido fora da regra") e no começo do texto. A atividade diz o que é feito; o como continua no POP. O limite de 12 por etapa foi mantido.
- **Equipe da atividade:** só é preenchida quando é outra equipe ou outro cargo. Na tela, a equipe igual à da etapa não aparece na atividade: na página do processo, na página pública, na prévia, nas versões, no PDF e na conferência da proposta. Vale também para o que já estava salvo.
- **Telas:** "Atividades", "Adicionar atividade" e "Editar atividade". A atividade só com o nome fica num cartão de uma linha. A conferência da proposta mostra o número de cada atividade.
- **Maia que gera as etapas (Claude Opus):** instruções reescritas com o conceito. O que uma conversa chama de etapa pode virar atividade de uma etapa maior. Nenhuma condição, prazo, valor ou exceção pode se perder: cada um fica no texto da etapa ou da atividade a que pertence. A divergência pode apontar para uma atividade, inclusive uma sem texto. O sistema tira a atividade que só repete o nome da etapa e apaga a equipe igual à da etapa.
- **Reescrita (GPT-6 Luna e reservas):** recebe o tipo de cada item (etapa ou atividade). O texto que vem vazio volta vazio, mesmo que o modelo escreva algo. O tempo por modelo passou de 30 para 45 segundos, porque há mais itens; o total continua dentro do limite da rota.
- **Outras IAs:** a entrevistadora não mudou, porque o roteiro dela já pede "a sequência de atividades do início ao fim". As IAs do fluxograma, das regras de negócio e da conferência de etapa da ficha não usam esse conceito.
- **Dados:** nada muda no banco e não há migração. A lista continua guardada com o nome `subetapas`, para não alterar o que já está salvo nem a impressão digital dos processos publicados.
- **O que já foi gerado:** continua como está, com o nome novo na tela. Passa ao formato novo quando for gerado de novo. A etapa editada à mão mantém o texto dela e recebe as atividades.
- **Verificado:** funções puras; geração com as IAs simuladas sobre as conversas reais da Renegociação (só leitura); testes de tela a 1440 e 390 px na página do processo, na conferência da proposta, na prévia e na tela de quem só lê, sem nenhuma gravação; PDF com os dados atuais, com o formato novo e com 12 atividades só de nome; checagem de tipos e build. As instruções novas ainda não rodaram com as IAs de verdade: não há chave neste ambiente.

## 308. Etapas: "Quem executa" e "Onde acontece" (23/12/2026)

Pedido do Rafael: como é um processo, uma etapa pode acontecer em outra área, e isso precisa aparecer. O campo não se chama "área" nem "setor", porque o produto vai para muitos segmentos. O formato foi validado em HTML antes de ir para o código.

- **Dois campos:** "Quem executa" (antes "Quem faz") traz o cargo ou a equipe, sem a área. "Onde acontece" traz a área, o setor ou quem é de fora (cliente, fornecedor, banco). É texto livre, sem amarrar ao cadastro de áreas.
- **Na atividade:** os dois só são preenchidos e só aparecem quando são diferentes dos da etapa. É assim que se vê o trabalho passar de uma área para outra.
- **Casos:** quando as fontes só dizem a área, "Quem executa" fica vazio e a área vai em "Onde acontece". Quando não dizem onde, o campo fica vazio: a Maia não usa a área do cadastro do processo para preencher. O trabalho da própria pessoa entrevistada acontece na área que ela informou.
- **Telas:** o lugar fica ao lado de quem executa, com um ícone próprio, na página do processo (lista, janela de edição e conferência da proposta), na página pública, na prévia, nas versões e no PDF. Quando os dois não cabem na linha, um vai embaixo do outro.
- **Maia que gera as etapas:** instruções com os dois campos e as regras acima. O sistema apaga, na atividade, o lugar igual ao da etapa. A reescrita (GPT-6 Luna) não recebe nem altera o lugar.
- **Entrevista:** o roteiro pede, de cada etapa, o cargo de quem executa e onde ela acontece. A pergunta só é feita para o trabalho de outra pessoa ou equipe, e quando falta. Se a pessoa só souber o nome de quem faz, a Maia aceita o nome e pergunta de qual área essa pessoa é. A lista de conferência antes da despedida e as duas conferências de bastidores passaram a incluir o lugar. O que trata da pausa e da despedida não mudou.
- **Ficha da conversa:** a análise passou a separar, em cada etapa, "quem executa" (o cargo) de "onde acontece". O nome de uma pessoa continua indo só para a descrição da etapa. Pela decisão 276, esses dados não aparecem como campos na ficha e vão para o que as IAs recebem. Por isso a tela do resultado da entrevista não mudou, e a correção de uma etapa mantém o lugar que a ficha tinha.
- **Nome de pessoa:** a conferência de nomes das etapas passou a olhar também "Onde acontece".
- **Banco:** sem migração. As etapas do processo, a ficha da conversa e as versões publicadas ficam em colunas de conteúdo livre (JSON), e nenhuma regra, função ou índice do banco depende dos campos de dentro. O campo novo só é gravado e publicado quando tem valor, então a impressão digital dos processos já publicados não muda.
- **O que já existe:** as etapas salvas continuam com o setor dentro de "Quem executa" até serem geradas de novo ou editadas. As conversas antigas não têm o lugar na ficha, e a Maia usa a transcrição.
- **Sugestão em aberto:** trocar o nome pelo cargo usando o cadastro de pessoas, quando a pessoa entrevistada só souber o nome de quem executa. Não foi feito.
- **Verificado:** funções puras; geração com as IAs simuladas sobre as conversas reais da Renegociação (só leitura); o roteiro da entrevista montado nas três situações (conversa nova, volta para completar e regras de negócio) e o texto das conversas reais que vai às IAs; testes de tela a 1440 e 390 px na página do processo, na janela de edição, na conferência da proposta, na prévia e na tela de quem só lê, sem nenhuma gravação; PDF com os dados atuais (igual ao de antes), com o formato aprovado e com casos extremos; checagem de tipos e build. As instruções novas ainda não rodaram com as IAs de verdade nem numa entrevista por voz: não há chave neste ambiente.

## 309. PDF das etapas: tom e textura no título da etapa (23/12/2026)

Ajuste pedido pelo Rafael, com uma página de referência e a imagem da textura.

- **Cabeçalho:** o fundo passou de #F4F3F1 para #F9F8F6. A imagem é a mesma, cinco tons mais clara.
- **Título da etapa:** o cartão deixou de ser branco e ficou em #FAFAF7, com as ondas da textura do meio para a direita, sumindo para a esquerda. O número continua num círculo branco.
- **A textura do cartão:** é um arquivo pronto (`templates/processo/imagens/titulo.png`), feito da imagem que o Rafael mandou. Só entra a parte de cima da textura, para a linha horizontal do meio dela não passar por trás do texto. O fundo do arquivo tem o mesmo tom do cartão, então não aparece emenda. O PDF não recorta a imagem pelo canto arredondado, por isso ela fica um pouco para dentro da borda. A altura do cartão varia com o título, e a imagem é cortada, não esticada.
- **Tamanho:** o PDF ficou cerca de 35 KB maior.
- **Fora desta mudança:** a página pública, a prévia e as versões continuam com o título em cartão branco.
- **Verificado:** PDF com os dados atuais e com os casos extremos (mesmo número de páginas de antes); cores medidas na página (#F9F8F6 no cabeçalho, #FAFAF7 no cartão, branco no círculo); título de três linhas e os cantos do cartão a 400 dpi; PDF da página pública; checagem de tipos e build.

## 310. Título da etapa na página pública com o tom e a textura do PDF (23/12/2026)

O Rafael pediu levar para a página pública o ajuste da decisão 309.

- **Onde:** página pública, prévia e versões publicadas do processo, que usam o mesmo componente.
- **O que muda:** o cartão do título da etapa fica em #FAFAF7, com as ondas da textura na parte direita, sumindo para a esquerda. O número continua no círculo branco.
- **Como:** é a mesma imagem do PDF, servida de `public/processo/titulo.png`, porque a página pública abre sem login. No computador ela ocupa 62% do cartão; no celular, o cartão inteiro, sem passar dele. A imagem cobre a faixa sem esticar e fica por trás do texto.
- **Vale para todos os processos:** a Renegociação é só o exemplo usado nos testes, aqui e nas decisões 307 a 309.
- **Verificado:** testes de tela a 1440 e 390 px na prévia (tom, textura, título comprido, número e ausência de rolagem lateral), imagem aberta sem login, checagem de tipos e build.

## 311. PDF das etapas: marca de fim depois da última etapa (23/12/2026)

O Rafael mandou o desenho (uma linha de cada lado e um losango com "FIM") e pediu uma versão mais sutil. Viu quatro opções numa imagem de exemplo e escolheu o verde suave, com as cores dele.

- **O desenho:** uma linha fina de cada lado (#C5C9D5) e, no meio, um losango pequeno de cantos arredondados em #DCF3EC, com "FIM" em #1A7460. Bem menor que o da referência.
- **Onde:** logo depois da última etapa ou atividade, em todo PDF de processo que tenha etapas.
- **Nunca sozinha:** a marca entra na conta das quebras de página junto com a última parte. Se não couber no fim da página, a última parte vai com ela para a página seguinte. Por isso alguns PDFs ganham uma página.
- **Fora desta mudança:** a página pública, a prévia e as versões não têm a marca.
- **Verificado:** 81 variações de onde a página termina, com a última parte sendo uma etapa, uma atividade ou a primeira atividade de uma etapa curta (a marca nunca ficou sozinha); PDF com os dados atuais; processo de uma etapa só; PDF da página pública; checagem de tipos e build.

## 312. Marca de fim também na página pública (23/12/2026)

O Rafael pediu levar para a página pública a marca de fim do PDF (decisão 311).

- **Onde:** depois da última etapa, na página pública, na prévia e nas versões publicadas do processo, que usam o mesmo componente.
- **O desenho:** o mesmo do PDF, com as mesmas cores: uma linha fina de cada lado (#C5C9D5) e o losango pequeno em #DCF3EC, com "FIM" em #1A7460. É feito só com estilo, sem imagem.
- **Verificado:** testes de tela a 1440 e 390 px na prévia (posição, cores, tamanho do losango, linhas iguais dos dois lados e ausência de rolagem lateral), checagem de tipos e build.

## 313. Conferência das etapas: pontos para decidir, em texto claro (23/12/2026)

O Rafael mostrou o bloco "As fontes não concordam em N pontos" da conferência das etapas e pediu que a informação ajude a pessoa, da melhor forma, a decidir o que acontece no processo. No caminho, definiu: sem trechos das conversas, sem etiquetas, e o que vale é o texto escrito para o usuário.

- **Título e ajuda:** "N pontos para você decidir" e, abaixo, "Nesses pontos há mais de uma resposta. Escolha a que vale no processo."
- **Cada ponto mostra:** a pergunta, onde ela fica no processo ("Etapa N · nome" ou "Atividade N.K · nome") e uma explicação curta da diferença, escrita pela Maia: o que cada um disse, pelo cargo; quem executa aquela parte, quando isso ajuda a pesar; e se as fontes podem estar falando de coisas diferentes. A explicação não toma partido, não copia fala das conversas e não cita nome de pessoa (a que citar é descartada).
- **Cada resposta:** a resposta em si em destaque ("Oito dias"), nunca "Manter como está". Embaixo, uma linha em palavras: "É o que o texto diz hoje." quando é o que a etapa editada já traz, e quem disse com a data ("Coordenadora de cobrança, na conversa de 10/12/2026."). Sem etiquetas.
- **Não informar:** continua como opção, com "O texto fica sem essa informação."
- **Como o texto fica:** ao escolher, a pessoa vê o texto daquela etapa ou atividade com a frase que entra em destaque.
- **Texto editado por uma pessoa:** a resposta escolhida troca só a frase em dúvida, no lugar onde ela está. Escolher o que o texto já diz não muda nada, e "Não informar" tira a frase. Antes, a frase nova ia para o fim do texto e a antiga continuava lá. Se a Maia não apontar a frase exata do texto, vale a regra de antes (a resposta entra no fim).
- **Sem escolha, nada muda:** enquanto a pessoa não escolhe, o texto editado fica como está. O rodapé avisa "Falta decidir N pontos" e o botão de salvar só libera com tudo decidido, como já era.
- **Instruções da Maia:** escrever para quem vai decidir, em palavras do dia a dia e frases curtas; pergunta curta e direta; respostas da mesma pergunta na mesma forma, para dar para comparar; conferir antes se as fontes falam da mesma coisa (se forem coisas diferentes, não é divergência e as duas vão para o texto); em quem disse, só o cargo, "Fluxograma" ou "POP".
- **Vale para qualquer processo:** nenhuma regra depende do ramo ou do processo usado nos testes. A tela e a troca da frase trabalham com o texto de qualquer etapa. As instruções da Maia dizem que o processo pode ser de qualquer ramo e que os exemplos só mostram a forma de escrever; os exemplos usam situações comuns a qualquer empresa (um pedido, uma entrega).
- **Sem migração:** o que mudou fica só na proposta que a pessoa confere, que não é gravada. O que é salvo no processo tem o mesmo formato.
- **Verificado:** testes de servidor com respostas simuladas da Maia (montagem da proposta, troca da frase no texto editado, "Não informar", frase que não está no texto, datas das conversas); testes de tela a 1440 e 390 px com a conferência simulada (textos do bloco, ausência de etiquetas e de falas, destaque da frase, o que é enviado ao salvar, sem rolagem lateral); os testes de tela das etapas que já existiam; teste de gravação; checagem de tipos e build.
- **Não testado:** as instruções novas com a Maia de verdade, porque este ambiente não tem chave de IA. Vale gerar de novo as etapas de um processo e conferir o bloco.

## 314. Instruções da Maia sem exemplos dos processos de teste e sem pensar só em escritório (23/12/2026)

O Rafael lembrou que a plataforma vai para empresas de qualquer segmento (uma construtora, uma indústria de petróleo, uma imobiliária, um supermercado) e pediu uma análise das instruções da Maia: nenhuma pode ficar presa aos processos usados nos testes (renegociação, departamento pessoal) nem a uma área, e os exemplos têm de ser amplos, para não atrapalhar o raciocínio dela.

- **O que foi lido:** todas as instruções dadas às IAs. A entrevista por voz (mapeamento e regras de negócio), os tópicos e as perguntas extras, os supervisores da conversa, as análises do fim, a conferência da etapa incluída, o fluxograma, o POP da gravação de tela, as etapas do processo, a reescrita dos textos e a revisão de texto e de ordem dos POPs.
- **O que já estava certo:** nenhuma regra dependia de um ramo. A entrevista já dizia que cada negócio é um e que os exemplos vêm de outros processos; os supervisores e a análise das regras, que o processo pode ser de qualquer tipo de negócio.
- **Exemplos trocados:** os que vinham da renegociação (boleto, termo assinado, acordo, parcela vencida, banco, equipe de atendentes, assistente administrativo e um nome de pessoa), do departamento pessoal (o próprio nome da área, planilha de admissão, eSocial, ASO, CID e outros códigos, setores administrativos, primeiro dia) e de outros processos de teste (sorteio com cupom e urna, projeto estratégico e CEO). No lugar entraram situações que existem em qualquer empresa: um pedido, uma entrega, um material recebido, um prazo.
- **Exemplos de área:** onde a instrução citava só áreas e cargos de escritório (Financeiro, Compras, forma de pagamento, análise de crédito, analista e gerente), entraram exemplos de tipos de trabalho diferentes (Compras, Manutenção, Loja; Analista, Supervisor, Operador).
- **Ferramentas:** o tópico passa a incluir equipamentos, máquinas e materiais, além de sistemas e documentos. Em cada etapa, a Maia procura "com o que ela é feita".
- **Modo de executar:** o que fica fora do processo e vai para o POP inclui operar um equipamento e a técnica do serviço, além de telas e cliques. Vale para a entrevista, os supervisores, a análise, o fluxograma e as etapas.
- **Regras:** limites incluem medidas, obrigações incluem o que é obrigatório usar e comportamento inclui segurança. No mapeamento, o tópico de regras cita as exigências de segurança e de qualidade, onde o trabalho pede.
- **POP:** na revisão de texto e de ordem, o passo pode vir com print de tela ou com foto.
- **Aviso nas instruções:** a análise do mapeamento, o fluxograma e a revisão de texto passam a dizer, como as outras já diziam, que o processo pode ser de qualquer ramo e que os exemplos só mostram a forma.
- **Fala de abertura:** uma palavra mudou. "Os sistemas usados" virou "as ferramentas usadas". A pausa, a conferência das anotações e a despedida não foram tocadas.
- **"Onde acontece" não mudou de sentido:** continua a área ou o setor, com o nome que as fontes usam. Só os exemplos mudaram.
- **Ficou como está, para decidir:** (1) o nome da empresa e de quem conduz o trabalho estão fixos nas instruções: a Maia se apresenta dizendo com quem trabalha e as análises escrevem sempre "INC". Para outras empresas, isso precisa vir do cadastro de cada organização. (2) O texto das perguntas extras do convite, escolhido pelo Rafael, cita "planilha". (3) Os exemplos nos campos das telas, que não são instrução da Maia (um deles cita "Departamento Pessoal").
- **Verificado:** busca, em todas as instruções, por palavras dos processos de teste (nenhuma sobrou em texto dado à IA); testes de servidor da entrevista, das etapas e das funções; checagem de tipos e build.
- **Não testado:** nenhuma dessas instruções foi testada com a IA de verdade, porque este ambiente não tem chave de IA. Vale fazer uma entrevista de teste, gerar um fluxograma e pedir uma melhoria de texto de POP antes de promover.

## 315. Etapas do processo: o caminho principal em sequência (27/12/2026)

O Rafael gerou as etapas da Renegociação com o formato de atividades (decisão 307) e achou que o resultado descrevia acontecimentos, e não uma sequência. A análise confirmou: das 51 atividades geradas, só 25 eram ações em sequência. As outras eram regras e casos (13), desvios (12) e um fato anterior ao processo. Duas das 12 etapas só aconteciam em parte dos casos, mas estavam numeradas como se viessem sempre. Ele aprovou o ajuste das instruções da Maia.

- **Causa:** três instruções da decisão 307. Nenhuma condição, prazo, valor ou exceção podia ficar de fora, e com as conversas de regras como fonte cada regra ganhou uma atividade. O desvio entrava como atividade. O texto da etapa dizia o que ela entrega, e saía como resultado ("O acordo fica aprovado"). E nenhuma instrução dizia que a lista numerada é o caminho principal.
- **Caminho principal:** as etapas são o que é feito, em ordem, quando tudo dá certo, do começo ao fim. Cada etapa começa onde a anterior terminou. Quem lê só os nomes das etapas entende o processo; quem lê só os nomes das atividades vê o que se faz primeiro, depois e por fim.
- **Atividade:** só ação em sequência. Jeitos diferentes de fazer a mesma ação, conforme o caso, são uma atividade só, e as formas de o trabalho chegar também. A ação que só acontece em parte dos casos, mas faz parte do caminho normal, continua sendo atividade, com a condição no texto. Em geral, de duas a seis por etapa; o limite de 12 foi mantido.
- **Regra:** não vira etapa nem atividade. A condição que decide se uma ação pode ser feita, ou como, entra em uma frase no texto dessa ação. Regra com vários casos ou valores não é copiada caso a caso: dois ou três cabem numa frase; com mais, o texto diz só do que ela depende. As regras continuam registradas na aba Regras. Substitui o "nenhuma condição pode se perder" da decisão 307.
- **Desvio:** o que se faz quando algo sai do caminho (um pedido recusado, uma conferência que reprova, um prazo que vence) não entra na numeração. É contado em uma frase, começando por "Se" ou "Quando", no texto da etapa em que pode acontecer. Só vira etapa o desvio com trabalho próprio, de várias ações: fica no fim, com a condição no nome e no começo do texto.
- **Texto da etapa:** conta o que é feito e quem faz, com verbo de ação, e não só o resultado. Primeiro o que é feito, depois a condição ou o prazo da etapa inteira e, por último, uma frase para cada desvio.
- **Texto da atividade:** fala daquela ação. Não guarda fato solto, regra de outro assunto nem o que acontece em outros casos.
- **Ao mesmo tempo:** o que é feito ao mesmo tempo entra uma coisa depois da outra, e o texto avisa.
- **Divergências:** a diferença entre duas regras só é apontada quando muda o que é feito numa ação do texto. As regras são conferidas na lista delas.
- **O que uma pessoa editou:** continua valendo como está, mesmo quando não segue essas instruções. A etapa editada mantém o texto e recebe as atividades, como na decisão 307.
- **Conferência antes de devolver:** a Maia relê os nomes das etapas e das atividades em ordem e confere que nenhuma regra, caso ou desvio virou atividade e que nenhum texto conta só o resultado.
- **Reescrita (GPT-6 Luna):** o texto da etapa diz o que é feito e quem faz. As frases de desvio são mantidas, uma para cada desvio, além do limite de três frases.
- **O que sai dos textos:** o detalhe das regras por caso. A página pública e o PDF das etapas não mostram a aba Regras; o Rafael foi avisado antes de aprovar.
- **Sem migração:** o formato do que é salvo não mudou.
- **Verificado:** dois ensaios com o pedido real da Renegociação (as quatro conversas, o fluxograma e as etapas editadas, só de leitura). Um modelo Claude, fora do aplicativo, recebeu as instruções novas e devolveu, nas duas rodadas, 11 etapas (10 do caminho principal e uma de desvio, no fim) e 31 atividades, todas ações em sequência, com os desvios em frases no texto das etapas. As duas respostas passaram pela montagem do aplicativo. Testes de servidor da geração, das funções e da gravação; checagem de tipos e build.
- **Não testado:** a chamada de verdade pelo aplicativo (Claude Opus 5.6 e, depois, a reescrita do GPT-6 Luna), porque este ambiente não tem chave de IA. O resultado de verdade pode variar do ensaio.

## 316. Etapas do processo: instruções conferidas em outros ramos (27/12/2026)

O Rafael perguntou se as regras da decisão 315 são gerais, e não só para o processo de Renegociação. O texto não citava nada dela, mas três regras só funcionavam num processo como ela. Elas foram achadas com quatro processos inventados, um de cada ramo que ele tinha citado: concretagem de laje (obra), manutenção de bomba (petróleo), locação de imóvel (imobiliária) e recebimento e reposição de mercadorias (supermercado).

- **O que já era geral:** a sequência. Nos quatro ramos as etapas saíram em ordem, com as atividades como ações e os desvios em frases, inclusive no processo que começa por uma falha e no que tem uma rotina de duas em duas horas.
- **Regra com vários casos:** a decisão 315 mandava dizer só do que a regra depende, porque os casos estariam na aba Regras. Isso só é verdade quando houve entrevista de regras de negócio: dos 9 processos com entrevista de mapeamento, 6 não têm nenhuma regra na lista. Neles, os casos se perdiam (o prazo de retirada de cada forma, o prazo de cada prioridade, a temperatura de cada tipo de produto). Agora depende de a regra já estar registrada. A que está na lista de uma conversa de regras continua resumida. A que só foi contada no mapeamento entra com todos os casos e valores no texto da ação.
- **Segurança e saúde:** limite ou exigência de segurança ou de saúde fica sempre no texto, com o valor, mesmo quando está na lista.
- **Casos com ações próprias:** a atividade continua uma só, mas o texto conta o que é feito em cada caso e quem faz, em uma frase para cada um. Antes, o trabalho de cada tipo de garantia da locação virava "depende da garantia".
- **Quem executa, quando a fonte só diz a área:** na atividade, "quem executa" vazio quer dizer "o mesmo da etapa". Quando é outra pessoa e ninguém disse o cargo, a área vai em "onde acontece" e o texto diz quem faz ("O almoxarifado separa o material.").
- **Desvio com etapa própria:** a etapa em que ele começa avisa, em uma frase curta, que o trabalho segue para lá.
- **Reescrita (GPT-6 Luna):** mantém todos os casos e valores, e as frases de caso não contam no limite de três por texto.
- **Sem migração:** só as instruções mudaram.
- **Verificado:** ensaios com um modelo Claude fora do aplicativo, antes e depois da correção, com os quatro processos inventados. De 33 fatos que não podiam sumir (prazos, limites, temperaturas, exigências de segurança), 20 estavam no texto antes e 33 depois, com a mesma sequência. A Renegociação foi ensaiada de novo, só de leitura: 11 etapas e 32 atividades (eram 31 no ensaio da decisão 315), com os casos da aba Regras ainda resumidos e alguns textos de atividade mais longos. Testes de servidor da geração, das funções e da gravação; checagem de tipos e build.
- **Não testado:** a chamada de verdade pelo aplicativo e a reescrita do GPT-6 Luna, porque este ambiente não tem chave de IA.
- **Limite conhecido:** o que corre em paralelo por vários dias (a cura da laje e a retirada das formas, por exemplo) sai numa lista em ordem, com um aviso no texto. Quem mostra o paralelo é o fluxograma.

## 317. Etapas do processo: números por extenso protegidos na reescrita, e prova em outros segmentos (27/12/2026)

O Rafael pediu um resumo do que ficou configurado e uma análise de se as regras valem para processos de vários segmentos.

- **Instruções iguais para todos:** a Maia não recebe instrução por segmento. As regras das decisões 315 e 316 são as mesmas para qualquer processo e não mudaram aqui.
- **Prova com segmentos não usados antes:** as regras tinham sido corrigidas com quatro processos inventados, então foram ensaiadas com outros quatro (pronto-socorro, tecnologia, escola e contabilidade), sem nenhum ajuste. Os 37 pontos que não podiam sumir ou que deviam sair resumidos, listados antes de ver o resultado, saíram certos, e a sequência também. Esses processos servem só para teste: nada deles entrou no produto.
- **O que estava errado:** a reescrita do GPT-6 Luna é recusada, item por item, quando muda um número. Mas a conferência só reconhecia algarismos. Como as falas vêm de conversa, o número costuma vir por extenso, e trocar "vinte e um dias" por "vinte e oito dias" passava sem aviso, em qualquer segmento.
- **Correção:** a conferência entende números por extenso e os compara com os algarismos ("oito" e "8" são iguais). "Um" e "uma" sozinhos ficam de fora, porque quase sempre são artigo. O item com número trocado ou perdido fica com o texto do Claude.
- **Limite conhecido:** quando um processo tem dois caminhos inteiros diferentes (rematrícula e aluno novo, por exemplo), o caminho mais curto sai em uma frase, e não em etapas próprias.
- **Sem migração.**
- **Verificado:** 27 casos de número por extenso, testes de servidor da geração, das funções e da gravação, checagem de tipos e build. Os ensaios foram feitos com um modelo Claude fora do aplicativo.
- **Não testado:** a chamada de verdade pelo aplicativo, porque este ambiente não tem chave de IA.

## 318. Etapas do processo: a Maia lê as regras confirmadas, e toda atividade tem texto (27/12/2026)

O Rafael perguntou se as regras de negócio são essenciais para gerar as etapas. Não são: a sequência sai das entrevistas de mapeamento e do fluxograma. Na Renegociação, as entrevistas de regras eram 47% do texto das conversas lidas pela Maia. Ele aprovou a troca e pediu também que não ficasse nada sem descrição.

- **Regras confirmadas no lugar das entrevistas de regras:** a Maia recebe a lista da aba "Regras do processo", com o código de cada uma (RN, RC e DF). Entram as que vieram de uma conversa e as escritas à mão, que antes não chegavam a ela. Ficam de fora as sugeridas e as de acesso restrito, porque as etapas podem ser publicadas.
- **Para que servem:** a condição que muda o que é feito numa ação entra no texto dela. A regra com muitos casos que está na lista é só resumida; a que só foi contada numa conversa entra com todos os valores (decisão 316). Regra não vira etapa nem atividade.
- **Janela de gerar:** lista só as conversas de mapeamento. "Regras confirmadas" virou uma opção em "Usar também", ao lado do fluxograma e dos POPs, com a quantidade e já marcada.
- **Toda atividade tem texto:** substitui a regra da decisão 307, que deixava o texto vazio quando o nome já dizia o que é feito (11 das 30 atividades da Renegociação estavam assim). O texto conta quem faz e o que o nome não diz: com o quê, para quê, para quem vai, a condição, o prazo ou o valor. Não repete o nome. Quando as fontes contam pouco, diz quem faz e em que momento, sem inventar.
- **O que já está salvo:** não muda sozinho. As atividades sem texto ganham um quando as etapas forem geradas de novo, menos as que alguém editou, que ficam como estão.
- **Falha antiga corrigida:** logo depois de o servidor ligar, quem perguntava se o banco tinha regras enquanto outra pergunta igual estava em andamento recebia "não". Nesse instante, a lista de regras não ia para a Maia, e uma regra de acesso restrito podia ser tratada como aberta. Agora as perguntas simultâneas esperam a mesma resposta.
- **Fluxograma:** continua lendo as entrevistas de regras, como na decisão 255.
- **Sem migração.**
- **Verificado:** ensaio com um modelo Claude fora do aplicativo, com a Renegociação (só leitura) e dois processos inventados: nenhuma das 67 atividades ficou sem texto, os 19 fatos que não podiam sumir nos inventados continuam lá e a sequência se manteve. O pedido da Renegociação ficou 38% menor. Testes de servidor do que vai para a Maia (regra restrita, sugerida e escrita à mão, aba aberta antes da mudança, banco fora do ar), da geração, das funções, da gravação e das perguntas simultâneas; testes de tela a 1440 e 390 px; conferência das rotas; checagem de tipos e build.
- **Limite conhecido:** quando a conversa só cita a ação, o texto diz quem faz e em que momento, e acrescenta pouco.
- **Não testado:** a chamada de verdade pelo aplicativo, porque este ambiente não tem chave de IA.

## 319. Janelas de gerar com a Maia: textos, aviso das regras de acesso restrito e fluxograma só com regras confirmadas (27/12/2026)

O Rafael pediu sete ajustes nas janelas de gerar as etapas e o fluxograma, e perguntou se vale deixar a pessoa escolher regras de acesso restrito para a geração.

- **Textos da janela de gerar as etapas:** o título "Conversas com a Maia" ganhou o ícone da Maia na frente. Em "Usar também", a opção das regras passou a se chamar "Regras de negócio disponíveis", com o ícone das regras. O fluxograma e os POPs ganharam o ícone de cada um, para as três opções ficarem iguais. O aviso das etapas mantidas passou a ser "As etapas editadas ou adicionadas manualmente serão mantidas. As demais serão substituídas."
- **Aviso de tempo e custo:** saiu a frase "Quanto mais conversas, maior o tempo e o custo da análise da Maia" (decisão 294), nesta janela e na do fluxograma. A contagem de conversas marcadas ficou.
- **Regras de acesso restrito:** continuam fora da geração (decisão 318). As duas janelas agora avisam, na própria opção das regras: "3 regras com acesso restrito ficam de fora". Quando todas as confirmadas são restritas, a opção fica desligada e diz o motivo. Contam as restritas que a pessoa vê na aba "Regras do processo": quem não tem acesso a uma regra restrita não fica sabendo dela por aqui.
- **Fluxograma só com regras confirmadas:** a geração pelas conversas com a Maia deixa de ler as entrevistas de regras de negócio, com a transcrição e as regras ainda sugeridas (decisão 255). No lugar vai a mesma lista de regras confirmadas que as etapas recebem, com o código de cada uma e sem as de acesso restrito, incluindo as escritas à mão. A janela lista só as conversas de mapeamento e ganhou a opção "Regras de negócio disponíveis", já marcada.
- **Como a IA do fluxograma usa a lista:** a sequência, as etapas e os responsáveis continuam saindo das conversas de mapeamento. As regras acertam as decisões: a pergunta, os rótulos e o caminho que a conversa citou sem detalhar. Regra que não muda o caminho não entra. Não nasce etapa, raia nem responsável que só aparece numa regra. Quando a regra e a conversa dizem coisas diferentes sobre a condição de uma decisão, vale a regra, que uma pessoa já conferiu (antes valia a conversa, porque a lista trazia regras ainda sugeridas). Sobre a ordem e quem faz, vale a conversa. O código da regra não aparece no desenho.
- **O que não muda:** o que a pessoa contou numa conversa de mapeamento continua valendo para o desenho, inclusive as decisões. Os fluxogramas já salvos não mudam sozinhos. A geração por descrição, transcrição ou áudio segue sem regras.
- **Aba aberta antes da mudança:** a conversa de regras que vier marcada é deixada de lado, e a lista de regras entra.
- **Sem migração.**
- **Verificado:** ensaio com um modelo Claude fora do aplicativo, com a Renegociação (só leitura) e um processo inventado de obra: as duas respostas passam no formato do aplicativo e viram desenho, sem conexão solta, sem decisão de um caminho só e sem código de regra. No inventado, a regra de prazo, a de comportamento e a que citava uma área que as conversas não citam ficaram fora do desenho, e a regra restrita e a sugerida não chegaram ao pedido. O pedido da Renegociação caiu de 112 mil para 70 mil caracteres, com 2 conversas e 29 regras. Teste de servidor do que a rota do fluxograma manda para a IA (regra restrita, sugerida e escrita à mão, aba aberta antes da mudança, opção desmarcada, banco fora do ar, geração por descrição). Os testes de servidor das etapas. Testes de tela das duas janelas a 1440 e 390 px, com e sem regras e com 1, 3 e todas restritas, e os testes de tela anteriores das etapas. Conferência das rotas, checagem de tipos e build.
- **Não testado:** a chamada de verdade pelo aplicativo, porque este ambiente não tem chave de IA.
- **Fica para decidir:** deixar a pessoa escolher regras de acesso restrito para entrar na geração das etapas e do fluxograma. O texto gerado é visto por todo o processo e pode ser publicado, então a escolha teria de ser regra por regra, desligada por padrão, só para quem já vê a regra, e com aviso de que o conteúdo pode aparecer no resultado. Decidido na 320.

## 320. Regras de acesso restrito na geração: a pessoa escolhe quais entram (27/12/2026)

**Decisão (Rafael).** Aprovou a proposta que ficou para decidir na 319 e definiu o texto do aviso: "O conteúdo destas regras pode aparecer nas etapas e no fluxograma".

- **O que muda:** nas janelas de gerar as etapas e o fluxograma, a linha "3 regras com acesso restrito ficam de fora" ganhou o botão "Escolher regras". Ele abre a lista das regras restritas, cada uma com o código e o texto, para marcar as que entram naquela geração.
- **Desligada por padrão:** a lista vem fechada e sem nada marcado. Sem escolha, tudo segue como na decisão 319 e nenhuma regra restrita vai para a Maia.
- **Aviso:** ao abrir a lista, aparece "O conteúdo destas regras pode aparecer nas etapas e no fluxograma." O mesmo texto vale nas duas janelas.
- **Regra por regra:** não há "marcar todas". Com alguma marcada, a linha passa a dizer "1 de 3 regras com acesso restrito incluída".
- **Só quem já vê a regra:** a lista mostra as restritas que a pessoa vê na aba "Regras do processo". O servidor confere de novo ao gerar: administrador, quem gerencia os acessos do processo, quem foi escolhido para confirmar as regras e quem está na lista da regra, direto ou por um grupo. A escolha de uma regra que a pessoa não vê, ou que deixou de existir, é recusada antes de chamar a IA, com a mesma mensagem nos dois casos, para não contar que a regra existe.
- **Vale só para aquela geração:** a escolha não é guardada. Ao abrir a janela de novo, nada vem marcado.
- **Independente das disponíveis:** a opção "Regras de negócio disponíveis" cuida das regras sem restrição, e a lista cuida das restritas. Dá para incluir uma restrita com as disponíveis desmarcadas, e também quando todas as confirmadas são restritas.
- **O que não é garantido:** a Maia recebe a regra restrita como as outras, e o conteúdo dela pode aparecer no texto ou no desenho. Não há como garantir que ela use a regra sem citar o valor: por isso o aviso.
- **Sem migração.** As instruções da Maia não mudaram.
- **Verificado:** teste de servidor de quem pode incluir uma regra restrita (sem login em desenvolvimento, administrador, quem gerencia os acessos, quem confirma as regras, pessoa na lista, pessoa em grupo da lista, pessoa fora da lista, regra que não existe, regra ainda sugerida, banco sem a coluna de restrição) e do que as duas rotas mandam para a IA com e sem escolha. Os outros testes de servidor das etapas e do fluxograma. Testes de tela das duas janelas a 1440 e 390 px, sem regra restrita e com 1, 3 e todas restritas: lista fechada, abertura pelo teclado, aviso, código e texto de cada regra, o que é enviado, e a janela das etapas aberta de novo sem escolha. Os testes de tela anteriores das etapas. Conferência das rotas, checagem de tipos e build.
- **Não testado:** a chamada de verdade pelo aplicativo, porque este ambiente não tem chave de IA.

## 321. "Regras de negócio disponíveis" é o título do bloco (27/12/2026)

O Rafael marcou na tela dois acertos sobre a decisão 319: o nome "Regras de negócio disponíveis", com o ícone, é o do título, no lugar de "Usar também", e não o da opção. E a frase "Ajudam nas condições de cada etapa" sai.

- **Título do bloco:** "Usar também" virou "Regras de negócio disponíveis", com o ícone das regras na frente, igual ao título "Conversas com a Maia".
- **A opção:** diz só a quantidade, como "29 regras confirmadas". A linha das regras de acesso restrito e o botão "Escolher regras" (decisão 320) continuam logo abaixo.
- **Fluxograma e POPs:** foram para um quadro à parte, sem título, porque não são regras.
- **Janela do fluxograma:** o mesmo bloco, com o mesmo título. A frase "Ajudam nas decisões do desenho" também saiu.
- **Sem regra confirmada:** no lugar da opção desligada, o bloco diz "Este processo ainda não tem regra confirmada." Quando todas são restritas, aparece só a linha delas.
- **As instruções da Maia não mudaram:** o Rafael viu a análise das gerações de 27/12 na Renegociação (cargo com nome diferente nas etapas e no fluxograma) e preferiu não ajustar.
- **Sem migração.**
- **Verificado:** testes de tela das duas janelas a 1440 e 390 px, sem regra, sem regra restrita e com 1, 3 e todas restritas. Os testes de tela anteriores das etapas, checagem de tipos e build.

## 322. Janelas de etapa e de atividade com cor e ícones próprios (28/12/2026)

As janelas "Editar etapa" e "Editar atividade" eram iguais. O Rafael pediu ícones para diferenciar uma da outra, com a cor da tag do processo na de etapa. Viu duas propostas em imagem para cada uma e escolheu a da faixa colorida.

- **Faixa no topo:** traz o ícone, o título e o número de quem está sendo editado, como na lista ("05" ou "5.1").
- **Cores:** a etapa usa o azul da tag "Processo", com o ícone de lista numerada. A atividade usa o índigo do número dela na lista, com o ícone de ramificação que já aparece ao lado de "Atividades".
- **Ícones dentro dos campos:** nome, "Quem executa", "Onde acontece" e "Posição", na cor da janela. "O que acontece" fica sem ícone, a pedido.
- **Nome do campo:** "Nome" passou a ser "Nome da etapa" e "Nome da atividade".
- **Adicionar etapa e adicionar atividade:** são a mesma janela e ganharam a mesma faixa, sem o número, que ainda não existe.
- **Sem migração.**
- **Verificado:** teste de tela das quatro janelas a 1440 e 390 px: título, número, cores, ícones, rótulos, nome da janela para o leitor de tela, foco, rolagem lateral e o que é salvo. Os testes de tela anteriores das etapas, checagem de tipos e build.

## 323. Biblioteca de processos e POPs: desenho aprovado em protótipo (28/12/2026)

O Rafael quer uma biblioteca para outras pessoas consultarem os processos e os POPs publicados. Mandou um protótipo em HTML como inspiração e validou o desenho num protótipo de navegação, em quatro versões, com dois processos e dois POPs de exemplo. Ainda não há código no produto: esta decisão guarda o que foi aprovado.

- **Acesso:** só com login. Cada pessoa vê o que o acesso dela permite.
- **Só o publicado:** a biblioteca mostra a versão publicada. Publicar continua sendo sempre de uma pessoa, nunca automático.
- **Topo:** o logo, "Biblioteca" e a busca, que some no início e na página de busca. Sem menu.
- **Início:** a pergunta "O que você precisa fazer?" com a busca e exemplos, os blocos Processos e POPs, as áreas com os nomes dos processos e os publicados recentemente.
- **Área:** o nome, a descrição e a lista de processos, com a quantidade de POPs de cada um.
- **Processo:** segue o desenho do PDF das etapas (decisões 300, 309 e 311). No topo, o fundo claro com a textura, "PROCESSO", o nome, a descrição inteira e os dados, cada um com o ícone num círculo: área, código, versão, data de publicação, etapas e atividades e, quando há, a quantidade de POPs. Depois vêm as etapas, todas abertas, o fluxograma com ampliar, os POPs e os processos anteriores e posteriores. O índice "Nesta página" fica ao lado e, no celular, vira uma barra que abre.
- **POP:** faixa verde com o objetivo e os dados com ícone: área, processo, identificação, versão, quem executa, tempo de execução, frequência e data de publicação. "Áreas e cargos envolvidos" só aparece quando há outra área ou outro cargo além de quem executa. Os passos são numerados do começo ao fim e ligados por uma linha, com o texto antes da imagem. No fim, os outros POPs do processo.
- **O que saiu por repetição:** o nome do documento no caminho do topo, o código interno do POP (fica a identificação, e a busca ainda encontra pelo código) e as etiquetas "Processo" e "POP" nas listas em que todos os itens são do mesmo tipo.
- **Busca:** por nome, código, identificação, área e pelo texto das etapas e dos passos. Aceita palavra sem acento e um erro de digitação, sugere enquanto a pessoa digita e abre o resultado no ponto encontrado. Tem filtros de tipo e de área.
- **Referência:** os arquivos do protótipo aprovado estão em `docs/design/biblioteca/`, com dados fictícios. Os dois processos e os dois POPs reais usados na validação ficaram fora do repositório.
- **O que a versão real precisa tratar e o protótipo não mostra:** há duas organizações, e o protótipo tem uma só; 21 dos 32 POPs publicados são de processo ainda não publicado, então o POP precisa aparecer mesmo sem a página do processo (contagem de 28/12/2026).
- **Decidido depois, na mesma data:** a biblioteca é um espaço próprio, com login; o perfil padrão é o de leitor da biblioteca, que não entra no INCFlow, e o administrador habilita quem precisa ver o INCFlow; quem vê mais de uma organização escolhe no topo; o POP de processo não publicado fica disponível, e a página do processo avisa que ele não está publicado; o ícone da área é escolhido pela pessoa. O desenho completo está em `docs/superpowers/specs/2026-12-28-biblioteca-design.md`.
- **Falta decidir:** um campo de responsável pelo processo (cargo ou equipe), sugerido e ainda sem resposta; os links públicos e a entrada pelo e-mail da empresa (ver "Em aberto").
- **Verificado no protótipo:** 74 conferências de tela, sem falha: todas as telas a 1280, 768, 390 e 320 px (título, foco, links e rolagem lateral), a navegação entre elas, a busca, os filtros, o índice, o fluxograma ampliado, a linha que liga os passos e o arquivo aberto dentro de uma moldura isolada. A referência guardada, com os dados fictícios, passou em 20 conferências a 1280 e 390 px.

## 324. Biblioteca, etapa 1: leitura e busca por nome (28/12/2026)

A primeira das quatro etapas do desenho da Biblioteca (decisão 323 e `docs/superpowers/specs/2026-12-28-biblioteca-design.md`) está no código. O plano seguido está em `docs/superpowers/plans/2026-12-28-biblioteca-etapa-1-leitura.md`. A pedido do Rafael, o trabalho foi dividido entre oito agentes de implementação e dois de revisão, um de código e um de lógica.

- **O que entrou:** o espaço `/biblioteca`, só com login, com o início, a página da área, a do processo, a do POP e a busca. O topo tem o logo, "Biblioteca", a busca, o seletor de organização para quem vê mais de uma e o menu da conta.
- **Só o publicado:** as rotas leem a versão publicada do processo e do POP, nunca o rascunho. As etapas, o fluxograma e os PDFs são os dessa versão. Publicar continua sendo sempre de uma pessoa.
- **Processo não publicado:** aparece nas listas e na busca com a marca "Processo não publicado" e entra na contagem de documentos. A página dele avisa que ainda não foi publicado e lista os POPs que já estão publicados, sem descrição, etapas nem fluxograma.
- **Quem vê o quê:** vale o acesso que a pessoa já tem no INCFlow. A exigência nova se chama `consultar` (ver `docs/controle-de-acesso.md`). Sem acesso, a resposta é "não encontrado". O papel Leitor da biblioteca fica para a etapa 3.
- **Busca:** por nome, código, identificação, processo do POP e área, sobre o catálogo que a tela já tem. Aceita palavra sem acento e um erro de digitação e tem os filtros de tipo e de área. O endereço acompanha o termo e os filtros.
- **Ligação com o INCFlow:** o item "Biblioteca" no menu do INCFlow e, no processo e no POP, o botão "Abrir no INCFlow" para quem pode editar.
- **Atualização:** uma publicação nova aparece em até 30 segundos, o tempo que o servidor guarda o catálogo. O fluxograma não fica guardado no navegador.
- **Título da aba:** cada tela mantém o seu título enquanto está aberta. O Next volta a escrever o título do layout depois de uma troca de tela por dentro do aplicativo, e sem isso a aba ficava com "Biblioteca INCFlow" na página da área.
- **Decisões de implementação, para o Rafael rever:**
  - o código mostrado é o atual do cadastro, e a busca também acha pelo código guardado na publicação, que é o que está num PDF antigo;
  - enquanto a busca não lê o texto de dentro, o campo diz "Nome, código ou área";
  - as referências e os processos anteriores e posteriores podem ser de outra organização que a pessoa vê, e o link funciona;
  - quem chega a um processo só por um POP dele não vê os processos anteriores e posteriores, como já é na página do processo no INCFlow;
  - o link do PDF não força o nome do arquivo, vale o que o servidor manda.
- **Fica para as próximas etapas, cada uma com o seu plano:** a busca completa, com o texto de dentro, o trecho em destaque, as sugestões e o resultado aberto no ponto encontrado (etapa 2); o papel Leitor da biblioteca, o acesso padrão e a entrada depois do login, com a migração 0050 (etapa 3); o ícone da área, com a migração 0051 (etapa 4).
- **Pendências pequenas, registradas em "Em aberto":** o estilo das sugestões da busca já está no CSS e só passa a ser usado na etapa 2; quando o PDF falha, a página do documento dá lugar a um texto técnico do servidor, sem mensagem para a pessoa; a página da área pode ficar em "Carregando…" se a organização inteira deixar de ser visível para a pessoa com a página aberta; falta um teste automático para os 30 segundos de guarda do catálogo; com uma seção digitada à mão no endereço (`#...`), abrir outro documento e voltar muda o endereço e não a tela; a leitura do catálogo inteiro a cada documento, que pode ficar mais barata.
- **Achados nos dados reais, em 28/12/2026:** nenhum dos 8 processos publicados tem etapas na versão publicada, porque foram publicados antes de as etapas existirem. As etapas e o PDF delas só aparecem na biblioteca depois de publicar de novo. No ambiente de desenvolvimento, 6 dos 8 arquivos anexados a POPs publicados respondem "não encontrado", também na rota que já existia. Conferir na prévia.
- **Sem migração.**
- **Verificado:**
  - `npm run testar:biblioteca`, com dados fictícios e um banco de mentira: 135 conferências, sem falha. Cobre o acesso (quem não vê recebe "não encontrado" em cada rota), só o publicado, o catálogo, a busca, as regras dos documentos e as rotas;
  - checagem de tipos, `node scripts/conferir-regras-de-acesso.mjs` (115 rotas com regra) e `next build`;
  - telas com dados fictícios, pelos agentes, a 1280 e 390 px: 99 conferências no início, na área e na busca, 60 no POP e 71 de 75 no processo (as quatro que falharam não eram defeito da página); depois das correções da revisão, 76 conferências sem falha;
  - dados reais, só leitura, no ambiente de desenvolvimento: 15 processos e 30 POPs abrem com o mesmo código do catálogo; um identificador que não existe responde "não encontrado" nas seis rotas de documento; o PDF de um POP; o caminho inteiro a 1280 e 390 px, com 19 conferências (início, área, processo, busca pelo código antigo, processo não publicado, POP com imagens e voltar do navegador); o título da aba em nove trocas de tela;
  - comparação com as páginas públicas de hoje, só leitura: os 13 POPs e o processo que têm página pública no ar entregam na biblioteca o mesmo nome, versão, data e conteúdo;
  - duas revisões independentes, uma de código e uma de lógica: nenhum achado crítico, 7 importantes e 20 menores. Uma segunda revisão conferiu as correções.
- **Não conferido:** a biblioteca na prévia, com login de verdade e com mais de uma pessoa; o PDF das etapas de um processo real, porque nenhum processo publicado tem etapas (o PDF foi conferido só com dados fictícios).

## 325. Biblioteca: PDF que não falha, sugestões na busca e leitura mais leve (28/12/2026)

O Rafael pediu para pesquisar e resolver as pendências pequenas da etapa 1 (decisão 324). Cada uma foi reproduzida antes da correção.

- **PDF, o que derrubava:**
  - uma única imagem estragada, ou em formato que o gerador não aceita, derrubava o documento inteiro. Agora outro formato é convertido, e a imagem que não dá para usar deixa no lugar o aviso "Imagem não disponível neste PDF.", sem mudar a numeração dos passos;
  - uma falha ao ler as fontes ficava guardada, e todos os PDFs de POP e de regras falhavam até o servidor reiniciar. O do processo já tratava isso;
  - o armazenamento que falhava tirava a imagem sem avisar, e esse PDF incompleto ficava guardado por 10 minutos. Agora há três tentativas, limite de 15 segundos em cada uma e de 60 segundos para todas as imagens, e o PDF incompleto não fica guardado. A rota tem até 120 segundos.
- **PDF, mais rápido:** os prints têm transparência, que o gerador separa ponto a ponto. Ela sai antes, sem perda de cor nem de tamanho (`lib/server/imagens-do-pdf.ts`, com o `sharp`, que o Next já instalava). O POP com mais imagens (82) caiu de 7,9 para 3,1 segundos, com o mesmo tamanho e as mesmas 45 páginas. Vale para todos os PDFs de POP: no editor, nas versões, na página pública e na Biblioteca.
- **PDF, na Biblioteca:** "Baixar em PDF" passou a ser um botão que baixa sem sair da página, mostra "Gerando PDF…", tenta de novo sozinho uma vez e, se ainda falhar, diz "Não foi possível gerar o PDF. Tente de novo."
- **Limite da Vercel, descartado:** respostas acima de 4,5 MB só são recusadas quando não saem em fluxo contínuo, e as do Next saem. Em produção, um PDF público de 8,18 MB chegou inteiro. Dos 30 PDFs de POP, 6 passam de 4,5 MB, e o maior tem 27,6 MB.
- **Página da área presa em "Carregando…":** a tela confundia a organização que deixou de ser visível com a troca de organização no topo. Agora ela só espera quando a organização anterior continua na lista; senão, mostra "não encontrado".
- **Seção digitada à mão no endereço:** o Next ignora o voltar para uma entrada do histórico que ele não criou, e é o caso do `#` digitado. A Biblioteca passa a acompanhar o endereço nesse caso (`useVoltarComSecao`).
- **Sugestões na busca:** entraram agora, por nome, com o desenho aprovado no protótipo: até seis documentos a partir de duas letras, com o tipo, o nome com as palavras em destaque, a área e o processo, e "Ver os N resultados". Quando o achado é pelo código, o código aparece. Setas, Enter e Esc funcionam, no padrão do W3C para leitor de tela. Na página de busca não aparecem, porque os resultados já mudam a cada letra. As sugestões pelo texto de dentro dos documentos continuam na etapa 2.
- **Leitura mais leve:** a cada 30 segundos o servidor abria o conteúdo inteiro de todas as publicações para saber o nome e o resumo. Agora lê só as colunas simples e abre apenas a publicação do que foi publicado de novo (`lib/server/acervo.ts`). A página de um documento procura só o que ela mostra, em vez de montar o catálogo de todas as organizações, e o POP faz menos idas ao banco. Medido daqui, com os dados reais, a página do POP caiu de 576 para 356 ms, e a do POP com referências, de 558 para 184 ms. Numa simulação com 2.000 processos e 6.000 POPs, a leitura no banco caiu de cerca de 110 para cerca de 10 ms.
- **Sem migração.** O `sharp` passa a constar no `package.json`, na versão que já estava instalada.
- **Corrige a decisão 324:** os 6 arquivos anexados que respondiam "não encontrado" eram do ambiente de desenvolvimento, que lia o armazenamento antigo. Com o armazenamento de produção, os 8 abrem.
- **Verificado:**
  - `npm run testar:biblioteca`: 161 conferências, sem falha. As novas cobrem os 30 segundos, o que é relido, as imagens com problema, o PDF incompleto, o destaque e o código nas sugestões;
  - respostas do servidor antes e depois, nos dados reais, só leitura: 48 de 48 iguais como administrador, e 42 de 42 e 34 de 34 com dois acessos parciais simulados;
  - telas com dados fictícios, a 1280 e 390 px: 41 conferências em cada largura, sem falha (o botão do PDF com falha de rede, de servidor e documento fora do ar, a área, o voltar e o avançar, e as sugestões com teclado e clique);
  - dados reais, só leitura: os 30 PDFs de POP saem, o botão baixa o PDF nas duas larguras, os 13 POPs e o processo com página pública entregam o mesmo conteúdo, e o título da aba em nove trocas de tela;
  - checagem de tipos, `next build`, e o conversor de imagens presente no pacote das três rotas de PDF de POP conferidas.
- **Não conferido:** o conversor de imagens rodando na Vercel, que só dá para ver na prévia, baixando o PDF de um POP com imagens. Se ele não carregar lá, o PDF sai como antes, mais devagar.

## 326. Revisão do que mudou em 28/12 (28/12/2026)

O Rafael pediu uma revisão completa das alterações do dia: as janelas de etapa e de atividade (decisão 322) e a Biblioteca (decisões 323 a 325). Todo o código alterado foi relido, e o que já existia e foi tocado foi comparado com o comportamento anterior.

- **Sem achado de acesso nem de conteúdo:** nenhuma rota entrega rascunho, nem documento a quem não pode consultar.
- **Corrigido, PDF com o código antigo:** o PDF de POP baixado pela Biblioteca mostrava o código do dia da publicação, e a página, as listas e a busca mostravam o de hoje. Nos 30 POPs que trocaram de código, eram dois códigos para o mesmo documento. Agora o PDF da Biblioteca leva o código de hoje. O PDF da página pública não mudou.
- **Corrigido, download:** o link do download entra na página antes do clique, como nos outros downloads do INCFlow. Fora dela, navegadores antigos ignoram o clique, e o PDF não baixava.
- **Corrigido, aviso da área:** a área que não existe aparecia como "Documento não encontrado". Agora é "Área não encontrada".
- **Mais leve:** a página de busca rodava a busca duas vezes a cada letra, e agora roda uma; as listas e as sugestões procuravam o nome da área e do processo item por item, e agora têm os nomes à mão; as rotas de documento liam a pessoa e o acesso duas vezes por pedido, e agora leem uma.
- **Sem migração.**
- **Fica para decidir ou acompanhar:** ver "Em aberto".
- **Verificado:**
  - `npm run testar:biblioteca`: 162 conferências, sem falha. A nova lê o texto do PDF e confere o código;
  - o PDF do editor dos 91 POPs, no código de antes das mudanças do PDF e no de agora, só leitura: nenhum erro e o mesmo número de páginas nos 91;
  - as outras rotas de PDF, só leitura: 13 de 13 PDFs públicos de POP, 12 de 12 de versões, 5 de 5 de regras e 3 de 3 de etapas;
  - dados reais, só leitura: 8 PDFs de POPs que trocaram de código saem com o código de hoje; os 30 PDFs de POP da Biblioteca; o caminho inteiro a 1280 e 390 px (19 conferências); o título da aba (9); o botão do PDF nas duas larguras; os 13 POPs e o processo com página pública iguais na Biblioteca;
  - telas com dados fictícios: 41 conferências a 1280 e 41 a 390 px; as janelas de etapa e de atividade (decisão 322), 54 conferências; ir do INCFlow à Biblioteca e voltar, com título, estilo e o voltar do navegador (5);
  - o estilo da Biblioteca não tem regra fora do escopo dela; checagem de tipos, 115 rotas com regra e `next build`.
- **Não conferido:** o conversor de imagens rodando na Vercel. A prévia pede o login da Vercel, e a produção ainda estava com o código anterior: os PDFs de lá saíam com a transparência nas imagens. Depois da promoção, dá para conferir pela produção, do mesmo jeito.

## 327. Biblioteca, etapa 2: busca pelo texto de dentro (29/12/2026)

O Rafael aprovou o plano (`docs/superpowers/plans/2026-12-28-biblioteca-etapa-2-busca-completa.md`) e autorizou 10 agentes: seis implementaram, dois revisaram a etapa inteira (um o código, outro a lógica e o acesso), um aplicou as correções e um conferiu as correções.

- **O que a busca acha agora:** além de nome, código, identificação, área e processo do POP, o texto de dentro dos documentos publicados. No processo: a descrição e, de cada etapa e atividade, o nome, o texto e quem executa. No POP: o objetivo, quem executa, o nome de cada etapa e o texto de cada passo.
- **O resultado:** mostra a etapa e o trecho com a palavra em destaque, e o clique abre o documento naquela etapa. Achado na descrição ou no objetivo abre no topo. Quem executa aparece como "Quem executa: …".
- **Sugestões:** as do campo também acham pelo texto, mostram a etapa na segunda linha e abrem nela. O campo diz "Nome, código ou assunto". A tecla "/" leva o foco à busca.
- **Mostrar mais:** a página de busca desenha 50 resultados por vez e lembra quantos estavam abertos quando a pessoa volta de um documento.
- **Como funciona:** `GET /api/biblioteca/indice` entrega, da organização escolhida, os textos publicados dos documentos que estão no catálogo da pessoa. O índice sai do catálogo, então vale a mesma regra de acesso, sem segunda lista. Do banco, a leitura pede só campos da publicação. O navegador pede o índice no primeiro uso da busca, e a busca roda nele a cada letra.
- **Índice em dia:** o índice diz de qual catálogo é. Quando o catálogo da tela muda (publicação nova, documento que entra ou sai, outra organização), o índice guardado sai e é pedido de novo. Usar a busca também relê o catálogo com mais de um minuto: a aba parada na busca recebe o que mudou, com no máximo um pedido leve por minuto. Depois de uma falha, o navegador espera 20 segundos para tentar de novo, e a busca segue por nome.
- **Enquanto o índice chega:** a tela diz "Buscando…", e não "Nada encontrado".
- **Robustez:** um documento com a publicação fora do formato fica sem texto na busca, com aviso no registro do servidor, e não derruba o índice da organização.
- **Diferente do protótipo, de propósito:**
  - as palavras fixas do rótulo ("Etapa 1", "Objetivo") não são buscadas, só o nome da etapa ou da atividade. Com elas, "etapa" acharia quase todo documento;
  - o resultado abre na etapa que casa com mais palavras da busca, e não na primeira que casa. Antes, "caixa" abria a etapa que dizia "baixa", e a ordem das palavras mudava a etapa;
  - a primeira letra de uma palavra nova não esvazia a lista ("compra d" acha o mesmo que "compra");
  - número só casa por igual ou por começo: "10520" não acha "10521";
  - as palavras vazias ("para", "de") não contam no texto de dentro: "pa" não traz todo documento que tem "para".
- **Tamanho:** a organização maior tem 35 documentos publicados e um índice de 157 KB. Nesse ritmo, o limite de 2 MB do desenho corresponde a cerca de 450 documentos por organização. O servidor avisa no registro quando o índice passa de 2 MB. Com 5.000 documentos fictícios e um índice de 5,4 MB, a busca levou de 35 a 45 ms por letra no navegador.
- **Sem migração.**
- **Revisão:** nenhum achado de acesso. O revisor de lógica exercitou o índice com um banco de mentira e a regra de acesso de verdade e não achou caminho para texto de documento que a pessoa não consulta, de outra organização, de outro cliente, não publicado, arquivado ou de trabalho. Nenhum achado crítico. Os cinco achados importantes e a maior parte dos menores foram corrigidos numa rodada só, de 23 itens, e a conferência dessa rodada deu os 23 como corrigidos, sem problema novo crítico ou importante. O que ficou de fora está em "Em aberto".
- **Verificado:**
  - `npm run testar:biblioteca`: 269 conferências, sem falha (eram 162). A regra de quando pedir o índice virou função própria, com teste;
  - checagem de tipos, 116 rotas com regra e `next build`;
  - telas com dados fictícios, a 1280 e a 390 px: 180 conferências em cada largura (as 41 da etapa 1 continuam passando);
  - dados reais, só leitura, nas duas organizações: o índice tem exatamente os documentos publicados do catálogo; as partes do índice são as mesmas que saem da página de cada documento (38 de 38); 40 palavras que só existem no texto de dentro acham o documento, com etapa e trecho, e não acham nada sem o índice; com acesso parcial simulado, o índice só leva o que a pessoa consulta (22 conferências);
  - dados reais no navegador, só leitura, nas duas larguras: a busca por uma palavra que só existe numa etapa de um POP mostra um resultado, com a etapa e a palavra em destaque, sem passar por "Nada encontrado"; o clique abre o POP com a etapa no alto da tela; a sugestão abre na mesma etapa; a tecla "/" leva ao campo do topo (29 conferências em cada largura).
- **Não conferido:** a tecla "/" com AltGr num teclado de verdade (só com evento simulado); a prévia na Vercel, que pede o login da Vercel; partes de quem executa com dados reais, porque nenhum processo publicado tem etapas na versão publicada (ver "Em aberto").

## 328. Biblioteca, etapa 3: Leitor da biblioteca e entrada depois do login (29/12/2026)

O Rafael aprovou o plano (`docs/superpowers/plans/2026-12-29-biblioteca-etapa-3-leitor-e-entrada.md`) e autorizou 10 agentes: seis implementaram, dois revisaram a etapa inteira (um o código, outro a lógica e o acesso), um aplicou as correções e um conferiu as correções. As nove decisões do plano ficaram para o Rafael rever, e estão em `docs/decisoes-pendentes.md`, com as decisões tomadas durante a execução.

- **Papel novo:** "Leitor da biblioteca". Só consulta, na Biblioteca, o que está publicado. Não entra no INCFlow.
- **Capacidade nova:** "Consultar o publicado na Biblioteca". Todos os papéis têm. As rotas da Biblioteca conferem essa capacidade, e não a de ver o INCFlow.
- **No servidor, o papel novo só vale para consultar:** ter um recurso "à vista" no INCFlow passa a pedir a capacidade de ver, e não mais "ter um papel". Quem só tem Leitor da biblioteca recebe lista vazia nas listas do INCFlow (organizações, áreas, processos, POPs, fluxogramas, gravações, conversas, busca de referências) e "não encontrado" nas rotas de recurso. Sem isso, o papel novo abriria os rascunhos.
- **Tarefas continuam valendo:** quem é responsável por criar um POP, valida um POP, confirma regras ou foi convidado para uma conversa com a Maia recebe o acesso daquela tarefa e entra no INCFlow para fazê-la, mesmo sendo Leitor da biblioteca. O papel novo nunca soma nada à tarefa.
- **Acesso padrão:** as opções passam a ser Nenhum, Leitor da biblioteca, Leitor e Editor. Depois da migração, organização nova nasce com Leitor da biblioteca.
- **Onde o papel pode ser dado:** como qualquer papel, a uma pessoa ou a um grupo, na organização, na área, no processo ou no POP. Vale "o mais específico vence": dado num processo a quem herdava Leitor ou mais, ele tira dali a visão do INCFlow.
- **Entrada depois do login:** a entrada (`/`) decide no servidor. Vai para "Minhas tarefas" quem vê algo no INCFlow, tem um POP para criar ou validar, confirma regras ou tem conversa com a Maia convidada ou em andamento. Os demais entram pela Biblioteca. Um endereço da Biblioteca pedido antes do login continua valendo. Se a conferência falha, a entrada segue para "Minhas tarefas".
- **Endereço do INCFlow aberto por quem não tem nada lá:** o navegador leva à Biblioteca, no mesmo POP, processo ou área quando o endereço é de um deles. Quem tem conversa própria com a Maia não arquivada, em qualquer estado, não é desviado: ainda vê o resultado e corrige a ficha. Os dados já estão protegidos no servidor; o desvio só evita uma tela vazia.
- **"Ir para o INCFlow":** some do menu da conta da Biblioteca para quem seria desviado.
- **Telas do Controle de acesso:** a tabela de papéis ganhou a coluna e a linha novas ("Ver processos, POPs, fluxogramas e regras" ganhou "no INCFlow" no fim), e o popup Acessos oferece o papel novo.
- **Relatório da organização em Excel:** escolhia os POPs por "tem papel" e passa a escolher por "vê no INCFlow", para o papel novo não entrar nele.
- **Migração `0050_leitor_da_biblioteca.sql`, aplicada pelo Rafael:** a tabela de acessos passa a aceitar o papel novo, e o acesso padrão das organizações que hoje é Leitor vira Leitor da biblioteca. A troca só acontece na primeira vez: rodar o arquivo de novo não desfaz o Leitor escolhido depois. Antes dela, escolher o papel novo mostra "O papel Leitor da biblioteca ainda não está disponível. Falta aplicar a migração 0050.", e nada é gravado.
- **A ordem de aplicar importa:** a versão anterior à etapa 3 não conhece o papel novo. Com ele gravado, ela mostra a organização, as áreas e o fluxograma de trabalho a quem só devia consultar e responde com erro a quem depende desse acesso (rodado pelos dois revisores, com o código de antes). Por isso a 0050 só pode ser aplicada com o código da etapa 3 já em produção, e o papel não deve ser dado pela prévia enquanto a produção estiver na versão anterior. O aviso está no começo do arquivo da migração, e o passo a passo, em "Em aberto" e em `docs/controle-de-acesso.md`.
- **O que os dados de hoje dizem (só leitura):** 27 pessoas, sendo 1 administradora, 15 com papel próprio, 1 só com tarefa atribuída e 10 sem nada. Nenhuma das duas organizações tem acesso padrão, então a migração não muda o acesso de ninguém. Para as 10 pessoas sem nada passarem a consultar, é preciso escolher "Leitor da biblioteca" como acesso padrão de cada organização.
- **O que muda já na publicação do código, antes da migração:** só a entrada. As 10 pessoas sem nada passam a cair na Biblioteca, que para elas fica vazia até o acesso padrão ser escolhido, e deixam de alcançar "Meu perfil". Uma delas tem uma conversa concluída com a Maia: entra pela Biblioteca e chega à conversa por "Ir para o INCFlow". O ideal é aplicar a migração e escolher o padrão no mesmo dia da publicação.
- **Revisão:** o código da etapa foi dado como certo pelos dois revisores. O de lógica comparou o controle de acesso de antes com o de agora em 90.000 situações sorteadas, chamou de verdade as 27 rotas livres com quem só consulta e fez 900 comparações na Biblioteca: sem o papel novo nada muda, e com ele a pessoa consulta e não vê nada do INCFlow. Um achado crítico, que não é de código: a ordem de aplicar a migração. Dois importantes: rodar a migração de novo desfazia uma escolha posterior, e quem já tinha conversado com a Maia cairia para sempre em "Minhas tarefas" vazia. Tudo isso e os menores entraram numa rodada única de dez itens. A conferência da rodada aprovou os dez, com cinco menores, corrigidos na revisão da decisão 329.
- **Verificado:** os números do estado final estão na decisão 329.
- **Não conferido:** a entrada com um login de verdade (só as funções do servidor, com teste e com os dados reais); a prévia na Vercel, que pede o login da Vercel; a largura da coluna "Papel" no Excel aberto.
- **Ligado em 29/12/2026:** o Rafael promoveu o código, aplicou a 0050 e salvou o acesso padrão "Leitor da biblioteca" nas duas organizações. Conferido depois, só leitura, com os dados reais: nada está restrito; as 26 pessoas que não são administradoras consultam os 38 documentos publicados; ninguém passou a ver nada no INCFlow; as 10 pessoas que não veem nada lá não têm permissão nenhuma no INCFlow, e o índice da busca delas é igual ao catálogo; ao entrar, 16 pessoas vão para "Minhas tarefas" e 10 para a Biblioteca.
- **Conversor de imagens do PDF (decisões 325 e 326), conferido na produção no mesmo dia:** em dois PDFs públicos de POP baixados de lá, os 6 prints saíram sem transparência, embora os originais a tenham. A única imagem transparente é o logo do modelo.

## 329. Revisão do que mudou nas etapas 2 e 3 da Biblioteca (29/12/2026)

O Rafael pediu, para depois do último agente, uma revisão completa de tudo o que mudou no dia: a busca pelo texto de dentro (decisão 327) e o Leitor da biblioteca com a entrada (decisão 328). O código foi relido inteiro, com uma passada de revisão de código sobre as duas etapas e os cinco pontos que a conferência das correções deixou abertos.

- **Sem achado de acesso nem de conteúdo no que está valendo:** nenhuma rota entrega rascunho, nem documento a quem não pode consultar.
- **Corrigido, sugestão da busca:** a sugestão marcada com as setas perdia a marca quando os textos de dentro chegavam, e o Enter abria a página de busca em vez do documento. Agora a marca segue a mesma sugestão.
- **Corrigido, campo de busca do topo:** ao escolher a sugestão de outra etapa do documento já aberto, o campo ficava com a busca anterior, e a seguinte se juntava a ela. Agora o campo recomeça vazio.
- **Corrigido, destaque falso:** a marca fixa "Processo não publicado" aparecia destacada como achado quando a busca tinha "pro" ou "publicado".
- **Corrigido, desvio para a Biblioteca:** um clique no item da própria tela, com o desvio a caminho, deixava a pessoa na moldura vazia do INCFlow. O desvio agora troca a página inteira. Uma conferência que falha não apaga mais quem está logado, e quem ganhou acesso com a aba aberta é conferido uma vez só.
- **Corrigido, papel que o código não conhece:** era ignorado, e num lugar mais específico a pessoa voltava a herdar o acesso de cima. Agora fecha o lugar: ali a pessoa fica sem papel e não herda. É a proteção para o próximo papel que for criado.
- **Corrigido, pedidos à toa:** depois de sair do INCFlow para a Biblioteca, a aba continuava pedindo as regras pendentes ao servidor a cada minuto. Agora para, e recomeça na volta.
- **Corrigido, IA do perfil:** a revisão de texto com IA do campo de atividades do perfil era livre para qualquer pessoa logada, inclusive quem só consulta e não alcança mais o perfil. Agora vale para quem alcança o perfil, e o custo desse campo não entra mais na conta de um processo.
- **Corrigido, Biblioteca sem documentos:** quem só consulta e ainda não tem acesso lia "Nenhum documento publicado.", com 38 documentos publicados. Agora lê "Você ainda não tem documentos para consultar. Peça acesso a quem administra o INCFlow.". Quem usa o INCFlow continua lendo o texto de antes.
- **Mais leve:** a rota que diz quem está logado lia o cadastro duas vezes por pedido, e agora lê uma.
- **Testes:** três buracos fechados (a organização nova sem as tabelas de acesso, o endereço de área com algo depois, e a contagem das rotas livres chamadas).
- **Sem migração nova.** A 0050 não mudou nesta revisão.
- **Fica para decidir ou acompanhar:** ver "Em aberto".
- **Verificado, no estado final:**
  - `npm run testar:biblioteca`: 475 conferências, sem falha, duas vezes seguidas (eram 269 antes da etapa 3). Cada teste novo falhou quando o código que ele protege foi estragado de propósito;
  - checagem de tipos, 116 rotas com regra e `next build`, com a entrada `/` decidida no servidor;
  - migração 0050 num PostgreSQL local, criado e apagado para isso: 22 conferências. Antes dela o banco recusa o papel; depois, só o acesso padrão Leitor de organização vira Leitor da biblioteca; rodar de novo, com ou sem o bloco opcional, não muda nada, nem depois de alguém escolher Leitor como padrão;
  - dados reais, só leitura: o acesso das 27 pessoas aos 156 recursos (2 organizações, 11 áreas, 51 processos e 92 POPs) é idêntico no código de antes da etapa 3 e no de agora; na simulação do acesso padrão Leitor da biblioteca, só na memória, ninguém muda no INCFlow, e as 10 pessoas sem nada passam a ter 38 documentos publicados, com o índice da busca igual ao catálogo (8 conferências); ao entrar, 16 pessoas vão para "Minhas tarefas" e 10 para a Biblioteca;
  - o controle de acesso de antes contra o de agora, em 30.000 situações sorteadas em cada um de três conjuntos (sem o papel novo, com ele misturado e só com ele): nenhuma diferença inesperada. Na Biblioteca, 900 comparações entre Leitor e Leitor da biblioteca: iguais;
  - telas com dados fictícios, a 1280 e a 390 px: as da etapa 1 (41 em cada largura), as da busca (139 em cada largura), as do Controle de acesso (43 em cada largura) e o roteiro da entrada (81), mais quatro baterias novas: o desvio (145), as regras pendentes com relógio simulado (12; eram 9 certas e 3 falhas antes do conserto), a Biblioteca sem documentos (45) e o campo de busca (25; 8 falhavam antes do conserto);
  - as janelas de etapa e de atividade (decisão 322), com dados reais e as escritas interceptadas: 54 conferências.
- **Não conferido:** a entrada com um login de verdade; a prévia na Vercel, que pede o login da Vercel; a tecla "/" com AltGr num teclado de verdade; a largura da coluna "Papel" no Excel aberto; o conversor de imagens do PDF na Vercel (decisão 326). Hoje não há área, processo nem POP de acesso restrito nos dados reais: o comportamento do restrito com o papel novo está provado só com dados fictícios.

## 330. Biblioteca, etapa 4: ícone da área (29/12/2026)

Última etapa do desenho da Biblioteca (decisão 323). O Rafael aprovou o plano (`docs/superpowers/plans/2026-12-29-biblioteca-etapa-4-icone-da-area.md`) vendo uma prévia das telas.

- **Onde se escolhe:** no menu "…" da página da área, no item **"Personalizar"**, para quem pode organizar a área. O nome foi escolha do Rafael, para não confundir com o caminho do processo; a alternativa, um quadro ao lado do nome da área, ficou de fora. Ao lado de "Personalizar" aparece o ícone atual da área.
- **A janela:** o seletor do processo (decisões 133 a 136), sem a escolha de cor. O botão que tira o ícone se chama "Ícone padrão", porque a área sempre mostra um ícone. No processo nada mudou.
- **Onde aparece:** nos cartões de área do INCFlow, na cor de cada área, e nos da Biblioteca, na cor da marca. Sem escolha, o ícone padrão de área. Na vista em lista das áreas continuam as iniciais.
- **No banco:** `areas.icone`, no formato do ícone do processo e sempre sem cor. **Migração 0051, aplicada pelo Rafael**, antes ou depois do código. Antes dela, "Personalizar" não aparece e o resto funciona como hoje.
- **Segurança:** o navegador manda só o nome do ícone (`PUT /api/areas/[id]/icone`), e o desenho guardado é o do catálogo do servidor.
- **Não muda:** a data de atualização da área.
- **Quanto demora na Biblioteca:** até 30 segundos para quem abre a página; quem já está com ela aberta vê ao mudar de página ou voltar para a aba, depois de um minuto.
- **Corrigido de passagem:** no celular, o menu "…" das páginas da área, da organização e da gravação abria em parte fora da tela, com os ícones cortados. Agora abre embaixo da fileira de botões. O texto dos itens em vermelho dos menus ficou alinhado com os outros.
- **Revisão:** um agente revisou a etapa inteira. O único achado importante foi do conserto do menu: na página da gravação ele ainda podia cobrir o botão ou sair da tela. Reproduzido, corrigido e conferido em oito larguras.
- **Verificado, no estado final:** 498 conferências automáticas (eram 475), checagem de tipos, 117 rotas com regra e `next build`. Telas com dados fictícios: 75 conferências a 1280 px e 76 a 390 px, mais 50 do menu de 320 a 720 px. Antes do conserto do menu, que não alcança a Biblioteca, as telas antigas dela: 41 em cada largura e 45 dos estados vazios. A migração, num PostgreSQL local criado e apagado para isso: as linhas ficam como estavam e rodar de novo não apaga um ícone guardado. Com dados reais, só leitura, no banco ainda sem a coluna: as 11 áreas, as 2 organizações e a Biblioteca saem iguais no código de antes e no de agora.
- **Ligado em 29/12/2026:** o código foi promovido e a 0051 aplicada. Depois de o Rafael salvar os primeiros ícones, conferido só com leitura: 3 áreas com ícone, sem cor, com o desenho igual ao do catálogo do servidor e com a data de atualização de antes. Uma delas já aparece com o ícone na Biblioteca; as outras duas não têm documento publicado, e por isso não aparecem lá.
- **Não conferido:** as telas em produção com login de verdade.
- **Corrigido depois, a busca de ícones (29/12/2026):** 699 dos 2.119 ícones não eram achados nem pelo próprio nome, porque o índice descartava as palavras com menos de três letras ("de", "em", "x", "wi fi") e a busca exigia todas as digitadas. Agora o índice guarda todas, e as palavras de ligação não contam quando há outras ("carrinho de loja"). Vale no processo e na área. Conferido: todos os ícones são achados pelo nome, 504 conferências, checagem de tipos, `next build` e a janela a 1280 e 390 px.

## 331. Ícones do Lucide na versão 1.96.0 (29/12/2026)

Pedido do Rafael, depois de conferir se a biblioteca de ícones tinha novidade. Atualiza as decisões 133 e 134: de 1.80.0 para 1.96.0, de 2.119 para 2.212 ícones.

- **Novos:** 105 nomes, dos quais 95 são ícones novos (esportes, pessoas em várias posições, elevador, escada, volante, colher de pedreiro, guarda-roupa, profissional de saúde e outros). Traduzidos olhando o desenho, com nome, palavras de busca e categoria.
- **Mudaram de nome:** 10, que mantêm o nome em português de antes (Bicicleta, Acessibilidade, Pessoa em pé, os de link e de navegação e o de vídeo horizontal). **Saíram:** 2, "Dividir na horizontal" e "Dividir na vertical".
- **Redesenhados pelo Lucide:** 492. Processo ou área que já tem um deles continua com o desenho antigo, que fica guardado junto, até alguém escolher o ícone de novo. Nenhum ícone gravado usa um dos nomes que mudaram ou saíram.
- **Nome ajustado:** `user-round-clock` passou de "Pessoa com relógio" a "Pessoa redonda com relógio", porque o Lucide agora tem os dois.
- **A troca vale na hora:** o navegador guarda o catálogo por um dia. O endereço passou a levar a versão (`/api/icones?v=1.96.0`), e ninguém fica com a lista antiga.
- **Para a próxima atualização:** trocar a versão no `package.json` e em `VERSAO_DO_LUCIDE` (`lib/icones/index.ts`) e rodar `npm run testar:biblioteca -- icones`, que aponta tradução que falta ou sobra, nome repetido, categoria errada e desenho cortado pelo filtro de segurança.
- **Sem migração.** A licença continua a ISC.
- **Verificado:** 513 conferências, checagem de tipos, `next build`, e as janelas da área e do processo a 1280 e 390 px (42 em cada largura).

## 332. Remover da Biblioteca (29/12/2026)

O Rafael publicou um processo e percebeu que não havia como tirá-lo da Biblioteca sem arquivar: a chave da página pública cuida só do link público. O plano (`docs/superpowers/plans/2026-12-29-tirar-da-biblioteca.md`) foi aprovado sobre uma proposta em imagem, com os textos dele.

- **Onde fica:** num cartão "Biblioteca" com liga e desliga, em cima do "Página pública", na página do processo e na do POP, para quem pode publicar. Nada no menu "…".
- **Ao desligar**, a janela "Remover da Biblioteca" pergunta "Deseja realmente remover este processo da biblioteca? Ele não ficará disponível para consultas." (ou "este POP"). Ao ligar, nada é perguntado.
- **Os dois cartões mostram só a versão e a data da publicação.** Os textos que explicavam a página pública saíram; no lugar, "Acesso sem login. Link público.". O cartão da Biblioteca tem o botão "Abrir na Biblioteca" enquanto o documento está nela.
- **O que está fora some da Biblioteca inteira:** listas, busca, sugestões, página, PDF, imagem do fluxograma e arquivos. Pelo endereço, responde "não encontrado" na hora; nas listas, em até 30 segundos. Citado no texto de outro documento, aparece sem link.
- **Processo e POPs:** o processo leva os POPs dele e os traz de volta. Um POP também sai sozinho. Com o processo fora, a chave do POP fica apagada, com a dica "O processo deste POP está fora da Biblioteca".
- **Cada chave cuida do seu lugar:** remover da Biblioteca não desliga o link público, e publicar uma versão nova não põe de volta. A versão publicada, o histórico e a data de atualização não mudam.
- **O selo (muda a decisão 130):** no alto da página e nas listas, "Offline" deixa de existir. O selo diz "Rascunho", "Publicado" ou "Fora da Biblioteca". A página pública tem a situação dela no próprio cartão.
- **No banco:** `fora_da_biblioteca_em` em `processos` e `pops`. Nula, o publicado aparece na Biblioteca; com data, está fora desde então. **Migração 0052, aplicada pelo Rafael**, antes ou depois do código. Antes dela, o cartão "Biblioteca" não aparece e nada está fora.
- **Rascunho e arquivado:** a chave fica apagada. Copiar um processo ou um POP não copia a marca.
- **Ligado em 29/12/2026:** a 0052 aplicada (51 processos e 92 POPs, com a coluna vazia) e o código promovido. Pouco depois, o primeiro processo foi removido. Conferido só com leitura: ele saiu do catálogo, e a página, o PDF e a imagem do fluxograma respondem "não encontrado".
- **Revisão:** um agente revisou a mudança inteira. Nada crítico. Corrigido depois da primeira promoção:
  - quem religava a chave e clicava em "Abrir na Biblioteca" podia ver o processo sem os POPs por até 30 segundos, com a frase "Nenhum POP publicado.". Agora a página relê as listas quando o documento acabou de voltar;
  - POP marcado como publicado, mas sem versão guardada (de antes da decisão 32), aparecia como "Disponível", com um botão que levava a "não encontrado". Há 2 assim nos dados reais. Agora o cartão diz "Não publicado", com a chave apagada, até alguém publicar;
  - acabamentos: a chave de quem não pode publicar não mostra mais a dica da ação, e o nome da coluna lateral para leitor de tela cita a Biblioteca;
  - testes novos: publicar de novo, arquivar, restaurar e copiar não gravam a marca de removido.
- **Verificado, no estado final:** 575 conferências automáticas (eram 513), checagem de tipos, 119 rotas com regra e `next build`. Telas com dados fictícios, a 1280 e a 390 px: 133 conferências em cada largura, e as antigas da Biblioteca, 41 em cada. A migração, num PostgreSQL local criado e apagado para isso: as linhas ficam como estavam, e rodar de novo não apaga a marca. Com dados reais, só leitura, antes e depois da migração: processos, POPs, áreas e Biblioteca iguais no código de antes e no de agora, fora o processo removido.
- **Não conferido:** as telas em produção com login de verdade.

## 333. Quem só tem a Biblioteca não vê mais a tela do INCFlow (29/12/2026)

Pedido do Rafael: quem só tem a Biblioteca e digitava um endereço do INCFlow, como `/app/tarefas`, via a tela dele por um instante antes de a Biblioteca abrir.

- **Causa:** o desvio (decisões 328 e 329) era feito no navegador. O servidor mandava a moldura do INCFlow, com o menu e sem nenhum dado, e só depois a página perguntava quem era a pessoa.
- **Agora o servidor decide antes** (`proxy.ts`), para qualquer endereço de `/app` aberto no navegador: responde com o endereço da Biblioteca, no mesmo processo, POP ou área quando há um, e a tela do INCFlow nem é enviada. A regra de quem pode ficar é a mesma (`usaOIncflow`).
- **O desvio no navegador continua** como reserva, para a troca de tela dentro do app e para quando a conferência no servidor falha. Nesse caso a página abre, sem dados.
- **Permissões, conferidas no servidor:** com uma pessoa que só tem a Biblioteca, foram chamadas as rotas de dados do INCFlow. Nenhuma devolveu dado dele: as de documento respondem "não encontrado" ou "sem acesso", e as listas vêm vazias.
- **Custo:** uma leitura do cadastro a cada endereço do INCFlow aberto no navegador. A troca de tela dentro do app não muda.
- **Verificado:** 587 conferências automáticas (eram 575), checagem de tipos, 119 rotas com regra e `next build`. Com o sistema montado para produção, login ligado e um banco fictício: as 23 páginas do INCFlow, 158 chamadas às rotas de dados e o navegador a 1280 e 390 px, em que a moldura do INCFlow não aparece em nenhum momento; quem tem papel de Leitor continua entrando.
- **Sem migração. Não conferido:** em produção, com login de verdade.

## 334. Quem acessa cada documento (29/12/2026)

Pedido do Rafael: com muitos processos e POPs, achar quem tem acesso a um POP específico dava trabalho. A tela respondia bem "onde esta pessoa tem acesso" e não respondia "quem acessa este documento, e por quê". O plano (`docs/superpowers/plans/2026-12-29-quem-acessa-cada-documento.md`) saiu de duas propostas em imagem, e tem duas entregas.

**Entrega 1: aba "Documentos"**, em Controle de acesso, só para administradores e só de consulta.

- **Como se usa:** o administrador digita o nome, o código ou a identificação de um POP, processo, área ou organização, e vê as pessoas com acesso, uma por linha, com o papel que vale ali e de onde ele vem ("Grupo Compras, na área Compras"). Os grupos já vêm abertos em pessoas.
- **Filtros:** "Todas", "Editam", "Só leem", "Só Biblioteca", "Com mais acesso" e "Só parte". Cada pessoa cai em um só, e o filtro sem ninguém não aparece.
- **"Só parte":** quem não tem papel no documento, mas tem algo de dentro dele ou confirma as regras do processo. Aparece no fim, e a linha diz o quê: "Editor em 1 POP", "Leitor em 1 processo", "Confirma as regras em 1 processo".
- **"Também":** o papel no lugar não conta tudo. Com o acesso padrão, todo mundo é Leitor da biblioteca na organização, e alguns são Editores de uma área ou cuidam de um POP de dentro. A linha dessas pessoas ganha "Também: Editor em 1 área", e quem não edita o documento mas tem algo a mais fica no filtro "Com mais acesso", e não em "Só Biblioteca". Vale o mesmo para quem tem papel no processo e também confirma as regras dele. Cada ponto em que o papel sobe conta uma vez: Editor de uma área é "1 área", e os processos dela não contam de novo.
- **Sempre atual:** a cada volta à aba, a lista de documentos e a consulta aberta são pedidas de novo, porque os acessos mudam nas outras abas. O documento escolhido continua.
- **Se a lista de documentos não carrega,** a tela avisa, não diz que o documento não existe, e tenta de novo quando a pessoa volta ao campo.
- **Não entram:** documentos arquivados e o convite para uma conversa com a Maia, que não é acesso ao documento. O POP sem processo entra, sem caminho.
- **Administradores** aparecem, com "Acessa tudo".
- **Uma conta só:** a explicação sai da mesma regra que o servidor usa para liberar ou negar (`Acesso.explicar`, em `lib/server/acesso.ts`). Antes, a tela "Acessos de fulano" fazia a conta por outro caminho, que podia divergir. Essa tela não mudou nesta entrega.
- **Sem migração.** Duas rotas novas, só para administradores: `GET /api/acessos/documentos` e `GET /api/acessos/quem`.
- **Fica de fora, por decisão minha:** a mesma lista dentro do botão "Acessos" de cada documento, exportar para Excel e guardar na URL o documento consultado.
- **Revisão:** um agente revisor leu a entrega. Comparou o código de antes e o de agora em 400 bancos sorteados, com 1.600 pessoas, e não achou diferença no acesso de ninguém. Apontou cinco problemas na tela, todos corrigidos com teste que falhou antes: o "Também" (com o acesso padrão, quem edita dentro do lugar aparecia só como Leitor da biblioteca), quem confirma as regras e também cuida de POPs do processo, a lista velha depois de mudar um acesso em outra aba, a busca dizendo "nenhum documento" quando a lista não tinha carregado, e a falta de teste para "no mesmo lugar, o papel individual vence o padrão". O POP sem processo, que a busca não achava, também foi corrigido. Os acabamentos que ficaram estão em "Em aberto".
- **Verificado:** 658 conferências automáticas (eram 587; a conta já inclui o servidor da entrega 2), checagem de tipos, 123 rotas com regra e `next build`. O acesso de cada pessoa saiu idêntico no código de antes e no de agora em 90 mil situações sorteadas. Telas com dados fictícios: 52 conferências a 1280 px e 55 a 390 px. Com dados reais, só leitura: em 4.185 pares de pessoa e documento, a explicação diz sempre o papel que vale; nos 155 documentos, as 1.285 linhas batem com o acesso de cada pessoa lido sozinho, em cerca de 10 idas ao banco por consulta.
- **Não conferido:** a tela em produção com login de verdade.

**Entrega 2: aba "Visão geral"**, também só para administradores e só de consulta.

- **Como se usa:** as pessoas ficam nas linhas e as áreas de uma organização nas colunas. Cada casa mostra o papel da pessoa na área. Com mais de uma organização, a escolha fica em cima. "Buscar pessoa" filtra as linhas.
- **A casa:** o papel que vale na área ("Editor", "Biblioteca"); "2 POPs" ou "1 processo" para quem não tem papel na área e só tem itens de dentro; um ponto para quem não tem acesso.
- **"+2" ao lado do papel:** a pessoa tem mais em 2 itens da área, um papel maior ou a confirmação das regras de um processo. Sem essa marca, com o acesso padrão ligado, quem cuida de um POP pareceria só Leitor da biblioteca. A legenda dela só aparece quando alguma casa a tem.
- **O clique na casa** abre um painel ao lado, com o papel na área, de onde ele vem, e os processos e POPs de dentro em que a pessoa tem algo dado ali mesmo. Fecha com Esc ou com um clique fora, e acompanha a casa se a tabela rolar.
- **Muitas áreas:** a tabela rola para o lado dentro do cartão, com a coluna das pessoas presa. A página não rola. Até seis áreas cabem a 1280 px, com os nomes longos em duas linhas.
- **No celular** a tabela não cabe: a pessoa escolhe a organização e a área, e vê quem tem acesso ali. O toque abre o mesmo detalhe embaixo da linha. Não há busca de pessoa, como na imagem aprovada.
- **Administradores** não aparecem, e o rodapé diz isso.
- **Sempre atual:** a cada volta à aba, os dados são pedidos de novo, na mesma organização.
- **Sem migração.** Duas rotas, só para administradores: `GET /api/acessos/visao` e `GET /api/acessos/visao/casa`. A visão lê cada tabela uma vez, sem uma consulta por pessoa.
- **Se o pedido falha,** a tela avisa e oferece "Tentar de novo". O que já estava na tela e a escolha de organização continuam. Na troca de organização, a escolha vale na hora e aparece "Carregando…" até os dados chegarem, sem a tabela da organização anterior sob o nome da nova.
- **Revisão:** um agente revisor leu a entrega e as correções da entrega 1. Comparou a casa, a linha de quem acessa a área e o detalhe em 400 bancos sorteados (3.790 casas), sem diferença no papel nem na presença. Apontou três problemas, corrigidos com teste que falhou antes: o "+1" contava a confirmação das regras e o detalhe não a mostrava; a troca de organização com resposta lenta não reagia; e um erro ao atualizar apagava a tela inteira. Corrigidos também: o painel solto ao estreitar a janela, e o filtro da aba Documentos que sumia na volta à aba e deixava a lista sem nenhum filtro marcado.
- **Verificado:** 664 conferências automáticas, checagem de tipos, 123 rotas com regra e `next build`. Telas das duas abas com dados fictícios: 124 conferências a 1280 px e 105 a 390 px. Com dados reais, só leitura: nas duas organizações, as 61 casas com acesso batem com quem acessa cada área, toda casa "em parte" tem no detalhe os itens que conta, e todo "+N" tem os N itens que o explicam; a visão mais lenta levou cerca de meio segundo.
- **Não conferido:** a tela em produção com login de verdade.

**No ar em 29/12/2026:** o Rafael promoveu as duas abas (`0323902`). O que ficou para ele decidir ou rever está em `docs/decisoes-pendentes.md`.

## 335. Demonstração com a câmera: protótipo (29/12/2026)

Projeto novo, pedido pelo Rafael: a Maia vê pela câmera do telefone enquanto a pessoa mostra uma atividade, e a conversa vira um rascunho de POP com fotos. O desenho está em `docs/superpowers/specs/2026-12-29-maia-demonstracao-com-camera-design.md` e o plano em `docs/superpowers/plans/2026-12-29-maia-demonstracao-com-camera.md`. Esta decisão cobre o protótipo, feito para o piloto. Ele ainda não está ligado ao convite nem ao POP de verdade.

- **Onde fica:** `/app/laboratorio/demonstracao`, só para administradores, sem item no menu. A conversa só liga no telefone. No computador ficam a lista, o rascunho, as anotações e a comparação.
- **Um teste** tem uma atividade e um modo: com câmera ou sem câmera. O teste sem câmera existe para comparar os dois rascunhos da mesma atividade.
- **Antes de ligar,** a pessoa lê o aviso e marca que entendeu. Ao ligar, o telefone pede microfone e câmera juntos (pedido do Rafael). A câmera fica liberada e desligada até a pessoa tocar em "Ligar câmera".
- **Na ligação:** a última fala da Maia em letra grande, "Pausar" no alto, e embaixo o microfone, a câmera e o botão "Foto". O menu do app some, para um toque errado não derrubar a conversa.
- **Fotos:** a pessoa toca em "Foto", ou a Maia diz "Vou registrar essa imagem." e a foto sai um segundo depois. Toca um som, a tela mostra a foto por dois segundos e a Maia confirma em voz alta quando foi ela quem pediu. Até 30 fotos por teste. O INCFlow não grava o vídeo.
- **Tempo:** 20 minutos por teste, somando as ligações. A Maia é avisada aos 15 e aos 19 minutos. Depois de 5 minutos sem fala (2 no teste sem câmera), ela pergunta se a pessoa ainda está aí, e a ligação para se ninguém responder.
- **Fim da ligação:** a Maia se despede com "obrigada pela conversa" e a ligação se encerra sozinha 3 segundos depois, mesmo que a pessoa responda "obrigado, tchau". Queda, silêncio e fim do tempo tocam um som, porque quem trabalha com as mãos não olha para a tela.
- **Depois da ligação:** quem pausou, caiu ou foi interrompido vê "Voltar à conversa" em destaque. Depois da despedida ou do fim do tempo, o destaque é o passo seguinte. Gerar o rascunho com tempo sobrando pede confirmação, porque depois dele não dá para voltar à conversa.
- **Escolha das fotos:** as fotos ficam guardadas só no telefone até a pessoa escolher quais entram. Só as marcadas são enviadas. A escolha não se perde se o envio falhar.
- **Rascunho:** gerado pelo Claude a partir do texto da conversa e das fotos aprovadas, no formato do POP (executor, tempo, frequência, materiais, ferramentas, etapas com passos, cuidados e "Para confirmar"). O que veio da imagem leva a marca "Surgiu da imagem". Ninguém publica nada: é só um rascunho na tela.
- **Para o piloto:** a página mostra o que o app contou (duração, quedas, fotos, custo), tem um formulário de anotações e põe dois rascunhos da mesma atividade lado a lado. "Ler sem fotos e sem marcas" esconde o que entrega qual teste teve câmera, e o endereço com `?limpo=1` já abre assim.
- **Nada se perde fácil:** a conversa é guardada a cada 15 segundos e no fim. Se a rede cair na hora de guardar, ela fica no telefone e volta depois de recarregar a página. A conversa guardada só cresce: um salvamento atrasado ou outra aba não passam por cima dela. Se o teste mudou em outro lugar, ou a conversa está aberta em outro aparelho, a ligação não abre.
- **As entrevistas de hoje não mudaram.** Em `lib/server/entrevistas.ts` entraram só seis `export`, e em `lib/server/ia.ts`, o tipo de um campo. Sem migração: os testes ficam em arquivos, no armazenamento.
- **Sete rotas novas,** todas só para administradores, em `/api/laboratorio/demonstracao`.
- **Prova nos telefones** (`/app/laboratorio/demonstracao/prova`), feita pelo Rafael em 29/12/2026 num Android e num iPhone: a Maia vê a câmera, a foto é legível e o microfone continua quando a câmera liga. Não foi testado em nenhum dos dois: desligar a câmera no meio da conversa, e a volta depois da tela bloqueada. Ficou como ponto 27 de `docs/decisoes-pendentes.md`, para antes do piloto.
- **Três análises antes das telas** (uso, produto e situações) deram os ajustes A a H do desenho, aprovados pelo Rafael.
- **Três agentes depois das telas** (lógica de uso; revisão do código e das rotas; e um que usou o protótipo num navegador com câmera de mentira para tentar quebrá-lo). Acesso e rotas estavam certos. Os problemas que acharam foram corrigidos numa passada, cada um com um teste que falhou antes. Os principais: gerar o rascunho pelo computador deixava de fora as fotos que estavam no telefone; a câmera e o microfone podiam continuar ligados depois de pausar ou de uma ligação que falhou; uma conversa que não chegou ao servidor sumia ao recarregar; um salvamento atrasado passava por cima do final; a despedida não encerrava se a pessoa respondesse; a tela dizia "Pode fechar esta página" enquanto as fotos ainda subiam.
- **Verificado:** 886 conferências automáticas, checagem de tipos, 130 rotas com regra e `next build`. O motor da ligação roda nos testes com navegador, ligação e servidor de mentira. Telas com câmera e ligação de mentira, a 390 px: 61 conferências no caminho inteiro, 23 de tempo, queda e silêncio, 47 dos outros caminhos e 62 da prova.
- **Não conferido:** nenhuma conversa de verdade com a Maia foi feita nas telas do teste, só na prova. O som da foto, a voz da Maia confirmando a foto, a despedida e o rascunho gerado pelo Claude com fotos reais só serão vistos no primeiro teste num telefone. A tela a 200% de zoom também não foi conferida.

**Primeiro teste do Rafael num Android (30/12/2026), já com o protótipo no ar:** as teclas de volume mostravam o volume de chamada, mas o som da Maia não mudava. Para abaixar, era preciso abrir o controle de som do Android e mexer no volume de mídia.

- **Causa provável:** no Android, o Chrome decide ao abrir cada saída de som se ela é de chamada ou de mídia, e só abre como chamada depois que o microfone liga (`media/audio/android/audio_manager_android.cc`, no código do Chromium). O app abria a saída dos seus sons dentro do toque em "Ligar", antes do microfone. O problema é conhecido e está aberto no Chromium (443255997).
- **Ajuste:** no Android, nenhum som é aberto antes de o microfone ligar, na demonstração e na prova. No iPhone nada mudou: lá o som precisa nascer dentro do toque.
- **Verificado:** 890 conferências automáticas, checagem de tipos, 130 rotas e `next build`. O teste novo confere a ordem (microfone antes do som no Android, som antes no iPhone).
- **Não conferido:** num Android de verdade. Só o teste do Rafael diz se as teclas passaram a mudar o som da Maia, e se o volume de chamada no máximo é alto o bastante para um lugar com barulho.
- **As entrevistas de hoje** abrem o som do mesmo jeito e devem ter o mesmo comportamento no Android. Não mexi nelas: é o ponto 28 de `docs/decisoes-pendentes.md`.

O que ficou para o Rafael decidir ou rever está em `docs/decisoes-pendentes.md`: as decisões do piloto, o ponto 27 e as escolhas do protótipo.

## Em aberto
- **Decisões pendentes da Biblioteca e do acesso:** reunidas em `docs/decisoes-pendentes.md`, com o que acontece hoje, as opções e uma sugestão para cada uma (decisões 183 a 185, 323, 324, 327 a 329, 333 e 334). Aqui ficam os acabamentos, as conferências que faltam e as pendências dos outros assuntos
- Quem acessa cada documento (decisão 334): acabamentos da Visão geral anotados na revisão, sem pressa: a tecla Tab dentro do painel fecha e não devolve o foco à casa (o Esc devolve); com muitas pessoas, o cabeçalho das áreas some ao rolar a página; no celular, o leitor de tela lê "+2" sem explicar; "Carregando…" e a chegada do detalhe não são anunciados; com 300 pessoas e 5.000 POPs, o cálculo leva cerca de 2,4 s (hoje são 27 pessoas e 155 documentos, meio segundo); o detalhe de uma casa lê o acesso de todo mundo; sobrou em `parteDe` código que só servia a organização e processo; na aba Documentos, uma falha ao atualizar na volta à aba apaga a consulta aberta (a busca continua); faltam testes de tela para o "+N" comparado ao detalhe e de servidor para a rota da visão sem a conferência de administrador
- Quem acessa cada documento (decisão 334): acabamentos da aba Documentos anotados na revisão, sem pressa: o "x" da busca tira o foco do campo; o leitor de tela não ouve "Carregando…" nem a chegada da lista; com janela baixa, a sugestão ativa pode sair da vista ao descer com a seta; acima de mil pessoas, a leitura em páginas ordena por nome, que pode repetir (trocar por id); faltam testes que acusem a marca "Acesso restrito" errada, o controle de acesso desligado, a leitura parando na primeira página, o POP restrito antes da migração 0040 e a rota sem a conferência de administrador (a regra do porteiro continua barrando)
- Biblioteca, Leitor da biblioteca (decisão 328): falta conferir com uma pessoa sem papel entrando de verdade: entra pela Biblioteca, acha os publicados, não vê "Ir para o INCFlow", e um endereço do INCFlow a leva de volta à Biblioteca
- Antes de voltar a produção para uma versão anterior à etapa 3 da Biblioteca, tirar o acesso padrão das duas organizações (ou apagar os acessos com o papel novo; o comando está no cabeçalho da migração 0050). A versão anterior não conhece o papel: mostraria rascunho a quem só devia consultar e daria erro a quem depende do acesso
- Biblioteca, etapa 3: acabamentos anotados nas revisões (decisões 328 e 329), sem pressa: `GET /api/perfil` entrega o nome da organização a qualquer pessoa logada quando só uma organização tem áreas; a revisão de texto com IA grava o custo no processo que vier no pedido, sem conferir (nos campos de POP e de processo); a lista de processos sem anterior ou posterior entrega ao Leitor o id de processo arquivado que ele vê; as telas de gestão de acessos mostram em branco o nome de um papel desconhecido; antes de ser desviada, a pessoa espera duas leituras de quem está logado; as partes `textos` e `servidor` do roteiro de testes dependem da ordem (a ordem alfabética, a única usada, funciona); as conferências de tela da etapa estão em roteiros fora do repositório
- Biblioteca, volume (decisões 326 e 327): o "Mostrar mais" entrou. O catálogo e o índice inteiros da organização ainda vão para o navegador. O índice da organização maior pesa 157 KB com 35 documentos, e o limite de 2 MB do desenho corresponde a cerca de 450 documentos por organização. Acima disso, a busca pelo texto de dentro precisa ir para o servidor, e o índice frio passa a ser lido em lotes de 100, um depois do outro. O servidor avisa no registro quando o índice passa de 2 MB
- Biblioteca, busca: acabamentos anotados na revisão (decisão 327), sem pressa: a palavra vazia ainda aparece marcada no trecho; o trecho é recortado a cada desenho da página (pesa só com muitos resultados longos); em "compra x de", o "x" é tratado como palavra em digitação; um empate de nota entre etapas pode ser decidido pelo arredondamento; depois de uma publicação, o índice pode ser baixado duas vezes, com um "Buscando…" curto; o servidor mede o tamanho do índice montando o JSON duas vezes; as conferências de tela da busca estão em roteiros fora do repositório
- Biblioteca, etapas em texto (decisões 324 e 327): nenhum dos processos publicados tem etapas na versão publicada; elas, o PDF delas e a busca por elas (nome, texto e quem executa) só aparecem na Biblioteca depois de publicar de novo
- PDF nas outras telas (decisão 325): na página pública, no editor do POP e na lista de POPs, o link do PDF ainda troca a página por um texto técnico se o servidor falhar. A causa das falhas foi tratada; falta usar nelas o botão da Biblioteca
- Página da gravação no celular largo (decisão 330): na gravação pronta e ligada a um POP, de 412 a 700 px, o menu "…" abre à esquerda e o botão fica à direita. Cabe na tela e funciona
- Entrada pelo e-mail da empresa (28/12/2026, melhoria futura, sem código): o Rafael gostou da ideia e pediu para registrar. Hoje só entra quem um administrador cadastrou, uma pessoa por vez, o que pesa numa organização grande. A proposta: o administrador informa uma vez o domínio do e-mail da empresa; quem tem e-mail desse domínio pede o código, entra e ganha o cadastro sozinho, com o acesso padrão (leitor da biblioteca, no desenho da Biblioteca). Quem não tem e-mail da empresa continua sendo cadastrado pelo administrador, e quem tem o e-mail desativado deixa de receber o código. Depende de o leitor da biblioteca não entrar no INCFlow e precisa ser pensada junto com a cobrança, porque o número de cadastrados passa a crescer sem o administrador
- Links públicos depois da Biblioteca (28/12/2026, decisão 323): decidir se as páginas públicas de processo, POP e fluxograma continuam abrindo sem login. O Rafael levantou dois problemas. Primeiro, a ideia de faturamento é cobrar por quantidade de usuários, e pelo link público qualquer pessoa consulta sem ser usuária, então muita gente pode usar a plataforma sem que dê para cobrar. Segundo, esses acessos podem sobrecarregar a aplicação e obrigar a aumentar o processamento. Até a decisão, nada muda: a página pública nasce fora do ar (decisão 129) e só abre quando alguém liga. Opções a avaliar: pedir login em todas, desligar de vez ou manter só em casos pontuais, com limite de acessos (hoje só os PDFs públicos têm limite de pedidos, decisões 303 e 304). Em 28/12/2026 abriam sem login 1 processo e 13 POPs, de 8 processos e 32 POPs publicados (contagem só de leitura no banco). Antes de decidir, levantar quanto essas páginas são acessadas, o que hoje não é medido
- Validação do POP antes da publicação (análise de 11 e 14/12, sem decisão nem código). Pedido do Rafael: o POP só pode ser publicado depois que outra pessoa validar, porque pode haver informação incompleta ou incorreta (hoje, pelas decisões 177, 180 e 183, a validação vem depois da publicação, é opcional e não bloqueia nada). Fluxo proposto: o autor envia o rascunho para validação, já com os campos obrigatórios da publicação; quem valida escolhe "Validar" ou "Pedir ajustes" (com o motivo), sempre uma pessoa só, sem níveis; validado, o autor publica (nunca automático); editar o rascunho depois de validado derruba a validação. Pede migração (a impressão digital do conteúdo validado, quando foi enviado e o motivo da devolução), novos botões, avisos no Início com outro momento e conferir se quem valida (papel Leitor no POP) enxerga o rascunho. Falta decidir: (1) se a validação vale só para a primeira publicação ("somente uma validação, depois somente ajustes"), ou se uma "mudança no procedimento" pede validação de novo; (2) se quem valida recebe um aviso a cada nova versão publicada, sem bloquear; (3) selo "Publicado sem validação" nos POPs já publicados; (4) quem valida quando ninguém foi escolhido (hoje: quem tem o papel, menos o autor) e o que fazer com o validador ausente (hoje: o administrador troca a pessoa)
- Maia, supervisor silencioso (decisões 244, 245 e 247): validar numa entrevista nossa, no preview, se o recado sai com uma pergunta só e espaçado, se a Maia devolve a palavra quando a pessoa para a narração para perguntar algo, se o supervisor volta depois da conferência quando aparece assunto novo, se a retomada sem fala da pessoa recomeça pela abertura e se o teclado entra aos poucos. Só depois testar com colaborador. Depois de validado, decidir se a conferência anunciada do fim sai
- Maia, sinais de escuta (decisão 247): 9 por minuto de fala da pessoa nas duas entrevistas de 10/12, contra o pedido de um a cada vinte segundos. Medir na próxima entrevista com a linha nova das instruções; se não baixar, a saída documentada do GPT-Live é desligar os sinais
- Maia, para depois (decisão 247): ela se despediu quatro vezes e usou uma consulta ao Claude para montar um resumo que a pessoa pediu
- Maia no Google Meet (decisão 243): melhoria futura, sem código; começa pela prova de conceito com o Attendee
- Maia, modo standby do GPT-Live (pesquisa de 17/12/2026, sem código): a sessão WebRTC para de cobrar o preço cheio depois de um silêncio configurável (`session.wake_policy.type: "speech"` e `session.idle_timeout_s` de 5 a 60; avisos `session.paused` e `session.resumed`). Pelas notícias, US$ 0,02/min em standby contra US$ 0,05/min ativo; a página da OpenAI só diz que custa menos. Nas 26 entrevistas com voz (cerca de 310 minutos), o silêncio foi 14% do tempo, quase todo em pausas curtas: mesmo no teto, a economia seria de uns US$ 1,30, e na prática de 1% a 2%. Riscos: com `wake_policy: speech` a sessão espera a pessoa falar, e hoje é a Maia quem abre a conversa; as consultas ao Claude e os recados do supervisor levam de 3 a 12 segundos sem fala e podem ficar parados com a sessão pausada; a primeira resposta depois de acordar demora mais. Se for feito, só como rede de segurança (`idle_timeout_s` em 60, para quem sai sem pausar), depois de testar a abertura. Guia: https://developers.openai.com/api/docs/guides/live-conversations
- Maia, entrevista de regras (decisão 250): validar o supervisor silencioso nas regras com uma entrevista de teste sobre um processo conhecido, comparando as regras extraídas com as que se sabe que existem
- Para um ajuste futuro (decisão 250 e `docs/maia-ideias-em-avaliacao.md`): ficha de regra com mais campos, escondidos num "ver detalhes"; nota de maturidade por processo
- Biblioteca de formas (decisão 223): migração 0046 aplicada em 09/12; conferir em produção o editor sem a biblioteca do INCFlow (o painel de formas e a troca pelo menu não puderam ser testados fora da produção). Para depois: a organização enviar a biblioteca dela e definir um padrão para todos os fluxogramas
- Fusion no editor (decisão 221): não pôde ser testado fora da produção (o ambiente de desenvolvimento bloqueia o draw.io embutido). Conferir no preview: a Biblioteca de Processos aberta por padrão, se o "Estilo padrão automático" do Fusion não passa por cima das cores e da fonte padrão do INCFlow, o salvamento automático e a miniatura, e se a barra do INCFlow não fica redundante com a barra nova
- Importar fluxograma (decisão 220): validar em produção com arquivos reais do Bizagi (o diálogo foi testado fora da produção, com arquivos públicos); a prévia depende do visualizador do draw.io (`viewer.diagrams.net`) estar no ar e, sem ele, o diálogo avisa e deixa importar
- Ritmo da conversa (decisão 289): comparar os três em entrevistas reais (reação, interrupções) com a de 21/12, para confirmar que a diferença se percebe e que Calma é o melhor padrão
- Perguntas extras da entrevista de regras (decisão 288): validar numa entrevista real como a Maia encaixa as perguntas marcadas, quanto a conversa alonga e o que vai para "Perguntas de quem convidou" no resumo
- Perguntas extras do convite (decisões 218 e 219, em produção desde 08/12/2026): validar numa entrevista real como a Maia faz as dez perguntas marcadas, se ela pergunta a etapa de cada dificuldade e o que a análise devolve em "Números relatados", "Melhorias" e "Dificuldades"; depois, se fizer sentido, somar os números por processo no Painel da Maia
- Teste antigo da gravação em pedaços (`partes`, decisão 173): falha em 4 pontos de um ambiente de teste, já antes da decisão 218; investigar quando houver tempo
- Tempo e frequência do POP (decisões 212 a 217): somar o tempo dos POPs e mostrar na tela do processo; total por mês (tempo × frequência, com a regra de "a cada N dias" e "vezes por período"); para relatórios entre vários processos ou áreas, uma coluna própria com migração (decisão 214)
- Exclusão de fluxograma (decisões 208 e 209): hoje o Editor também exclui o fluxograma publicado. Se o Rafael quiser restringir, as opções levantadas são excluir só com Gestor (a capacidade "organizar", como arquivar e excluir processos) ou só o publicado exigir Gestor
- Modelo da análise da entrevista (08/12/2026): fica no Claude (Opus 5.6 desde a decisão 283). Candidatas a testar, se o custo importar: GPT-6.2 Sol (qualidade) e GPT-6.1 Terra (custo-benefício); ver `docs/precificacao.md`
- Modelo de cobrança (08/12/2026): estudo em `docs/precificacao.md`, com recomendação de faixas de usuários (só quem edita conta) e créditos da Maia à parte; valores são exemplos, a decidir com o Rafael. Em 28/12/2026 o Rafael disse que a ideia de faturamento é cobrar por quantidade de usuários; rever o estudo com isso, porque na Biblioteca (decisão 323) todo leitor entra com login e passa a ser um usuário. O desenho da Biblioteca separa dois tipos de usuário, o leitor da biblioteca e quem usa o INCFlow, o que permite preços diferentes
- Arquivos no Backblaze (decisão 188): produção definitiva no Backblaze (modo `s3`) desde 04/12. Falta só a desativação do Supabase Storage (etapa I), com a confirmação do Rafael; os arquivos de lá seguem intactos
- Migração do banco para o PostgreSQL no Coolify (decisão 186): em 31/12/2026 o Supabase bloqueou o projeto por espaço de arquivos e o INCFlow saiu do ar. O plano de execução está em `docs/migracao-banco.md` (versão 3, revisado por um agente), à espera da aprovação do Rafael. O pedido ao administrador do servidor está em `docs/banco-novo-configuracao.md`. Nada foi alterado em nenhum dos dois bancos
- Acesso (decisão 184): recusar no servidor a edição de conteúdo de POP e processo arquivados (hoje só a tela bloqueia)
- Acesso (decisão 184): modo só de leitura no editor do fluxograma e na tela da gravação
- Migração dos arquivos do Supabase Storage para o Backblaze B2: plano em `docs/migracao-storage.md` (02/12), pausado; nada foi migrado. O Backblaze ficou pronto em 03/12 (versões e CORS conferidos). Falta: apagar a chave temporária `incflow-configuracao` no painel, a camada de armazenamento no código e a chave de serviço do Supabase para a cópia
- Vários clientes (multitenant): levantamento em `docs/multitenant.md` (02/12); a migração fica para depois
- Mapa de conexões (decisão 160): processos em paralelo
- Entrevistas por convite (decisão 49), sobre o login da decisão 50
- Entrevista com IA (Maia): o estado atual e os pontos em aberto estão em `docs/entrevista-maia.md` (acesso aberto e risco de custo, que o convite com login resolve, microfone na abertura, "pode encerrar" sem oferecer as quatro perguntas, cargos deduzidos na análise, próximo passo: criar o processo a partir do resultado)
- IA dentro do POP: escrever a partir da gravação e apoio no uso (decisão 31)
- Integração com o Notion
- Sugestão automática de marcação pela IA (decisão 18)
- Aviso de gravação e IA nos termos de uso: quando a plataforma estiver mais madura (decisão 134)
- Salvar a escolha entre pastas e lista nas telas de áreas e de processos (hoje volta a "pastas" a cada visita; decisão 134)
- Arquivos do POP (decisão 141): aviso por e-mail de arquivo perto de vencer; arquivos maiores que 50 MB (depende do limite do armazenamento)
