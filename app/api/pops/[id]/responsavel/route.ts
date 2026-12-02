import { responder } from '@/lib/server/http';
import { ResponsavelSchema, definir, doPop } from '@/lib/server/responsavel';
import { exigirGestor, pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Quem é o responsável pela criação do POP (decisão 175). */
export const GET = (_: Request, { params }: Ctx) => responder(async () => { await pessoaLogada(); return doPop((await params).id); });
/** Escolhe o responsável: gestores e administradores. `pessoa: null` tira a escolha. */
export const PUT = (req: Request, { params }: Ctx) =>
  responder(async () => { const quem = await exigirGestor(); return definir((await params).id, ResponsavelSchema.parse(await req.json()).pessoa, quem); });
