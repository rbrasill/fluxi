-- Responsável pela criação do POP (decisão 175): um gestor ou administrador escolhe quem vai criar o POP.
-- A criação está pendente enquanto o POP não foi publicado; publicado, está concluída.
alter table public.pops add column if not exists responsavel_id uuid references public.pessoas(id) on delete set null;
alter table public.pops add column if not exists responsavel_por_id uuid references public.pessoas(id) on delete set null;
alter table public.pops add column if not exists responsavel_em timestamptz;

-- Para o aviso do Início: os POPs de uma pessoa.
create index if not exists pops_responsavel on public.pops (tenant_id, responsavel_id) where responsavel_id is not null;
