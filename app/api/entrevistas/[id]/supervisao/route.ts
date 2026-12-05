import { SupervisaoPedidoSchema, supervisionar } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const maxDuration = 40;

/** A conferência das anotações antes do resumo final (decisão 168): o Claude lê a conversa inteira e devolve o que falta perguntar. */
export const POST = (req: Request, { params }: Ctx) =>
  responder(async () => supervisionar((await params).id, SupervisaoPedidoSchema.parse(await req.json()).turnos, await pessoaLogada()));
