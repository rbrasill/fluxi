# Migração do banco: Supabase → PostgreSQL no Coolify

**Plano técnico, versão 3 (31/12/2026), já com as correções do agente revisor. Aguarda a aprovação do Rafael.** Nada foi criado, alterado ou apagado em nenhum dos dois bancos.

As versões 1 e 2 (03/12/2026) eram a análise do banco e do caminho, e a decisão 186 fixou o caminho. Esta versão é o plano de execução, etapa por etapa: quem faz, como se confere e como se volta atrás.

As chaves ficam só no `.env` (fora do repositório) e nas variáveis da Vercel. Nenhum arquivo com dados reais entra no repositório.

## Por que agora

Em 31/12/2026 o Supabase bloqueou o projeto: os arquivos antigos, que já estão no Backblaze desde 04/12 e nunca foram apagados de lá, passaram do limite do plano gratuito (1,27 GB de 1,1 GB). O bloqueio vale para o projeto inteiro, então o INCFlow não consegue ler o banco e está fora do ar. O banco em si está íntegro e continua legível pela API de gestão do Supabase, que é por onde este plano lê.

Não há usuários além do Rafael, então não há pressa: o plano troca velocidade por conferência.

## Andamento

| Fase | O que é | Quem | Depende de | Situação |
|---|---|---|---|---|
| 0 | Cópia de segurança do banco de hoje, que passa a ser a fonte da migração | Claude | ok do Rafael | Aguardando |
| A0 | Acertos nos dois scripts do servidor | Claude | aprovação do plano | Aguardando |
| B1 | Servidor, primeira parte: Postgres, banco de homologação, cópia de segurança, localização | Administrador | A0 | Aguardando |
| A | Ferramentas e ensaio completo neste ambiente | Claude | fase 0 | Aguardando |
| B2 | Servidor, segunda parte: os dois PostgREST | Administrador | A e B1 | Aguardando |
| C | Ensaio no banco de homologação, com o preview da Vercel | Claude e Rafael | B2 | Aguardando |
| D | Produção: estrutura, cópia, conferência e troca | Claude e Rafael | C aceita | Aguardando |
| E | Observação, documentação e encerramento do Supabase | Claude e Rafael | D | Aguardando |

A fase A e a B1 andam ao mesmo tempo. Cada fase só começa com a anterior aceita, e qualquer conferência que não der 100% para tudo.

## 1. O banco de hoje (Supabase)

Conferido em 31/12/2026, só com leitura.

| Item | Valor |
|---|---|
| Projeto | "Fluxi" (`gqxugajeangaczqnhwkt`), São Paulo |
| PostgreSQL | 17.12, UTF8, fuso UTC |
| Tamanho | 30 MB |
| Tabelas (esquema `public`) | 30, todas com RLS ligado e nenhuma política |
| Índices, restrições | 97 índices, 179 restrições |
| Views e sequências | nenhuma |
| Coluna calculada | uma: `fluxogramas.tem_svg` |
| Tipos de coluna | texto, números, data e hora, `uuid` e `jsonb`. Nenhum tipo próprio, nenhum binário |
| Funções nossas | 7: as 4 do login (`login_*`), `limpar_acessos_do_recurso`, `incflow_codigo_novo` e `debitar_creditos` (sem uso) |
| Gatilhos nossos | 4, todos de exclusão |
| Chaves em círculo | `pops.gravacao_id` aponta para `gravacoes` e `gravacoes.pop_id` aponta para `pops`; `regras.conflito_regra_id` aponta para a própria tabela |
| Maiores tabelas | `fluxogramas` 5,5 MB, `processo_versoes` 1,9 MB, `gravacao_marcacoes` 1,1 MB |
| Migrações | 52 arquivos em `supabase/migrations`, todas aplicadas |

**O que vai:** 27 tabelas na estrutura e 25 com dados.

**O que não vai:**
- As tabelas `membros`, `convites` e `membro_organizacoes`. Estão vazias, são de um login anterior ao de hoje (decisão 50), e duas apontam para `auth.users`, que é do Supabase. A única coluna `uuid[]` e o único uso de `pgcrypto` estão nelas.
- Os dados de `login_codigos` e `login_limites`. São passageiros (códigos de login e contadores de tentativas): as tabelas vão vazias, e quem estava logado continua logado, porque a sessão não mora no banco.
- A função `rls_auto_enable`, os gatilhos de evento e os esquemas `auth`, `storage`, `vault` e `realtime`, que são do Supabase. A aplicação não usa nenhum deles.

