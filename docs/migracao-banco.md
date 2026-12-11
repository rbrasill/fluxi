# Migração do banco: Supabase (PostgreSQL) → PostgreSQL no Coolify

Pedido do Rafael em 03/12/2026: migrar o banco depois, mas antes conferir se o banco novo está pronto para receber a base, como foi feito no Backblaze (`docs/migracao-storage.md`, que segue pausado e é independente deste). Nada foi criado, alterado ou apagado nos dois bancos.

A primeira versão deste documento foi escrita antes de o banco novo existir e listava os caminhos possíveis. Esta versão já analisa o banco escolhido: PostgreSQL próprio, no Coolify.

As credenciais do banco novo ficam só no `.env` (fora do git), em `NOVO_DB_URL` e `NOVO_DB_URL_INTERNA`.

## 1. O banco de hoje (Supabase)

Conferido só com leitura, pela API de gestão do Supabase.

| Item | Valor |
|---|---|
| Serviço | Supabase, projeto "Fluxi" (`gqxugajeangaczqnhwkt`), região São Paulo (`sa-east-1`) |
| PostgreSQL | 17.6 |
| Tamanho | 26 MB (pequeno: a cópia leva segundos) |
| Codificação, ordenação e fuso | UTF8, en_US.UTF-8, UTC |
| Tabelas da aplicação (esquema `public`) | 26, com 80 índices e 1.271 linhas no total; nenhuma view |
| Maiores | `gravacao_marcacoes` 795, `gravacao_segmentos` 110, `pops` 83, `processos` 54, `gravacoes` 31, `pop_versoes` 27, `regras` 27, `pessoas` 24 |
| Funções nossas | 6: as 4 do login (`login_*`), `limpar_acessos_do_recurso` e `debitar_creditos` (sem uso) |
| Gatilhos nossos | os que limpam os acessos de organização, área, processo e POP excluídos |
| Extensões usadas | `pgcrypto` (`gen_random_bytes`) e `uuid-ossp`; `gen_random_uuid` já vem no Postgres 13+ |
| Arquivos (fora deste banco) | Supabase Storage, balde `gravacoes`: 1.696 arquivos, 1,2 GB |
| Migrações | 41 arquivos em `supabase/migrations` (0001 a 0041), todas aplicadas |

### O que é do Supabase, e não do Postgres

Um Postgres comum não tem estas peças. Cada uma precisa de uma solução antes da troca:

1. **A aplicação não fala SQL com o banco: fala com a API REST do Supabase (PostgREST).** O código faz cerca de 250 consultas por esse caminho, em 23 arquivos do servidor, mais 4 chamadas de função (o login, por `rpc`). Os pedidos usam a sintaxe do PostgREST, inclusive as junções do tipo `area:areas(id, nome, organizacao:organizacoes(id, nome))`. Este é o ponto principal da migração (seção 3).
2. **Acesso só pelo servidor, com RLS ligado e sem políticas.** As 26 tabelas têm RLS ligado e nenhuma política. No Supabase, o servidor entra como `service_role`, que ignora o RLS. No banco novo, quem a aplicação usar precisa ignorar o RLS (`BYPASSRLS`) ou ser dono das tabelas; senão, toda consulta volta vazia.
3. **Papéis do Supabase nas migrações:** `anon`, `authenticated` e `service_role` aparecem em `grant` e `revoke` (migrações 0001 e 0018). Num Postgres comum eles não existem, e a migração para com erro.
4. **`auth.users`:** as tabelas `membros` e `convites` (migração 0008) apontam para `auth.users`, do login do Supabase. As duas estão **vazias**, e a tabela `membro_organizacoes` também: são de um modelo de login anterior ao de hoje (decisão 50). Proposta: não levar as três.
5. **`storage`:** as migrações 0001 e 0002 criam e configuram o balde `gravacoes` em `storage.buckets`. Os arquivos (1.696 hoje) não estão neste banco: vão para o Backblaze pelo outro plano. Enquanto o plano dos arquivos não for feito, eles continuam no Supabase, mesmo com o banco já no Coolify (seção 5).
6. **O que o Supabase cria sozinho e não vai junto:** o esquema `vault` (`supabase_vault`), o esquema `realtime`, a função `rls_auto_enable` e os gatilhos de evento do Supabase (`pgrst_ddl_watch`, `ensure_rls` e outros). Nada disso é usado pela aplicação.

