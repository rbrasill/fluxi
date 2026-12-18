import { z } from 'zod';
import { custosDe } from '@/lib/server/custos';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

const Pedido = z.object({
  nivel: z.enum(['organizacao', 'area', 'processo']),
  id: z.string().uuid(),
  de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Custos da Maia (decisão 257) de uma organização, de uma área ou de um processo, num período. Só administradores. */
export const GET = (req: Request) =>
  responder(async () => {
    await exigirAdmin();
    const q = new URL(req.url).searchParams;
    const p = Pedido.parse({ nivel: q.get('nivel'), id: q.get('id'), de: q.get('de') ?? undefined, ate: q.get('ate') ?? undefined });
    return custosDe(p.nivel, p.id, { de: p.de, ate: p.ate });
  });
