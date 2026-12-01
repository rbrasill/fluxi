import { CorrecaoDaEtapaSchema, corrigirEtapa } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Corrige uma etapa da ficha gerada pela Maia (decisão 165): a pessoa entrevistada, gestores e administradores. */
export const PATCH = (req: Request, { params }: Ctx) =>
  responder(async () => corrigirEtapa((await params).id, CorrecaoDaEtapaSchema.parse(await req.json()), await pessoaLogada()));
