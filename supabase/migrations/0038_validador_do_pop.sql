-- Responsável pela validação do POP (decisão 177), opcional: um gestor ou administrador escolhe quem valida
-- o POP depois que a criação é concluída (o POP é publicado). A pessoa registra a validação no próprio POP.
alter table public.pops add column if not exists validador_id uuid references public.pessoas(id) on delete set null;
alter table public.pops add column if not exists validador_por_id uuid references public.pessoas(id) on delete set null;
alter table public.pops add column if not exists validador_em timestamptz;
alter table public.pops add column if not exists validado_em timestamptz;
alter table public.pops add column if not exists validado_versao text;

-- Para o aviso do Início: os POPs que uma pessoa tem para validar.
create index if not exists pops_validador on public.pops (tenant_id, validador_id) where validador_id is not null;
