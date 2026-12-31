import { z } from 'zod';
import { responder } from '@/lib/server/http';
import { meuAcesso } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';
const Pedido = z.object({ recurso: z.enum(['organizacao', 'area', 'processo', 'pop', 'fluxograma', 'gravacao', 'entrevista']), id: z.string().uuid() });

/** O que a pessoa logada pode fazer no recurso, para a tela mostrar só as ações dela. O servidor confere de novo em cada ação. */
export const GET = (req: Request) => responder(async () => {
  const q = new URL(req.url).searchParams;
  const p = Pedido.parse({ recurso: q.get('recurso'), id: q.get('id') });
  return (await meuAcesso()).resumo(p.recurso, p.id);
});
