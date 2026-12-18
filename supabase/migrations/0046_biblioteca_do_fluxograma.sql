-- Decisão 223: a pessoa escolhe, em cada fluxograma, se usa a biblioteca do INCFlow (formas, cores e fonte do
-- padrão INC) ou nenhuma (as formas padrão do draw.io). Vale para o painel do editor e para o desenho montado
-- automaticamente. Os fluxogramas que já existem continuam com a do INCFlow.
-- Enquanto esta migração não for aplicada, o app segue com a biblioteca do INCFlow em todos e avisa ao tentar
-- criar um fluxograma sem ela.

alter table public.fluxogramas add column if not exists biblioteca text not null default 'inc';
alter table public.fluxogramas drop constraint if exists fluxogramas_biblioteca_valida;
alter table public.fluxogramas add constraint fluxogramas_biblioteca_valida check (biblioteca in ('inc', 'nenhuma'));
