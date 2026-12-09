import { exigirEm, meuAcesso } from '@/lib/server/sessao';
import { z } from 'zod';
import { criar, listar } from '@/lib/server/areas';
import { responder } from '@/lib/server/http';

export const dynamic = 'force-dynamic';
const Nova = z.object({
  nome: z.string().trim().min(1).max(120),
  organizacao_id: z.string({ error: 'Escolha a organização.' }).uuid({ error: 'Escolha a organização.' }),
  descricao: z.string().trim().max(2000).optional() });

export const GET = () => responder(async () => { const a = await meuAcesso(); return (await listar()).filter((x) => a.visivel('area', x.id as string)).map((x) => ({ ...x, pode_organizar: a.pode('area', x.id as string, 'organizar') })); });
export const POST = (req: Request) => responder(async () => { const d = Nova.parse(await req.json()); await exigirEm('organizacao', d.organizacao_id, 'organizar'); return criar(d); });
