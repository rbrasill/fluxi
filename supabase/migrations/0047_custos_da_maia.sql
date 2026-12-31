-- Decisão 257: painel de custos da Maia por organização, área e processo.
-- As entrevistas já guardam o próprio custo (em `entrevistas.metricas`). Esta migração cria o registro dos outros
-- usos (fluxograma, revisão de texto, ordem dos passos, transcrição de áudio) e a cotação do dólar de cada dia,
-- para converter os valores para reais pela cotação do dia de cada uso.
-- Enquanto esta migração não for aplicada, o painel mostra só as entrevistas e busca a cotação a cada consulta.

create table if not exists public.uso_da_maia (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  -- O processo em que o uso aconteceu. Sem processo (o texto do perfil, um fluxograma avulso): entra só no total
  -- da organização. Se o processo for excluído, o custo continua contando na organização.
  processo_id uuid references public.processos(id) on delete set null,
  recurso text not null check (char_length(recurso) between 1 and 40), -- fluxograma, texto, ordem, transcricao
  provedor text not null default '',
  modelo text not null default '',
  entrada_tokens integer not null default 0,
  saida_tokens integer not null default 0,
  segundos numeric(12, 2), -- duração do áudio, na transcrição
  custo_usd numeric(12, 6) not null check (custo_usd >= 0),
  -- Identificador do uso no serviço de origem, quando o mesmo uso pode ser consultado mais de uma vez (a transcrição).
  origem_id text,
  pessoa_id uuid references public.pessoas(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists uso_da_maia_por_dia on public.uso_da_maia (tenant_id, criado_em);
create index if not exists uso_da_maia_do_processo on public.uso_da_maia (processo_id);
create unique index if not exists uso_da_maia_sem_repetir on public.uso_da_maia (tenant_id, recurso, origem_id) where origem_id is not null;

-- A cotação de referência do dólar em reais, um valor por dia (fonte: api.frankfurter.dev). O dia já encerrado
-- fica guardado e não muda mais: o custo em reais de um uso antigo não varia com o dólar de hoje.
create table if not exists public.cotacoes_do_dolar (
  dia date primary key,
  brl numeric(10, 4) not null check (brl > 0),
  obtida_em timestamptz not null default now()
);

-- Só o servidor lê e grava (chave de serviço), como nas outras tabelas.
alter table public.uso_da_maia enable row level security;
alter table public.cotacoes_do_dolar enable row level security;