## 2. O banco novo

| Item | Valor |
|---|---|
| Endereço | `db.apps.appinc.com.br`, porta 7432, banco `inc_flow`, SSL obrigatório |
| Dentro do Coolify | `rk4llyb1sgjsdrb5cnhzq5mh:5432` |
| Usuário da aplicação | `app_inc_flow` |
| Acesso pessoal | `rafael.brasil`, acesso total ao `inc_flow` |

**O que deu para conferir daqui:** o nome resolve (5.78.210.110). A conexão em si não sai deste ambiente de trabalho: ele só deixa sair HTTPS, e o protocolo do Postgres é derrubado no caminho (o mesmo acontece com qualquer banco externo, inclusive o do Supabase). Não é problema do servidor.

**O que falta conferir:** rode `scripts/conferir-banco-novo.sql` aí (só leitura, uma linha de resposta). Ele confere tudo o que a seção abaixo pede. O script já foi testado contra o Supabase.

```
psql "$NOVO_DB_URL" -At -f scripts/conferir-banco-novo.sql
```

Rode duas vezes: com `app_inc_flow` e com `rafael.brasil`. Também funciona colado num cliente de SQL (DBeaver, pgAdmin, TablePlus).

### O que o banco novo precisa ter

| Requisito | Por quê | Campo no resultado do script |
|---|---|---|
| PostgreSQL 17 ou mais novo | a cópia de um banco 17 não volta para uma versão anterior; o `pg_dump` da cópia também precisa ser 17 | `versao` |
| UTF8 | textos com acento | `codificacao` |
| SSL na conexão | o banco fica exposto na internet | `ssl_nesta_conexao` |
| Banco vazio | a carga parte do zero | `tabelas_fora_do_sistema`, `funcoes_fora_do_sistema`, `esquemas` |
| Quem cria a estrutura pode criar tabelas, funções e extensões no `public` | carga da estrutura | `cria_no_esquema_public`, `cria_esquemas_no_banco`, `dono_do_esquema_public` |
| `pgcrypto` e `uuid-ossp` disponíveis | usados pela estrutura | `extensoes_disponiveis` |
| Alguém que possa criar papéis | a solução da seção 3 cria dois papéis | `cria_papeis` ou `superusuario` (provavelmente só no `rafael.brasil`) |
| Conexões suficientes | a Vercel abre conexões por função; o PostgREST usa um conjunto fixo | `max_conexoes`, `limite_de_conexoes_do_usuario` |
| Rede: a Vercel (região `gru1`, São Paulo) alcança a porta 7432 | a aplicação roda na Vercel | conferido na hora da troca |

Também é preciso confirmar com quem administra o servidor (o script não enxerga isto):
- **Cópias de segurança automáticas** do banco, de preferência com restauração para um ponto no tempo, e onde ficam. Isso precisa estar pronto antes de receber os dados de produção.
- **Onde fica o servidor.** A aplicação roda em São Paulo e o Supabase de hoje também; um servidor longe soma o tempo de ida e volta em cada consulta, e uma tela faz várias.

## 3. Como a aplicação passa a falar com o banco novo

### Opção A: PostgREST no Coolify (recomendada para a migração)

Sobe no Coolify o mesmo PostgREST que o Supabase usa, apontado para o banco novo. A aplicação continua igual: muda só o endereço e a chave.
- **No banco:** dois papéis. `authenticator` (com login, usado pelo PostgREST) e `service_role` (sem login, com acesso às tabelas e `BYPASSRLS`), como no Supabase. Assim as migrações 0001 e 0018 passam sem mudança.
- **No Coolify:** o contêiner `postgrest/postgrest`, com um segredo JWT. O endereço precisa responder em `/rest/v1`, que é o caminho que o `supabase-js` chama.
- **Na Vercel:** `SUPABASE_URL` aponta para o PostgREST novo, e `SUPABASE_SERVICE_ROLE_KEY` passa a ser um JWT com `role: service_role`, assinado com aquele segredo.
- **De bônus:** o PostgREST mantém um conjunto fixo de conexões, então o banco não recebe uma conexão nova a cada função da Vercel.
- **Custo:** poucas linhas no código, um contêiner a mais e o mesmo comportamento de hoje (os testes de acesso continuam valendo).