## 2. O banco novo

| Item | Valor |
|---|---|
| Endereço de administração | `db.apps.appinc.com.br`, porta 7432, SSL obrigatório |
| Bancos | `inc_flow` (produção) e `inc_flow_homolog` (homologação) |
| Dentro do Coolify | `rk4llyb1sgjsdrb5cnhzq5mh:5432` |
| Usuário do PostgREST | `app_inc_flow` |
| Acesso pessoal | `rafael.brasil` |

**Como a aplicação fala com ele (decisão 186):** por um PostgREST no Coolify, o mesmo programa que o Supabase usa. Trocam o endereço e a chave nas variáveis da Vercel.

**O que este ambiente alcança:** só HTTPS. A porta do Postgres não abre daqui, nem para o Supabase nem para o servidor novo. Por isso o plano lê o Supabase pela API de gestão e grava no banco novo pelo PostgREST. O que precisa de conexão direta ao banco novo (a estrutura e a configuração) é rodado pelo Rafael ou pelo administrador.

## 3. Decisões deste plano

1. **A fonte da migração é um arquivo,** e não o Supabase ao vivo. A fase 0 exporta o banco inteiro; o ensaio e a cópia leem desse arquivo. Se o Supabase pausar o projeto bloqueado, a migração continua.
2. **Quem transforma os dados em texto é o Postgres.** Cada linha sai da origem como `to_jsonb(linha)::text` e esse texto chega intacto ao PostgREST novo. Nenhum programa no meio interpreta números, datas ou `jsonb`.
3. **A estrutura sai do catálogo do banco de hoje,** e não das 52 migrações em sequência, e vira dois arquivos:
   - `banco/estrutura-1.sql`: tabelas, chaves primárias, restrições, índices, funções, RLS e permissões.
   - `banco/estrutura-2.sql`: chaves estrangeiras e gatilhos, aplicado **depois** dos dados. Assim as chaves em círculo não atrapalham a cópia, e o próprio Postgres valida todas as linhas ao criar cada chave.
4. **Os arquivos de estrutura só rodam como `inc_flow_dono`.** Começam conferindo o papel e param se for outro. As permissões são explícitas e só para `service_role`. Nenhum outro papel é citado.
5. **A cópia só grava em tabela vazia.** Não regrava por cima. Para repetir, o Rafael roda `banco/estrutura-desfazer.sql` e a fase recomeça. São minutos, e não há como dado velho cair sobre dado novo.
6. **Duas provas, uma para a estrutura e uma para os dados** (seção 4).
7. **Dois ambientes separados em tudo:** homologação e produção, cada um com banco, PostgREST, chave e balde de arquivos próprios. O preview da Vercel passa a usar a homologação. Hoje preview e produção dividem o mesmo banco e os mesmos arquivos.
8. **A chave que Claude usa na migração tem prazo.** O administrador emite, para cada ambiente, uma chave de migração que vence em 14 dias. A chave definitiva da aplicação vai só para a Vercel e nunca passa por esta sessão.
9. **O Supabase não é alterado em nenhuma fase.** Encerrar o projeto e apagar os arquivos de lá são passos da fase E, cada um com a confirmação explícita do Rafael.

## 4. As duas provas

### 4.1 Estrutura: a impressão digital

A mesma consulta roda nos dois bancos, com `search_path` vazio dos dois lados, e devolve uma linha só, com:
- por coluna: posição, tipo com precisão, obrigatória ou não, valor padrão, se é calculada, ordenação;
- por tabela: RLS ligado, RLS forçado, opções;
- por restrição, índice e gatilho: a definição que o próprio Postgres devolve, e se o gatilho está ligado;
- por função: a definição inteira, e quem pode executar (`anon`, `authenticated` e `service_role`, um a um).

**Diferenças esperadas, e só estas:** o dono dos objetos; as três tabelas antigas e `rls_auto_enable`, que não vão; as permissões de tabela, que no destino são só de `service_role`. Qualquer outra diferença para a fase.

