import { responder } from '@/lib/server/http';
import { meuAcesso } from '@/lib/server/sessao';
import { minhasTarefas } from '@/lib/server/tarefas';

export const dynamic = 'force-dynamic';

/** As tarefas pendentes da pessoa logada (decisão 187): só as dela, e só no que ela vê. */
export const GET = () => responder(async () => { const a = await meuAcesso(); return minhasTarefas(a.pessoa, a); });
