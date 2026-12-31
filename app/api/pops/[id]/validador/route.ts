import { responder } from '@/lib/server/http';
import { ResponsavelSchema, definirValidador, validar } from '@/lib/server/responsavel';
import { euNoPop, exigirGestor, pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Escolhe quem valida o POP (decisão 177): gestores e administradores. `pessoa: null` tira a escolha. */
export const PUT = (req: Request, { params }: Ctx) =>
  responder(async () => { const quem = await exigirGestor(); const { id } = await params; return definirValidador(id, ResponsavelSchema.parse(await req.json()).pessoa, quem, await euNoPop(id)); });
/** Registra a validação do POP publicado: a pessoa escolhida ou, sem ninguém escolhido, quem pode validar pelo papel (decisão 180). */
export const POST = (_: Request, { params }: Ctx) => responder(async () => { const { id } = await params; return validar(id, await pessoaLogada(), await euNoPop(id)); });
