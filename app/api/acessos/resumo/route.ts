import { resumoPorPessoa } from '@/lib/server/gestao-de-acessos';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Grupos e acessos de cada pessoa, para a lista de pessoas: só administradores. */
export const GET = () => responder(async () => { await exigirAdmin(); return resumoPorPessoa(); });
