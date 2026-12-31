import { meuAcesso } from '@/lib/server/sessao';
import { z } from 'zod';
import { responder } from '@/lib/server/http';
import { criar, listar } from '@/lib/server/organizacoes';

export const dynamic = 'force-dynamic';
const Nova = z.object({ nome: z.string().trim().min(1).max(160) });

// Só as organizações em que a pessoa vê alguma coisa (decisão 178).
export const GET = () => responder(async () => { const a = await meuAcesso(); return (await listar()).filter((o) => a.visivel('organizacao', o.id as string)); });
export const POST = (req: Request) => responder(async () => criar(Nova.parse(await req.json())));
