import { exigirEm, meuAcesso } from '@/lib/server/sessao';
import { z } from 'zod';
import { responder } from '@/lib/server/http';
import { criar, listar } from '@/lib/server/fluxogramas';

const Novo = z.object({ nome: z.string().trim().min(1).max(200), xml: z.string().max(5_000_000).optional(), origem: z.enum(['manual', 'modelo']).optional(), processo_id: z.string().uuid().optional() });

export const GET = () => responder(async () => { const a = await meuAcesso(); return (await listar()).filter((f) => a.pode('processo', f.processo_id as string | null, 'ver')); });
export const POST = (req: Request) => responder(async () => { const d = Novo.parse(await req.json()); await exigirEm('processo', d.processo_id, 'editar'); return criar(d); });
