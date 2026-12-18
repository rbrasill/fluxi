-- Configuração do banco novo (PostgreSQL no Coolify) para receber o INCFlow. Ver docs/banco-novo-configuracao.md.
-- Quem roda: o administrador do servidor, com SUPERUSUÁRIO (BYPASSRLS e gatilho de evento exigem superusuário).
-- Onde: conectado ao banco inc_flow. A parte "Por banco" roda também no inc_flow_homolog, conectado a ele.
-- Pode rodar de novo sem estragar nada: cada passo confere se já foi feito.
-- Não cria tabelas da aplicação: a estrutura entra depois, na migração, já com o dono inc_flow_dono.
-- Antes de rodar, troque TROCAR_SENHA_LEITURA por uma senha forte (o papel de leitura é para relatórios).

-- ===== Uma vez no servidor (papéis valem para todos os bancos) =====

-- Os mesmos nomes do Supabase: a estrutura e o código não mudam.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  -- Quem a aplicação usa: as 26 tabelas têm RLS ligado e sem políticas, e só a aplicação (servidor) lê e grava.
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  -- Dono da estrutura: as migrações rodam com "set role inc_flow_dono".
  if not exists (select 1 from pg_roles where rolname = 'inc_flow_dono') then create role inc_flow_dono nologin; end if;
  -- Só leitura, para relatórios e conferências.
  if not exists (select 1 from pg_roles where rolname = 'inc_flow_leitura') then create role inc_flow_leitura login password 'TROCAR_SENHA_LEITURA'; end if;
end $$;
-- As tabelas têm RLS sem políticas: sem BYPASSRLS, a leitura veria zero linhas. Só recebe SELECT, então não grava.
alter role service_role bypassrls;
alter role inc_flow_leitura nosuperuser nocreatedb nocreaterole bypassrls;

-- app_inc_flow vira o usuário do PostgREST ("authenticator"): entra sem permissão própria e assume service_role.
alter role app_inc_flow noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
grant anon, authenticated, service_role to app_inc_flow;
-- Consultas presas não seguram o banco. As migrações (inc_flow_dono) não têm esse limite.
alter role service_role set statement_timeout = '60s';
alter role inc_flow_leitura set statement_timeout = '120s';
alter role inc_flow_leitura set default_transaction_read_only = on;

-- Quem cuida das migrações.
grant inc_flow_dono to "rafael.brasil";

-- Banco de homologação, para testar cada migração antes da produção.
-- (Rode fora de uma transação. Se já existir, ignore o erro.)
-- create database inc_flow_homolog owner inc_flow_dono;

-- ===== Por banco: inc_flow (e depois inc_flow_homolog) =====

-- Esquema da aplicação: só o dono cria; os papéis de acesso só usam.
alter schema public owner to inc_flow_dono;
revoke create on schema public from public;
grant usage on schema public to anon, authenticated, service_role, inc_flow_leitura;

-- Extensões num esquema à parte, como no Supabase: a estrutura copiada chama extensions.gen_random_bytes(...).
create schema if not exists extensions;
grant usage on schema extensions to inc_flow_dono, anon, authenticated, service_role, inc_flow_leitura;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pg_stat_statements with schema extensions; -- precisa de shared_preload_libraries (ver o documento)
do $$ begin execute format('alter database %I set search_path = public, extensions', current_database()); end $$;

-- O que o dono criar daqui em diante já nasce liberado: tabela nova não precisa de "grant" a cada migração.
alter default privileges for role inc_flow_dono in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges for role inc_flow_dono in schema public grant usage, select on sequences to service_role;
alter default privileges for role inc_flow_dono in schema public grant execute on functions to service_role;
alter default privileges for role inc_flow_dono in schema public grant select on tables to inc_flow_leitura;
-- Funções novas não ficam abertas a todos (anon e authenticated não executam nada). Vale para o banco todo:
-- a regra por esquema só soma permissões, não tira a que o Postgres dá a todos por padrão.
alter default privileges for role inc_flow_dono revoke execute on functions from public;

-- O PostgREST relê a estrutura sozinho depois de cada migração (como o Supabase faz).
create schema if not exists pgrst;
create or replace function pgrst.recarregar() returns event_trigger language plpgsql as $$
begin
  notify pgrst, 'reload schema';
end $$;
drop event trigger if exists pgrst_recarregar_ddl;
create event trigger pgrst_recarregar_ddl on ddl_command_end execute procedure pgrst.recarregar();
drop event trigger if exists pgrst_recarregar_drop;
create event trigger pgrst_recarregar_drop on sql_drop execute procedure pgrst.recarregar();
