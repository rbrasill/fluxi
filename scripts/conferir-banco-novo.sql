-- Conferência do banco novo (PostgreSQL no Coolify) para a migração do Supabase. Ver docs/banco-novo-configuracao.md.
-- SÓ LEITURA: não cria, não altera e não apaga nada.
-- Rode conectado ao banco inc_flow, com o usuário da aplicação (app_inc_flow) e com o seu (rafael.brasil):
--   psql "postgresql://app_inc_flow:...@db.apps.appinc.com.br:7432/inc_flow?sslmode=require" -At -f scripts/conferir-banco-novo.sql
-- Também funciona colado num cliente de SQL (DBeaver, pgAdmin, TablePlus). A resposta é uma linha (JSON):
-- "itens" diz, um a um, o que está ok, o que ajustar e o que este usuário não consegue enxergar ("conferir").

with
cfg as (select name, setting from pg_settings),      -- o que este usuário pode ler (o resto some, e vira "conferir")
r as (select * from pg_roles),
ext as (select name, installed_version from pg_available_extensions),
v as (
  select
    current_setting('server_version_num')::int as num,
    (select setting from cfg where name = 'ssl') as ssl,
    (select setting from cfg where name = 'password_encryption') as senha,
    (select setting from cfg where name = 'shared_preload_libraries') as preload,
    (select setting from cfg where name = 'wal_level') as wal,
    (select setting from cfg where name = 'archive_mode') as arquivo,
    (select setting from cfg where name = 'log_min_duration_statement') as lento,
    (select setting::int from cfg where name = 'max_connections') as maxcon,
    (select setting from cfg where name = 'idle_in_transaction_session_timeout') as ocioso,
    coalesce((select ssl from pg_stat_ssl where pid = pg_backend_pid()), false) as ssl_aqui
),
-- situação de um item: true = ok, false = ajustar, null = este usuário não enxerga (conferir com o administrador)
item(ordem, grupo, nome, ok, detalhe) as (
  select 1, 'Servidor', 'PostgreSQL 17 ou mais novo', v.num >= 170000, current_setting('server_version') from v
  union all select 2, 'Servidor', 'Codificação UTF8', current_setting('server_encoding') = 'UTF8', current_setting('server_encoding')
  union all select 3, 'Servidor', 'Fuso UTC', current_setting('TimeZone') in ('UTC', 'Etc/UTC'), current_setting('TimeZone')
  union all select 4, 'Servidor', 'Ordenação en_US.UTF-8 ou pt_BR.UTF-8 (nomes com acento)',
    -- to_jsonb: o nome da coluna do ICU muda entre versões (daticulocale no 15 e 16, datlocale no 17).
    (select datcollate ~* '^(en_US|pt_BR)\.utf-?8$' or to_jsonb(d) ->> 'datlocprovider' = 'i' from pg_database d where datname = current_database()),
    (select coalesce(datcollate, '') || coalesce(' / ICU ' || coalesce(to_jsonb(d) ->> 'datlocale', to_jsonb(d) ->> 'daticulocale'), '') from pg_database d where datname = current_database())
  union all select 5, 'Servidor', 'Pelo menos 100 conexões', v.maxcon >= 100, v.maxcon::text from v
  union all select 6, 'Servidor', 'Transação parada encerrada sozinha (idle_in_transaction_session_timeout)',
    case when v.ocioso is null then null else v.ocioso <> '0' end, v.ocioso from v
  union all select 10, 'Segurança', 'SSL ligado no servidor', case when v.ssl is null then null else v.ssl = 'on' end, v.ssl from v
  union all select 11, 'Segurança', 'SSL nesta conexão', v.ssl_aqui, (select version from pg_stat_ssl where pid = pg_backend_pid()) from v
  union all select 12, 'Segurança', 'Senhas em scram-sha-256', case when v.senha is null then null else v.senha = 'scram-sha-256' end, v.senha from v
  union all select 20, 'Banco', 'Esquema public vazio (a estrutura entra na migração)',
    (select count(*) = 0 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S'))
    and (select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace),
    'esquemas: ' || (select string_agg(nspname, ', ' order by nspname) from pg_namespace where nspname not like 'pg\_%' and nspname <> 'information_schema')
  union all select 21, 'Banco', 'Esquema public pertence a inc_flow_dono',
    (select pg_get_userbyid(nspowner) = 'inc_flow_dono' from pg_namespace where nspname = 'public'),
    (select pg_get_userbyid(nspowner) from pg_namespace where nspname = 'public')
  union all select 22, 'Banco', 'Banco de homologação inc_flow_homolog (para testar migrações)',
    exists (select 1 from pg_database where datname = 'inc_flow_homolog'), (select string_agg(datname, ', ' order by datname) from pg_database where not datistemplate)
  -- No esquema "extensions", como no Supabase: a estrutura copiada chama extensions.gen_random_bytes(...).
  union all select 30, 'Extensões', 'pgcrypto instalada no esquema extensions',
    exists (select 1 from pg_extension e where e.extname = 'pgcrypto' and e.extnamespace::regnamespace::text = 'extensions'),
    (select coalesce((select extversion || ' em ' || extnamespace::regnamespace::text from pg_extension where extname = 'pgcrypto'), 'não instalada'))
  union all select 31, 'Extensões', 'uuid-ossp instalada no esquema extensions',
    exists (select 1 from pg_extension e where e.extname = 'uuid-ossp' and e.extnamespace::regnamespace::text = 'extensions'),
    (select coalesce((select extversion || ' em ' || extnamespace::regnamespace::text from pg_extension where extname = 'uuid-ossp'), 'não instalada'))
  union all select 34, 'Extensões', 'Caminho de busca com extensions (search_path do banco)',
    exists (select 1 from pg_db_role_setting s join pg_database d on d.oid = s.setdatabase
      where d.datname = current_database() and s.setrole = 0 and array_to_string(s.setconfig, ',') ~ 'search_path=.*extensions'),
    current_setting('search_path')
  union all select 32, 'Extensões', 'pg_stat_statements carregada e instalada (consultas lentas)',
    case when v.preload is null then null else v.preload ~ 'pg_stat_statements' and (select installed_version is not null from ext where name = 'pg_stat_statements') end,
    coalesce(v.preload, '?') from v
  union all select 33, 'Extensões', 'pg_trgm e unaccent disponíveis (busca futura)', (select count(*) = 2 from ext where name in ('pg_trgm', 'unaccent')), null
  union all select 40, 'Papéis', 'anon: sem login e sem permissões', exists (select 1 from r where rolname = 'anon' and not rolcanlogin), null
  union all select 41, 'Papéis', 'authenticated: sem login e sem permissões', exists (select 1 from r where rolname = 'authenticated' and not rolcanlogin), null
  union all select 42, 'Papéis', 'service_role: sem login, BYPASSRLS', exists (select 1 from r where rolname = 'service_role' and not rolcanlogin and rolbypassrls),
    (select case when rolcanlogin then 'com login' else 'sem login' end || case when rolbypassrls then ', BYPASSRLS' else ', sem BYPASSRLS' end from r where rolname = 'service_role')
  union all select 43, 'Papéis', 'app_inc_flow (PostgREST): com login, NOINHERIT, membro de anon, authenticated e service_role',
    exists (select 1 from r where rolname = 'app_inc_flow' and rolcanlogin and not rolinherit and not rolsuper and not rolbypassrls)
    and (select count(*) = 3 from pg_auth_members m join r g on g.oid = m.roleid join r u on u.oid = m.member where u.rolname = 'app_inc_flow' and g.rolname in ('anon', 'authenticated', 'service_role')),
    (select case when rolinherit then 'INHERIT' else 'NOINHERIT' end from r where rolname = 'app_inc_flow')
  union all select 44, 'Papéis', 'inc_flow_dono: sem login, dono da estrutura (migrações)', exists (select 1 from r where rolname = 'inc_flow_dono' and not rolcanlogin), null
  union all select 45, 'Papéis', 'rafael.brasil membro de inc_flow_dono',
    exists (select 1 from pg_auth_members m join r g on g.oid = m.roleid join r u on u.oid = m.member where u.rolname = 'rafael.brasil' and g.rolname = 'inc_flow_dono'), null
  union all select 46, 'Papéis', 'inc_flow_leitura: só leitura (relatórios e conferências)', exists (select 1 from r where rolname = 'inc_flow_leitura'), null
  union all select 47, 'Papéis', 'Tabelas futuras liberadas sozinhas para service_role e inc_flow_leitura (default privileges)',
    exists (select 1 from pg_default_acl d where pg_get_userbyid(d.defaclrole) = 'inc_flow_dono' and d.defaclobjtype = 'r'
      and array_to_string(d.defaclacl, ',') ~ 'service_role=' and array_to_string(d.defaclacl, ',') ~ 'inc_flow_leitura='), null
  union all select 50, 'PostgREST', 'Recarga automática do esquema depois de cada migração (gatilho de evento)',
    exists (select 1 from pg_event_trigger e join pg_proc p on p.oid = e.evtfoid where p.prosrc ~* 'notify\s+pgrst|pg_notify\(\s*''pgrst'''),
    (select string_agg(evtname, ', ') from pg_event_trigger)
  union all select 60, 'Cópias de segurança', 'WAL em réplica e arquivamento ligado (restaurar para um ponto no tempo)',
    case when v.wal is null or v.arquivo is null then null else v.wal in ('replica', 'logical') and v.arquivo in ('on', 'always') end,
    coalesce(v.wal, '?') || ' / archive_mode ' || coalesce(v.arquivo, '?') from v
  union all select 61, 'Monitoramento', 'Registro de consultas lentas (log_min_duration_statement entre 200 e 2000 ms)',
    case when v.lento is null then null else v.lento::int between 200 and 2000 end, v.lento from v
)
select json_build_object(
  'banco', current_database(),
  'usuario', current_user,
  'quando', now(),
  'resumo', json_build_object(
    'ok', count(*) filter (where ok),
    'ajustar', count(*) filter (where not ok),
    'conferir', count(*) filter (where ok is null)),
  'itens', json_agg(json_build_object(
    'grupo', grupo, 'item', nome,
    'situacao', case when ok then 'ok' when not ok then 'ajustar' else 'conferir' end,
    'detalhe', detalhe) order by ordem)
) as conferencia
from item;
