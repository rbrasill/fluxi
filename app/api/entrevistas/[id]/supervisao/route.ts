import { SupervisaoPedidoSchema, acompanhar, supervisionar } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const maxDuration = 40;

/**
 * A conferência das anotações antes do resumo final (decisão 168): o Claude lê a conversa inteira e devolve o que falta
 * perguntar. Com `modo: 'durante'`, é o supervisor silencioso (decisão 245): no meio da conversa, até duas perguntas.
 */
export const POST = (req: Request, { params }: Ctx) =>
  responder(async () => {
    const p = SupervisaoPedidoSchema.parse(await req.json());
    return p.modo === 'durante' ? acompanhar((await params).id, p.turnos, { ja_sugeridas: p.ja_sugeridas, na_fila: p.na_fila, depois_da_conferencia: p.depois_da_conferencia }, await pessoaLogada()) : supervisionar((await params).id, p.turnos, await pessoaLogada());
  });
