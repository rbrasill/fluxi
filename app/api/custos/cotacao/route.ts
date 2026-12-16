import { z } from 'zod';
import { cotacaoDoDia } from '@/lib/server/custos';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

const Dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** A cotação do dólar de um dia, para mostrar em reais o custo de uma entrevista (decisão 264). Só administradores. */
export const GET = (req: Request) =>
  responder(async () => {
    await exigirAdmin();
    return cotacaoDoDia(Dia.parse(new URL(req.url).searchParams.get('dia')));
  });
