-- Decisão 332: remover da Biblioteca um processo ou POP publicado, sem arquivar. Nula: o publicado aparece na Biblioteca.
-- Com data: está fora desde então, e a versão publicada continua guardada. O processo leva os POPs dele junto.
-- Pode ser aplicada antes ou depois do código, e rodar de novo não muda nada.
alter table public.processos add column if not exists fora_da_biblioteca_em timestamptz;
alter table public.pops add column if not exists fora_da_biblioteca_em timestamptz;
