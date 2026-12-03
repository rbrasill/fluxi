import { eventos } from '@/lib/server/gestao-de-acessos';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** O histórico das mudanças de acesso: só administradores. */
export const GET = () => responder(async () => { await exigirAdmin(); return eventos(); });
