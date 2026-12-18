-- Decisão 207: dois fluxogramas por processo. O As Is (processo atual) é o que já existia e continua sendo o
-- publicado; o To Be (processo desejado) é a proposta de como o processo deve ficar.
-- Enquanto esta migração não for aplicada, o app segue com um fluxograma por processo (o As Is) e avisa ao tentar
-- criar o To Be.

alter table public.fluxogramas add column if not exists tipo text not null default 'as_is';
alter table public.fluxogramas drop constraint if exists fluxogramas_tipo_valido;
alter table public.fluxogramas add constraint fluxogramas_tipo_valido check (tipo in ('as_is', 'to_be'));

-- Antes: um fluxograma por processo. Agora: um de cada tipo por processo.
drop index if exists public.fluxogramas_um_por_processo;
create unique index if not exists fluxogramas_um_de_cada_tipo_por_processo on public.fluxogramas (processo_id, tipo) where processo_id is not null;
