import { responder } from '@/lib/server/http';
import { documentos } from '@/lib/server/quem-acessa';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Organizações, áreas, processos e POPs, para a busca da aba Documentos (decisão 334): só administradores. */
export const GET = () => responder(async () => { await exigirAdmin(); return documentos(); });