**Conferência independente:** o gerador e a impressão leem o mesmo catálogo, e o que um esquecesse o outro também esqueceria. Por isso, no ensaio local, um terceiro banco é montado pelas 52 migrações do repositório, e os três são comparados: Supabase, estrutura gerada e migrações.

### 4.2 Dados: contagem e resumo por tabela

Para cada tabela, a contagem de linhas e um resumo (hash) do conteúdo inteiro de cada linha, calculados pelo Postgres nos dois lados com fuso UTC, e devolvidos numa linha só. O resumo acusa qualquer valor diferente. Ele não acusa troca de tipo de coluna, que é papel da impressão digital.

A origem é resumida no começo e no fim de cada cópia: se o resumo mudar, alguém gravou no meio, e a cópia é refeita.

## 5. Fase 0: cópia de segurança, a fonte da migração

**Por quê:** o plano gratuito do Supabase não oferece cópia de segurança para baixar, e um projeto bloqueado e sem uso pode ser pausado. Antes de qualquer outra coisa, o banco de hoje fica guardado fora do Supabase.

1. Claude exporta, só com leitura, por um script curto e descartável: as linhas de todas as 30 tabelas (como `to_jsonb(linha)::text`, com o resumo de cada uma) e o catálogo cru (colunas, valores padrão, definições de restrições, índices, funções e gatilhos, permissões e donos).
2. Claude relê a origem e confere contagem e resumo de cada tabela contra o arquivo.
3. O arquivo compactado é entregue ao Rafael pela sessão, e ele guarda num disco dele. Tem dados reais: não entra no repositório. Se esta sessão trocar de máquina, o Rafael devolve o arquivo.

**Aceite:** 30 tabelas exportadas, contagens e resumos iguais aos da origem, arquivo guardado pelo Rafael.

## 6. Fase A0: acertos nos scripts do servidor

Pequenos, testados no Postgres local deste ambiente, e feitos antes de o pedido ir ao administrador:

- `scripts/configurar-banco-novo.sql`: o papel de leitura `inc_flow_leitura` passa a nascer sem login e sem senha (hoje nasce com a senha de exemplo se ninguém trocar). O comentário de 26 tabelas vira 27. Tira `connect` do banco para quem não é do INCFlow.
- `scripts/conferir-banco-novo.sql`: exige PostgreSQL 17, e não "17 ou mais novo" (no 18 a contagem de restrições muda). Separa os itens em obrigatórios e recomendados, para "tudo ok" ser atingível. Confere de verdade que `anon` e `authenticated` não têm permissão em nada.

## 7. Fase A: ferramentas e ensaio neste ambiente

Feita só pelo Claude, sem tocar em nenhum servidor.

### A1. Ferramentas (em `scripts/banco-novo/`, com testes na bateria `testar:biblioteca`)

| Arquivo | O que faz |
|---|---|
| `comum.mjs` | Lê o `.env`. `origem(sql)` consulta o Supabase pela API de gestão, sempre com `read_only: true`. `destino(...)` chama o PostgREST novo. O destino (`homolog` ou `producao`) é sempre pedido na linha de comando, sem padrão. Nada imprime chave |
| `logica.mjs` | As regras sem rede: montagem dos três arquivos de estrutura a partir do catálogo, divisão em lotes de até 1 MB, comparação das impressões com a lista de diferenças esperadas |
| `estrutura.mjs` | Gera `banco/estrutura-1.sql`, `banco/estrutura-2.sql` e `banco/estrutura-desfazer.sql` |
| `impressao.sql` | A consulta da impressão digital |
| `conferencia-instalar.sql` e `conferencia-remover.sql` | Criam e removem, no banco novo, duas funções temporárias, só para `service_role`: `migracao_impressao()` e `migracao_resumo()`. É por elas que Claude confere o banco novo por HTTPS |
| `copiar.mjs` | Lê o arquivo da fase 0 e grava no destino, tabela por tabela, sem a coluna calculada. Recusa destino com qualquer tabela não vazia. Confere contagem e resumo de cada tabela e para na primeira que não bater |
| `conferir.mjs` | Compara estrutura e dados e grava o relatório em `docs/migracao-banco/` (só contagens e resumos, sem dados) |
| `resumo-geral.sql` | Uma consulta que devolve uma linha com o resumo de todas as tabelas. É o que o administrador roda num banco restaurado |
| `gerar-chave.mjs` | Gera uma chave de serviço a partir do segredo do PostgREST, com ou sem prazo. Roda na máquina do administrador, não aqui |

