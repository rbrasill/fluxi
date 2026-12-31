-- Decisão 299: as etapas do processo em texto (com subetapas), na página do processo, na página pública e no PDF.
-- Ficam num JSON do próprio processo, como o conteúdo do POP (decisão 214): são lidas e gravadas sempre juntas. O
-- formato está em `lib/processo/etapas.ts`. A versão publicada guarda a sua cópia em `processos.publicacao`.
-- Enquanto esta migração não for aplicada, a seção "Etapas do processo" não aparece.

alter table public.processos add column if not exists etapas jsonb;
