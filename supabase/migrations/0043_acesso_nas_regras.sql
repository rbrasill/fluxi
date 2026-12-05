-- Acesso às regras de negócio, regra por regra (decisão 190). A regra confirmada nasce liberada para quem vê as
-- regras do processo. Com o cadeado, ela fica restrita: só a veem os administradores, quem gerencia o processo,
-- quem confirma as regras e as pessoas e os grupos da lista dela.
-- Enquanto esta migração não for aplicada, todas as regras confirmadas seguem liberadas, como antes.

alter table public.regras add column if not exists restrita boolean not null default false;

-- Quem vê uma regra restrita, além de quem sempre vê.
create table if not exists public.regra_acessos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  regra_id uuid not null references public.regras(id) on delete cascade,
  pessoa_id uuid references public.pessoas(id) on delete cascade,
  grupo_id uuid references public.grupos(id) on delete cascade,
  criado_por_id uuid references public.pessoas(id) on delete set null,
  criado_em timestamptz not null default now(),
  check ((pessoa_id is null) <> (grupo_id is null))
);
create unique index if not exists regra_acessos_da_pessoa on public.regra_acessos (regra_id, pessoa_id) where pessoa_id is not null;
create unique index if not exists regra_acessos_do_grupo on public.regra_acessos (regra_id, grupo_id) where grupo_id is not null;
create index if not exists regra_acessos_por_pessoa on public.regra_acessos (pessoa_id) where pessoa_id is not null;
create index if not exists regra_acessos_por_grupo on public.regra_acessos (grupo_id) where grupo_id is not null;

-- Só o servidor lê e grava (chave de serviço), como nas outras tabelas.
alter table public.regra_acessos enable row level security;
