import { NovoComentarioSchema, comentar, doPop } from '@/lib/server/comentarios';
import { responder } from '@/lib/server/http';
import { euNoPop, pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Os comentários de ajuste nos passos do POP (decisão 210) e o que quem está olhando pode fazer. */
export const GET = (_: Request, { params }: Ctx) => responder(async () => { const { id } = await params; return doPop(id, await euNoPop(id)); });
/** Quem valida o POP comenta um passo. */
export const POST = (req: Request, { params }: Ctx) =>
  responder(async () => { const { id } = await params; return comentar(id, NovoComentarioSchema.parse(await req.json()), await pessoaLogada(), await euNoPop(id)); });
