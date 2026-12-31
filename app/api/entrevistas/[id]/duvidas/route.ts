import { DuvidaSchema, alterarDuvida } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { pessoaEm } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Reescreve ou descarta uma dúvida que ficou em aberto (decisão 205): a pessoa entrevistada, gestores e administradores. */
export const PATCH = (req: Request, { params }: Ctx) =>
  responder(async () => { const { id } = await params; return alterarDuvida(id, DuvidaSchema.parse(await req.json()), await pessoaEm('entrevista', id)); });