### Opção B: SQL direto (reescrever o acesso a dados)

Troca o `supabase-js` por consultas SQL (`pg`, com um pooler como o PgBouncer). São cerca de 250 consultas, com as junções reescritas à mão: semanas de trabalho, com risco de regressão em todas as telas. Faz sentido mais tarde, se a ideia for sair de vez do modelo do Supabase, e não na mesma tacada da troca de servidor.

### Separar banco e arquivos na configuração

Hoje `SUPABASE_URL` serve para o banco e para os arquivos (39 chamadas ao Storage). Com o banco no Coolify e os arquivos ainda no Supabase, o código precisa de dois endereços. É uma mudança pequena em `lib/server/supabase.ts`, e deixa as duas migrações independentes.

## 4. Estrutura no banco novo

Em vez de rodar as 41 migrações em sequência, a proposta é uma **estrutura consolidada**:
- **Origem:** `pg_dump --schema-only` do esquema `public` do Supabase, sem dono e sem privilégios.
- **Ajustes:**
  - sem `membros`, `convites` e `membro_organizacoes`;
  - sem `storage.buckets`;
  - os papéis criados antes (opção A).
- **Arquivo:** vira a migração de partida do banco novo, e as próximas seguem a numeração de hoje.

O arquivo é revisado antes e aplicado por você, como as migrações de hoje.

## 5. Transferência dos dados

O volume é pequeno (26 MB, 1.271 linhas), então a cópia cabe numa janela curta:
1. Aviso de manutenção e pausa de escrita: sem gravações, conversas ou publicações durante a cópia.
2. `pg_dump --data-only` do `public` no Supabase e restauração no banco novo, na ordem das chaves estrangeiras.
3. Conferência (seção 6).
4. Troca das variáveis na Vercel e nova publicação.
5. O Supabase fica intacto e só de leitura por alguns dias, como volta rápida.

**Quem roda a cópia:** este ambiente não alcança nenhum dos dois bancos pela porta do Postgres. A cópia roda do seu computador, ou de dentro do Coolify (pelo endereço interno), com um script que eu preparo e reviso com você.

## 6. Conferências depois da cópia

- A contagem de linhas de cada tabela bate com a do Supabase.
- O resumo (hash) dos ids de cada tabela bate com o do Supabase.
- Login funciona: código por e-mail, limite de tentativas, sessão.
- Os testes de acesso de ponta a ponta (porteiro) passam contra o PostgREST novo.
- Telas principais: Início, áreas, processo, POP (abrir, editar, publicar), regras, conversas com a Maia, controle de acesso.
- Páginas públicas de POP e processo.
- Tempo de resposta das telas comparado com o de hoje.

## 7. Contingência

Até o fim da conferência, o Supabase segue sendo a fonte. Voltar é trocar as variáveis da Vercel de volta. Dados gravados no banco novo depois da troca precisam voltar junto, por isso a janela de conferência é curta e acontece antes de liberar o uso.

## O que preciso de você para seguir

1. O resultado do `scripts/conferir-banco-novo.sql`, rodado com `app_inc_flow` e com `rafael.brasil`.
2. A confirmação de que dá para subir o contêiner do PostgREST no Coolify (opção A).
3. Onde fica o servidor, e se há cópia de segurança automática do banco.

## Riscos

- **Tempo de resposta:** a distância entre a Vercel (São Paulo) e o servidor pesa em cada consulta.
- **Cópia de segurança:** no Supabase ela é automática; no Coolify, depende da configuração.
- **Banco exposto na internet:** a porta 7432 é pública. O SSL é obrigatório, mas `sslmode=require` não confere o certificado. Vale restringir os endereços de origem, se o Coolify permitir.
- **Opção B, se for escolhida:** é a maior fonte de regressão.
