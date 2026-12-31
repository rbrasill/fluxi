-- Decisão 161: no Mapa de conexões, a pessoa sinaliza que o processo não tem processo anterior e/ou posterior (o
-- começo ou o fim da cadeia), para isso ficar registrado em vez de parecer que falta vincular.
alter table public.processos add column if not exists sem_processo_anterior boolean not null default false;
alter table public.processos add column if not exists sem_processo_posterior boolean not null default false;