**Testes que precisam existir** (cada um falhando antes do código):
- a leitura da origem nunca vai sem `read_only`;
- sem destino na linha de comando, nada roda;
- a cópia recusa tabela não vazia e para quando o resumo difere;
- a coluna calculada não é enviada;
- ida e volta, tipo por tipo, num Postgres local: `jsonb` com `1.0`, com inteiro acima de 2^53 e com aspas e quebras de linha; `numeric`; data e hora com microssegundos; `bigint` grande; texto com acento e emoji; uma linha sozinha acima de 1 MB;
- a estrutura gerada de um catálogo de exemplo sai idêntica ao esperado, não contém as três tabelas antigas e não cita papel fora de `inc_flow_dono`, `service_role`, `anon` e `authenticated`;
- os arquivos de estrutura param se o papel não for `inc_flow_dono`;
- nenhuma saída contém a chave.

### A2. Mudanças na aplicação

1. **Rota de diagnóstico:** `GET /api/diagnostico/banco`, só para administradores. Responde o nome do servidor do banco em uso, a região da Vercel e o tempo de cinco consultas pequenas em sequência. Serve para medir o banco novo de dentro da Vercel e para confirmar qual banco cada ambiente usa.
2. **Arquivos separados do banco:** hoje os modos antigos de armazenamento (`supabase` e `s3-com-reserva`) usam o mesmo endereço do banco. Depois da troca, esse endereço é um PostgREST sem arquivos, e esses modos falhariam em silêncio. Passam a ter endereço e chave próprios (`SUPABASE_STORAGE_URL` e `SUPABASE_STORAGE_KEY`) e a dar erro claro sem eles. O modo `s3`, o da produção, não muda.

### A3. Ensaio local

1. Três bancos num PostgreSQL 17 local (instalado para o ensaio; se não for possível, o 16, anotando a diferença): um com a estrutura gerada, um com as 52 migrações, um para testar a restauração.
2. Impressões comparadas: Supabase, estrutura gerada e migrações.
3. Um PostgREST local, o binário oficial, com as variáveis da seção 8, atrás de um proxy mínimo que tira `/rest/v1`. **A versão usada aqui passa a ser a versão do plano.**
4. Cópia dos dados a partir do arquivo da fase 0, `estrutura-2.sql`, e conferência por tabela.
5. A aplicação rodando aqui contra esse PostgREST. Roteiro por navegador automatizado: login por código, Início, uma área, um processo, um POP (abrir, editar e salvar), regras, controle de acesso, Biblioteca e uma página pública. Sem chaves do Backblaze: as telas abrem sem as imagens, e nenhum arquivo de verdade corre risco.
6. A bateria inteira, a checagem de tipos, as regras de acesso e o `next build`.

**O que o ensaio responde:**
- se o `supabase-js` do projeto (2.117.2) funciona com um PostgREST puro;
- se os erros que o código espera chegam iguais: `PGRST204`, `PGRST205`, `23505`, `23503`, `23514`, `42703`, `42P01`, e os que o código reconhece pelo texto da mensagem;
- se as quatro funções do login funcionam com o dono novo;
- se o limite de tempo por consulta vale para o papel que o PostgREST assume;
- se as paginações de 1.000 em 1.000 funcionam com o limite de linhas configurado;
- se o PostgREST recusa pedido sem chave quando o papel anônimo não é configurado;
- se a verificação de saúde do Coolify funciona com a imagem do PostgREST.

**Aceite:** as três impressões sem diferença fora da lista esperada, 25 tabelas com contagem e resumo iguais e 2 vazias, roteiro sem erro. O que o ensaio achar entra neste documento antes da fase B2. Os dados copiados para os bancos locais são apagados no fim.

**Limite do ensaio:** ele não mede distância nem o servidor de verdade. Isso é da fase C.

## 8. Fase B: o servidor

Feita pelo administrador do Coolify. O pedido, em uma página que se basta, está em `docs/banco-novo-configuracao.md`.

### B1, já (não depende da fase A)

