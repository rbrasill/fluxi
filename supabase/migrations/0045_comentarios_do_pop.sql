-- Decisão 210: comentários de ajuste nos passos do POP. Quem valida o POP comenta num passo para pedir um ajuste a
-- quem cria o POP. O comentário fica visível no passo até quem cria marcar que entendeu (o "like"); depois some da
-- tela e fica guardado. Não há resposta: não é um bate-papo.
-- Enquanto esta migração não for aplicada, o POP funciona como antes, sem os comentários.

create table if not exists public.pop_comentarios (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  pop_id uuid not null references public.pops(id) on delete cascade,
  -- O passo comentado: o `id` do passo dentro de `pops.conteudo` (dado ao passo quando recebe o primeiro comentário).
  passo_id text not null,
  texto text not null check (char_length(texto) between 1 and 1000),
  autor_id uuid references public.pessoas(id) on delete set null,
  criado_em timestamptz not null default now(),
  editado_em timestamptz,
  -- Quem cria o POP marcou que entendeu: o comentário deixa de aparecer no passo.
  ciente_em timestamptz,
  ciente_por_id uuid references public.pessoas(id) on delete set null
);
create index if not exists pop_comentarios_do_pop on public.pop_comentarios (pop_id, criado_em);
create index if not exists pop_comentarios_pendentes on public.pop_comentarios (tenant_id) where ciente_em is null;

-- Só o servidor lê e grava (chave de serviço), como nas outras tabelas.
alter table public.pop_comentarios enable row level security;
