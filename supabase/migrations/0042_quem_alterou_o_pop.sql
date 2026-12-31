-- Decisão 187 (Minhas tarefas): quem alterou o POP por último, e quando. Serve para lembrar essa pessoa de publicar
-- as alterações de um POP já publicado. Só acrescenta duas colunas; não muda nenhum dado.
-- Enquanto esta migração não for aplicada, "Minhas tarefas" funciona igual, lembrando só o responsável e quem criou.

alter table public.pops add column if not exists editado_por_id uuid references public.pessoas(id) on delete set null;
alter table public.pops add column if not exists editado_em timestamptz;
create index if not exists pops_editado_por on public.pops (tenant_id, editado_por_id) where editado_por_id is not null;
