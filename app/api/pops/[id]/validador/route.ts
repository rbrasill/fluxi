import { responder } from '@/lib/server/http';
import { ResponsavelSchema, definirValidador, validar } from '@/lib/server/responsavel';
import { exigirGestor, pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Escolhe quem valida o POP (decisão 177): gestores e administradores. `pessoa: null` tira a escolha. */
export const PUT = (req: Request, { params }: Ctx) =>
  responder(async () => { const quem = await exigirGestor(); return definirValidador((await params).id, ResponsavelSchema.parse(await req.json()).pessoa, quem); });
/** A pessoa escolhida registra a validação do POP publicado. */
export const POST = (_: Request, { params }: Ctx) => responder(async () => validar((await params).id, await pessoaLogada()));
