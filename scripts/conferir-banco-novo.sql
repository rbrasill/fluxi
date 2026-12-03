-- Conferência do banco novo (PostgreSQL no Coolify) antes da migração do Supabase. Ver docs/migracao-banco.md.
-- SÓ LEITURA: não cria, não altera e não apaga nada. Rode conectado ao banco inc_flow, primeiro com o usuário da
-- aplicação (app_inc_flow) e depois com o seu (rafael.brasil), e devolva as duas respostas (uma linha cada).
--   psql "postgresql://app_inc_flow:...@db.apps.appinc.com.br:7432/inc_flow?sslmode=require" -At -f scripts/conferir-banco-novo.sql
-- Também funciona colado no editor de SQL de um cliente (DBeaver, pgAdmin, TablePlus).

select json_build_object(
  -- Servidor
  'versao', current_setting('server_version'),
  'versao_num', current_setting('server_version_num')::int,
  'codificacao', current_setting('server_encoding'),
  'ordenacao', (select datcollate from pg_database where datname = current_database()),
  'fuso', current_setting('TimeZone'),
  'max_conexoes', current_setting('max_connections')::int,
  'conexoes_agora', (select count(*) from pg_stat_activity where datname = current_database()),
  'statement_timeout', current_setting('statement_timeout'),
  'idle_in_transaction_timeout', current_setting('idle_in_transaction_session_timeout'),
  'tamanho_do_banco', pg_size_pretty(pg_database_size(current_database())),
  -- Esta conexão
  'banco', current_database(),
  'usuario', current_user,
  'ssl_nesta_conexao', coalesce((select ssl from pg_stat_ssl where pid = pg_backend_pid()), false),
  'ssl_versao', (select version from pg_stat_ssl where pid = pg_backend_pid()),
  -- O que este usuário pode fazer
  'superusuario', (select rolsuper from pg_roles where rolname = current_user),
  'cria_papeis', (select rolcreaterole from pg_roles where rolname = current_user),
  'ignora_rls', (select rolbypassrls from pg_roles where rolname = current_user),
  'limite_de_conexoes_do_usuario', (select rolconnlimit from pg_roles where rolname = current_user),
  'dono_do_banco', (select pg_get_userbyid(datdba) from pg_database where datname = current_database()),
  'cria_esquemas_no_banco', has_database_privilege(current_database(), 'CREATE'),
  'dono_do_esquema_public', (select pg_get_userbyid(nspowner) from pg_namespace where nspname = 'public'),
  'usa_esquema_public', has_schema_privilege('public', 'USAGE'),
  'cria_no_esquema_public', has_schema_privilege('public', 'CREATE'),
  -- Extensões que a base usa: pgcrypto (gen_random_bytes) e uuid-ossp; gen_random_uuid já vem no Postgres 13+
  'extensoes_disponiveis', (select json_agg(json_build_object('nome', name, 'versao', default_version, 'instalada', installed_version) order by name)
                            from pg_available_extensions where name in ('pgcrypto', 'uuid-ossp', 'pg_stat_statements', 'pg_trgm', 'unaccent')),
  'extensoes_instaladas', (select json_agg(extname order by extname) from pg_extension),
  -- O banco precisa estar vazio
  'esquemas', (select json_agg(nspname order by nspname) from pg_namespace
               where nspname not in ('pg_catalog', 'information_schema', 'pg_toast') and nspname not like 'pg_temp%' and nspname not like 'pg_toast_temp%'),
  'tabelas_fora_do_sistema', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                              where c.relkind in ('r', 'p', 'v', 'm') and n.nspname not in ('pg_catalog', 'information_schema')),
  'funcoes_fora_do_sistema', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                              where n.nspname not in ('pg_catalog', 'information_schema')),
  -- Papéis que existem no Supabase e que as migrações citam (num Postgres comum, não existem)
  'papeis_do_supabase', (select json_agg(rolname order by rolname) from pg_roles
                         where rolname in ('anon', 'authenticated', 'service_role', 'authenticator', 'supabase_admin', 'postgres')),
  'outros_papeis_com_login', (select json_agg(rolname order by rolname) from pg_roles where rolcanlogin and rolname not like 'pg\_%')
) as conferencia;
