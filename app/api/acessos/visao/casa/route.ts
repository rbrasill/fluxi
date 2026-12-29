import { z } from 'zod';
import { responder } from '@/lib/server/http';
import { detalheDaCasa } from '@/lib/server/quem-acessa';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

const Pedido = z.object({ pessoa: z.string().uuid(), area: z.string().uuid() });
/** O que uma pessoa tem numa área, com a origem e os itens de dentro (decisão 334): só administradores. */
export const GET = (req: Request) => responder(async () => {
  await exigirAdmin();
  const q = new URL(req.url).searchParams, p = Pedido.parse({ pessoa: q.get('pessoa'), area: q.get('area') });
  return detalheDaCasa(p.pessoa, p.area);
});
