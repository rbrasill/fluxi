import { InclusaoDaEtapaSchema, conferirInclusaoDaEtapa } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { pessoaEm } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** A Maia confere a etapa que a pessoa quer incluir (decisão 279): devolve avisos, sem gravar nada. */
export const POST = (req: Request, { params }: Ctx) =>
  responder(async () => { const { id } = await params; return conferirInclusaoDaEtapa(id, InclusaoDaEtapaSchema.parse(await req.json()), await pessoaEm('entrevista', id)); });
