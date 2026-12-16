import { z } from 'zod';
import { ErroApi, responder } from '@/lib/server/http';
import { registrarUso } from '@/lib/server/custos';
import { MAX_PASSOS, revisarOrdemDaEtapa } from '@/lib/server/ordem-da-etapa';
import { meuAcesso } from '@/lib/server/sessao';

const Pedido = z.object({
  pop: z.string().max(300).optional(),
  etapa: z.string().max(300).optional(),
  passos: z.array(z.object({ texto: z.string().max(20_000), print: z.boolean() })).min(2).max(MAX_PASSOS),
  processo_id: z.string().uuid().optional(), // só para o painel de custos: o processo do POP
});

export const dynamic = 'force-dynamic';
// Três modelos em cascata (o principal e dois de reserva), até 25 s cada: 75 s no pior caso.
export const maxDuration = 90;

/** Sugere com IA a ordem dos passos de uma etapa do POP (decisão 237). Só sugere: quem aplica é a pessoa. */
export const POST = (req: Request) =>
  responder(async () => {
    const p = Pedido.parse(await req.json());
    if (!(await meuAcesso()).temAlgum('editar')) throw new ErroApi(403, 'Você não tem acesso.');
    const { processo_id, ...pedido } = p;
    return revisarOrdemDaEtapa(pedido, (g) => registrarUso({ recurso: 'ordem', processo_id, ...g }));
  });
