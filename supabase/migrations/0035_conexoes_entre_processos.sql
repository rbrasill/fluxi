-- Decisão 160: conexão entre processos. Cada linha diz que um processo acontece antes de outro: na página do
-- `anterior_id`, o outro aparece em "Processos posteriores"; na página do `posterior_id`, em "Processos anteriores".
-- Uma linha só serve aos dois lados, então o vínculo feito num processo já aparece no outro.
create table if not exists public.processo_conexoes (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  anterior_id uuid not null references public.processos(id) on delete cascade,
  posterior_id uuid not null references public.processos(id) on delete cascade,
  criado_por_id uuid references public.pessoas(id) on delete set null,
  criado_em timestamptz not null default now(),
  primary key (anterior_id, posterior_id),
  check (anterior_id <> posterior_id)
);
create index if not exists processo_conexoes_do_posterior on public.processo_conexoes (posterior_id);
-- Só o servidor lê e grava (chave de serviço), como nas outras tabelas.
alter table public.processo_conexoes enable row level security;
