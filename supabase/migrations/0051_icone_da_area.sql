-- Decisão 330: ícone da área, escolhido pela pessoa entre os ícones do Lucide. Guarda o nome do ícone e o desenho, no
-- formato do ícone do processo (migração 0030), com a cor sempre nula: a área não tem escolha de cor. Sem ícone, aparece
-- o ícone padrão de área. Enquanto esta migração não for aplicada, a escolha não é oferecida.
-- Pode ser aplicada antes ou depois do código, e rodar de novo não muda nada.
alter table public.areas add column if not exists icone jsonb;