1. Banco `inc_flow_homolog` criado, e `scripts/configurar-banco-novo.sql` rodado com superusuário nos dois bancos.
2. Cópia de segurança automática do `inc_flow` e do `inc_flow_homolog`: diária, guardada fora do servidor, com pelo menos 14 dias.
3. A porta 7432 fechada para a internet, aberta só para os endereços de quem administra e do Rafael.
4. **Onde fica o servidor.** É a resposta que mais pesa no plano (risco R1), e por isso vem primeiro.
5. Quem cuida do servidor depois: quem reinicia um contêiner parado, quem atualiza o Postgres e o PostgREST, e se o Rafael tem acesso ao painel do Coolify.

**Conferência:** `scripts/conferir-banco-novo.sql` com todos os itens obrigatórios "ok", rodado pelo Rafael nos dois bancos.

### B2, depois do ensaio local

Dois PostgREST, um por ambiente, cada um com endereço HTTPS público e certificado válido. A Vercel não tem endereço fixo, então o PostgREST precisa estar na internet. Quem protege é a chave.

| Variável | Valor |
|---|---|
| Imagem | `postgrest/postgrest`, na versão fixada na fase A |
| `PGRST_DB_URI` | o banco do ambiente, pelo endereço interno do Coolify, com o usuário `app_inc_flow`, sem pooler no meio |
| `PGRST_DB_SCHEMAS` | `public` |
| `PGRST_DB_ANON_ROLE` | não definir, se o ensaio confirmar que assim o pedido sem chave é recusado; senão, `anon` |
| `PGRST_DB_EXTRA_SEARCH_PATH` | `public, extensions` |
| `PGRST_JWT_SECRET` | um segredo de pelo menos 32 caracteres, diferente em cada ambiente |
| `PGRST_DB_MAX_ROWS` | o "Max rows" do Supabase (o padrão é 1000; o Rafael confere no painel, em Settings, Data API). Nunca menos de 1000 |
| `PGRST_DB_POOL` | 10 |

No proxy do Coolify: tirar o prefixo `/rest/v1` e ligar a compressão das respostas.

**O que o administrador entrega:** os dois endereços; a chave de migração de cada ambiente, com prazo de 14 dias, para o Rafael pôr no `.env` desta sessão; a chave definitiva de cada ambiente, para o Rafael pôr na Vercel. O segredo fica só com ele.

**Conferência, por Claude, por HTTPS:** com a chave certa, responde; com chave errada ou vencida, recusa. A conferência sem chave é refeita depois que a estrutura existir (C2 e D3), porque com o banco vazio ela não prova nada.

## 9. Fases C, D e E

### Antes da fase C: o balde de arquivos da homologação

A homologação nasce como cópia da produção. Se ela usasse os mesmos arquivos, editar a anotação de um print no ensaio apagaria a imagem antiga de verdade, e a produção, copiada depois, apontaria para um arquivo que não existe mais.

1. Rafael cria, no painel do Backblaze, um balde privado para a homologação e uma chave só dele.
2. Claude copia os arquivos da produção para esse balde e confere quantidade e tamanho. A chave usada lê a produção e grava só na homologação.
3. O preview da Vercel passa a usar esse balde.

### Fase C: ensaio na homologação

| # | Passo | Quem |
|---|---|---|
| C1 | Aplicar `banco/estrutura-1.sql` e `conferencia-instalar.sql` no `inc_flow_homolog` | Rafael |
| C2 | Impressão digital comparada com a do Supabase. Sem chave e com chave errada, nada responde, nem as tabelas, nem `rpc/login_contar`, nem as funções de conferência | Claude |
| C3 | Cópia dos dados a partir do arquivo da fase 0, com conferência por tabela | Claude |
| C4 | Aplicar `banco/estrutura-2.sql` (chaves estrangeiras e gatilhos). Impressão digital de novo | Rafael e Claude |
| C5 | Na Vercel, no ambiente Preview, conferir a lista inteira: `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` da homologação; `ARMAZENAMENTO=s3` e as cinco `S3_*` do balde da homologação; `INC_AUTH_SECRET`; `SMTP_*`. Tirar `NEXT_PUBLIC_SUPABASE_URL`, se existir. Novo preview | Rafael |
| C6 | Roteiro de uso no preview: login, Início, área, processo, POP (abrir, editar, publicar), regras, conversa com a Maia, controle de acesso, Biblioteca e página pública | Rafael |
| C7 | Conferir, pela rota de diagnóstico e pelo banco, que o que o Rafael fez foi gravado na homologação. Rodar por HTTPS as checagens das rotas públicas | Claude |
| C8 | Medir o tempo de resposta pela rota de diagnóstico, na região de hoje (`gru1`). Se o servidor for longe, medir também com as funções da Vercel na região mais próxima dele | Claude e Rafael |
| C9 | Cópia de segurança da homologação restaurada num terceiro banco (`inc_flow_restauracao`). O administrador roda `resumo-geral.sql` nele e envia a linha, que tem de ser igual à da homologação | Administrador e Claude |

