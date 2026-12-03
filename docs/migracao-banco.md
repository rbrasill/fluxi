# Migração do banco de dados

Pedido do Rafael em 03/12/2026: migrar o banco depois, mas antes conferir se o banco novo está pronto para receber a base, como foi feito no Backblaze (`docs/migracao-storage.md`). Este documento é a primeira parte: o que o banco atual exige. A conferência do banco novo depende do acesso a ele (seção 3).

## 1. Diagnóstico do banco atual (Supabase, somente leitura em 03/12/2026)

| Item | Atual |
|---|---|
| Serviço | Supabase, projeto "Fluxi" (`gqxugajeangaczqnhwkt`), região São Paulo (`sa-east-1`) |
| Versão | PostgreSQL 17.6, UTF-8, fuso UTC |
| Tamanho | 26 MB de dados (o maior é `fluxogramas`, 3,7 MB) |
| Tabelas | 26 no esquema `public`, 80 índices, nenhuma view |
| Segurança | RLS ligado nas 26 tabelas, sem políticas: só o servidor lê e escreve, com a chave de serviço |
| Funções | 6 próprias: `login_contar`, `login_gravar_codigo`, `login_consumir_tentativa`, `login_usar_codigo`, `debitar_creditos` (sem uso) e `limpar_acessos_do_recurso` |
| Gatilhos | 4: tiram os acessos quando organização, área, processo ou POP são excluídos |
| Extensões usadas | `pgcrypto` (`gen_random_bytes`, na migração 0008) e `gen_random_uuid` (nativo do Postgres) |
| Do Supabase, sem uso | `auth` (0 usuários; o login é próprio, decisão 50), `vault` (0 segredos), `realtime` |
| Arquivos | Supabase Storage, balde `gravacoes`: 1.696 arquivos, 1,2 GB (migração para o Backblaze pausada) |
| Migrações | 41 arquivos em `supabase/migrations/`, todas aplicadas |

## 2. O ponto que decide o caminho: como a aplicação fala com o banco

A aplicação **não conversa com o Postgres direto**. Ela usa a biblioteca do Supabase (`@supabase/supabase-js`), que fala com a **API REST do Supabase (PostgREST)** por HTTPS, com a chave de serviço (`lib/server/supabase.ts`). São 267 consultas em 27 arquivos, mais 4 chamadas de função (o login) e 39 chamadas ao Storage.

Por isso o tipo do banco novo muda tudo:

- **Outro projeto Supabase** (outra conta, outra região, plano pago): a aplicação não muda. Troca só `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` na Vercel. É o caminho mais curto e mais seguro.
- **Postgres sem API** (Neon, AWS RDS, Azure, Google Cloud SQL, servidor próprio): o Postgres recebe a base sem problema, mas a aplicação para de funcionar. Seria preciso pôr um PostgREST na frente (outro serviço para manter) ou reescrever as 267 consultas e as 4 funções para um acesso direto. É um projeto à parte.
- **Arquivos:** se o banco novo não for Supabase, o Storage também sai. A migração para o Backblaze precisa acontecer antes, ou junto.

## 3. O que conferir no banco novo (quando houver acesso)

1. **Versão do Postgres 17 ou mais nova.** Uma cópia do 17 não volta para uma versão anterior.
2. **Extensão `pgcrypto` disponível.**
3. **Permissão para criar funções `security definer`, gatilhos e RLS** (as migrações usam os três).
4. **Vazio de verdade:** nenhuma tabela no esquema `public` e nenhuma das 26 tabelas com o mesmo nome em outro esquema.
5. **Codificação UTF-8 e fuso UTC.**
6. **Região perto da Vercel e dos usuários** (hoje São Paulo): longe, cada tela fica mais lenta.
7. **Se for Supabase:** a API REST ligada, com o esquema `public` exposto, e a chave de serviço.
8. **Backup automático e restauração para um ponto no tempo**, antes de receber os dados de produção.

## 4. Limite deste ambiente

Esta sessão roda na nuvem e só sai por HTTPS. **Não alcança um Postgres direto (porta 5432).**

- Se o banco novo for **Supabase**, eu confiro e preparo tudo pela API de gestão do Supabase, por HTTPS, só com leitura até você liberar.
- Se for **outro serviço**, a conferência e a cópia rodam na sua máquina, ou num serviço que fale HTTPS. Eu preparo os comandos e os scripts. Para copiar um banco 17, o `pg_dump` também precisa ser da versão 17.

## O que preciso de você para conferir

- **Qual serviço é o banco novo.**
- **Se for Supabase:** o nome ou o código do projeto. Ele não aparece na conta que esta sessão enxerga, onde só existe o projeto "Fluxi". Preciso de um token de acesso da conta ou da organização do projeto novo, salvo no `.env` como `SUPABASE_ACCESS_TOKEN_NOVO`.
- **Se for outro serviço:** o nome do serviço, se ele tem uma API REST (PostgREST ou equivalente) e o endereço de conexão no `.env` (`NOVO_BANCO_URL`), para eu montar os comandos que você roda na sua máquina.
