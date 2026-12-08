import { MudarComentarioSchema, mudar } from '@/lib/server/comentarios';
import { responder } from '@/lib/server/http';
import { euNoPop, pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string; comentarioId: string }> };

/** Quem escreveu edita o texto; quem cria o POP marca que entendeu (decisão 210). */
export const PATCH = (req: Request, { params }: Ctx) =>
  responder(async () => { const { id, comentarioId } = await params; return mudar(id, comentarioId, MudarComentarioSchema.parse(await req.json()), await pessoaLogada(), await euNoPop(id)); });