**Aceite:**
- impressão digital sem diferença fora da lista esperada;
- 25 tabelas iguais e 2 vazias;
- roteiro inteiro funcionando;
- **tempo:** mediana de até 30 ms por consulta na região escolhida, e as telas do roteiro abrindo em até 3 segundos. Fora disso, a troca não acontece sem uma decisão do Rafael sobre o que fazer: mudar a região das funções, ou mudar o servidor de lugar;
- restauração com o mesmo resumo.

### Fase D: produção

| # | Passo | Quem |
|---|---|---|
| D1 | Nova exportação da origem, como na fase 0, com o resumo guardado. Se o INCFlow tiver voltado ao ar (plano Pro), o Rafael não usa a plataforma daqui até o D7, e a fase é feita longe das 03h23 UTC, quando a rotina da cotação do dólar grava no banco. Se a origem não puder mais ser lida, vale o último arquivo exportado | Claude |
| D2 | Aplicar `banco/estrutura-1.sql` e `conferencia-instalar.sql` no `inc_flow` | Rafael |
| D3 | Impressão digital, checagem sem chave, cópia dos dados e conferência por tabela | Claude |
| D4 | Aplicar `banco/estrutura-2.sql`. Impressão digital de novo | Rafael e Claude |
| D5 | Resumo da origem de novo, igual ao do D1. Cópia de segurança da produção nova restaurada no `inc_flow_restauracao`, com o mesmo resumo | Claude e administrador |
| D6 | Na Vercel, no ambiente Production: as duas variáveis da produção nova, com a chave definitiva. Tirar `NEXT_PUBLIC_SUPABASE_URL`, se existir. Nova publicação | Rafael |
| D7 | Conferência na produção: páginas públicas respondem com as imagens do Backblaze, a rota de diagnóstico mostra o banco novo, e o Rafael faz o roteiro curto (login, um POP, uma edição) | Claude e Rafael |

**O D7 é o ponto sem volta.** Até ele, voltar é desfazer o D6. Depois do primeiro uso de verdade, o caminho é corrigir para a frente ou restaurar a cópia de segurança do banco novo, que por isso é provada no D5, antes da troca.

### Fase E: depois

1. `conferencia-remover.sql` nos dois bancos. As chaves de migração vencem sozinhas; Claude apaga as cópias do `.env`.
2. Sete dias de observação, com o Supabase intacto.
3. Um monitor externo simples do endereço da produção, que avise o Rafael se o PostgREST parar.
4. Documentação: decisão nova em `docs/decisoes.md`, `.env.example`, e como as próximas migrações são aplicadas (primeiro na homologação, depois na produção, sempre como `inc_flow_dono`). Um roteiro curto para o dia em que o banco não responder.
5. Encerramento do Supabase, cada passo com a confirmação explícita do Rafael: apagar os arquivos antigos (etapa I de `docs/migracao-storage.md`), pausar ou excluir o projeto, e revogar o token de gestão que esta sessão usa.

## 10. Voltar atrás e riscos

**Voltar atrás, com franqueza:**
- Até o D6, a produção não muda. Qualquer problema, basta não trocar.
- Entre o D6 e o D7, voltar é repor as duas variáveis antigas. Isso leva de volta a um Supabase bloqueado, isto é, ao estado de hoje: fora do ar.
- O Supabase só volta a responder com o plano Pro. A cota é medida pela média do mês, então mesmo depois de 28/01/2027 ele bloqueia de novo enquanto os arquivos antigos estiverem lá.
- Depois do D7, não há volta para o Supabase: só a cópia de segurança do banco novo.
- Na homologação, voltar é rodar `banco/estrutura-desfazer.sql` e recomeçar a fase C.

