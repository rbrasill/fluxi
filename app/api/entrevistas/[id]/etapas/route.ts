import { ConfirmacaoDasEtapasSchema, CorrecaoDaEtapaSchema, confirmarEtapas, corrigirEtapa } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { pessoaEm, pessoaLogada } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Corrige uma etapa da ficha gerada pela Maia (decisão 165): a pessoa entrevistada, gestores e administradores. */
export const PATCH = (req: Request, { params }: Ctx) =>
  responder(async () => { const { id } = await params; return corrigirEtapa(id, CorrecaoDaEtapaSchema.parse(await req.json()), await pessoaEm('entrevista', id)); });

/** Confirma uma etapa da ficha, ou todas as que faltam (decisão 166): as mesmas pessoas que corrigem. */
export const POST = (req: Request, { params }: Ctx) =>
  responder(async () => { const { id } = await params; return confirmarEtapas(id, ConfirmacaoDasEtapasSchema.parse(await req.json()), await pessoaEm('entrevista', id)); });
