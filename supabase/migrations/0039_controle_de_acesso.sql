-- Controle de acesso por papéis (decisão 178). Ninguém vê nada até receber acesso: a pessoa (ou um grupo dela)
-- recebe um papel na Organização, na Área ou no Processo. Vale o nível mais específico; no mesmo nível, o papel
-- individual vence o do grupo. Administradores continuam vendo e gerenciando tudo.
-- Enquanto esta migração não for aplicada, o INCFlow funciona como antes (níveis comum, gestor e administrador).

-- Grupos de pessoas. O grupo padrão reúne todo mundo, sem lista: quem entra no INCFlow já faz parte.
create table if not exists public.grupos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  nome text not null,
  descricao text not null default '',
  padrao boolean not null default false,
  criado_por_id uuid references public.pessoas(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists grupos_nome on public.grupos (tenant_id, lower(nome));
create unique index if not exists grupos_padrao on public.grupos (tenant_id) where padrao;

create table if not exists public.grupo_pessoas (
  grupo_id uuid not null references public.grupos(id) on delete cascade,
  pessoa_id uuid not null references public.pessoas(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (grupo_id, pessoa_id)
);
create index if not exists grupo_pessoas_da_pessoa on public.grupo_pessoas (pessoa_id);

-- O papel de uma pessoa ou de um grupo num recurso (organização, área ou processo).
create table if not exists public.acessos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  recurso_tipo text not null check (recurso_tipo in ('organizacao', 'area', 'processo')),
  recurso_id uuid not null,
  pessoa_id uuid references public.pessoas(id) on delete cascade,
  grupo_id uuid references public.grupos(id) on delete cascade,
  papel text not null check (papel in ('gestor', 'editor', 'colaborador', 'leitor')),
  criado_por_id uuid references public.pessoas(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check ((pessoa_id is null) <> (grupo_id is null))
);
create unique index if not exists acessos_da_pessoa_no_recurso on public.acessos (recurso_tipo, recurso_id, pessoa_id) where pessoa_id is not null;
create unique index if not exists acessos_do_grupo_no_recurso on public.acessos (recurso_tipo, recurso_id, grupo_id) where grupo_id is not null;
create index if not exists acessos_da_pessoa on public.acessos (pessoa_id) where pessoa_id is not null;
create index if not exists acessos_do_grupo on public.acessos (grupo_id) where grupo_id is not null;

-- Acesso restrito: a área ou o processo só vale para quem está na lista dele, sem herdar de cima.
alter table public.areas add column if not exists restrito boolean not null default false;
alter table public.processos add column if not exists restrito boolean not null default false;

-- Histórico: quem mudou qual acesso, e quando.
create table if not exists public.acesso_eventos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  autor_id uuid references public.pessoas(id) on delete set null,
  autor_nome text not null default '',
  acao text not null,
  descricao text not null,
  criado_em timestamptz not null default now()
);
create index if not exists acesso_eventos_recentes on public.acesso_eventos (tenant_id, criado_em desc);

-- Só o servidor lê e grava (chave de serviço), como nas outras tabelas.
alter table public.grupos enable row level security;
alter table public.grupo_pessoas enable row level security;
alter table public.acessos enable row level security;
alter table public.acesso_eventos enable row level security;

-- Recurso excluído: os acessos dele saem junto.
create or replace function public.limpar_acessos_do_recurso() returns trigger language plpgsql as $$
begin
  delete from public.acessos where recurso_tipo = tg_argv[0] and recurso_id = old.id;
  return old;
end $$;
drop trigger if exists acessos_da_organizacao_excluida on public.organizacoes;
create trigger acessos_da_organizacao_excluida after delete on public.organizacoes for each row execute function public.limpar_acessos_do_recurso('organizacao');
drop trigger if exists acessos_da_area_excluida on public.areas;
create trigger acessos_da_area_excluida after delete on public.areas for each row execute function public.limpar_acessos_do_recurso('area');
drop trigger if exists acessos_do_processo_excluido on public.processos;
create trigger acessos_do_processo_excluido after delete on public.processos for each row execute function public.limpar_acessos_do_recurso('processo');

-- O grupo padrão de cada cliente.
insert into public.grupos (tenant_id, nome, descricao, padrao)
select t.id, 'Todas as pessoas', 'Todas as pessoas cadastradas. Quem entra no INCFlow já faz parte.', true
from public.tenants t
where not exists (select 1 from public.grupos g where g.tenant_id = t.id and g.padrao);

-- Transição: quem hoje é gestor continua gerindo, como Gestor de todas as organizações.
insert into public.acessos (tenant_id, recurso_tipo, recurso_id, pessoa_id, papel)
select o.tenant_id, 'organizacao', o.id, p.id, 'gestor'
from public.organizacoes o
join public.pessoas p on p.tenant_id = o.tenant_id and p.nivel = 'gestor'
on conflict do nothing;

-- OPCIONAL. Pelo padrão novo, quem tem o nível comum deixa de ver as áreas e os processos até receber acesso.
-- Para ninguém perder a leitura no dia da virada, tire o comentário do bloco abaixo antes de rodar: ele dá o papel
-- Leitor ao grupo "Todas as pessoas" em todas as organizações (dá para tirar depois, em cada organização).
-- insert into public.acessos (tenant_id, recurso_tipo, recurso_id, grupo_id, papel)
-- select o.tenant_id, 'organizacao', o.id, g.id, 'leitor'
-- from public.organizacoes o
-- join public.grupos g on g.tenant_id = o.tenant_id and g.padrao
-- on conflict do nothing;
