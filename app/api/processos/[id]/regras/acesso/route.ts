import { responder } from '@/lib/server/http';
import { AcessoDeTodasSchema, definirAcessoDeTodas } from '@/lib/server/regras';
import { pessoaNasRegras } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };

/** Fecha ou abre o cadeado de todas as regras confirmadas do processo (decisão 190). */
export const PUT = (req: Request, { params }: Ctx) =>
  responder(async () => { const { id } = await params; return definirAcessoDeTodas(id, AcessoDeTodasSchema.parse(await req.json()), await pessoaNasRegras('processo', id)); });