| # | Risco | Prob. | Impacto | Medida |
|---|---|---|---|---|
| R1 | **Lentidão:** servidor longe de São Paulo, e cada tela faz várias consultas | Média | Alto | Localização pedida na B1, antes de tudo. Medição e limite numérico na fase C. Compressão no proxy |
| R2 | O Supabase pausar o projeto bloqueado | Média | Alto | Fase 0: o arquivo exportado é a fonte da migração |
| R3 | **Operação:** o INCFlow passa a depender de um servidor que alguém precisa manter | Média | Alto | Na B1: quem reinicia e quem atualiza, e acesso do Rafael ao painel. Na fase E: monitor externo e roteiro de emergência |
| R4 | Diferença entre o PostgREST puro e o do Supabase | Média | Alto | Ensaio local com a aplicação de verdade, e de novo na fase C |
| R5 | Estrutura diferente da de hoje | Baixa | Alto | Impressão digital, e a conferência independente pelas 52 migrações |
| R6 | Dado alterado ou faltando na cópia | Baixa | Alto | O Postgres escreve e lê o texto de cada linha; contagem e resumo por tabela; testes de ida e volta por tipo |
| R7 | Copiar por engano sobre a produção em uso | Baixa | Alto | A cópia só grava em tabela vazia; a chave de migração vence em 14 dias; as funções de conferência saem na fase E |
| R8 | Chave ou segredo vazar | Baixa | Alto | Segredo só com o administrador; chave definitiva só na Vercel; chave de migração com prazo; nada em conversa, registro ou repositório |
| R9 | Banco novo sem cópia de segurança que funcione | Média | Alto | Restauração provada na homologação (C9) e na produção (D5), antes da troca |
| R10 | O ensaio apagar arquivos da produção | Baixa | Alto | Balde próprio da homologação, antes da fase C; ensaio local sem chaves de arquivos |
| R11 | As tabelas com RLS voltarem vazias, ou as permissões ficarem abertas | Baixa | Alto | Estrutura só roda como `inc_flow_dono`, com permissões explícitas; a impressão confere quem executa cada função; a checagem sem chave é refeita com a estrutura no lugar |
| R12 | O preview sem as variáveis de arquivos gravar no lugar errado | Média | Médio | Lista completa no C5; os modos antigos passam a dar erro claro (A2) |
| R13 | PostgREST exposto na internet | Baixa | Médio | Sem chave válida, nada responde; conferido em C2 e D3 |

## 11. O que preciso de você

1. **A aprovação deste plano.**
2. **O ok para a fase 0** (a cópia de segurança de hoje). Recomendo fazer já: é só leitura.
3. **O INCFlow fica fora do ar até a troca, ou volta agora com o plano Pro do Supabase?** Sem o Pro, nada funciona até a fase D, inclusive o protótipo da câmera. A migração não depende dessa escolha.
4. **O administrador do Coolify.** Quem é, e se ele faz a B1 agora e a B2 depois. É o único passo que depende de outra pessoa. Em 03/12 o pedido ficou sem resposta, e foi isso que segurou a migração.
5. **Como você aplica SQL no banco novo:** com um programa de SQL no seu computador (DBeaver, por exemplo), usando o usuário `rafael.brasil`, ou pedindo ao administrador. São três arquivos por ambiente.
6. **O balde da homologação no Backblaze** e uma chave para ele (antes da fase C).
7. **As chaves no `.env` desta sessão,** quando chegar a hora: as duas chaves de migração e a do Backblaze. O `.env` se perdeu quando a sessão trocou de máquina, e isso pode acontecer de novo.
8. **Confirmar o que não vai:** as três tabelas antigas, e os dados de `login_codigos` e `login_limites`.

## Histórico

- 03/12/2026, versões 1 e 2: análise do banco e do caminho; decisão 186.
- 31/12/2026, versão 3: plano de execução, depois do bloqueio do Supabase por espaço de arquivos. Revisado por um agente, que leu o plano contra o código e as migrações. Entraram dele: as chaves estrangeiras depois dos dados (há chaves em círculo); a fase 0 como fonte da migração; o balde próprio da homologação; a cópia só em tabela vazia e a chave com prazo; a especificação das duas provas e a conferência independente pelas migrações; a divisão do servidor em duas partes; a restauração provada antes da troca; o limite numérico de tempo; o risco de operação; e a franqueza sobre a volta.
