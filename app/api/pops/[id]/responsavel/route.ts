import { responder } from '@/lib/server/http';
import { ResponsavelSchema, definir, doPop } from '@/lib/server/responsavel';
import { euNoPop, exigirGestor, pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Quem é o responsável pela criação do POP (decisão 175). */
export const GET = (_: Request, { params }: Ctx) => responder(async () => { await pessoaLogada(); const { id } = await params; return doPop(id, await euNoPop(id)); });
/** Escolhe o responsável: gestores e administradores. `pessoa: null` tira a escolha. */
export const PUT = (req: Request, { params }: Ctx) =>
  responder(async () => { const quem = await exigirGestor(); const { id } = await params; return definir(id, ResponsavelSchema.parse(await req.json()).pessoa, quem, await euNoPop(id)); });
