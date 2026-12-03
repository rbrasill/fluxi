import { meuAcesso } from '@/lib/server/sessao';
import { z } from 'zod';
import { atualizar, excluir, obter } from '@/lib/server/areas';
import { responder } from '@/lib/server/http';

type Ctx = { params: Promise<{ id: string }> };
const Patch = z.object({ nome: z.string().trim().min(1).max(120).optional(), descricao: z.string().trim().max(2000).optional() });

export const dynamic = 'force-dynamic';
export const GET = (_: Request, { params }: Ctx) => responder(async () => {
  const [a, area] = await Promise.all([meuAcesso(), obter((await params).id)]);
  return { ...area, processos: area.processos.filter((p) => a.pode('processo', p.id as string, 'ver')) };
});
export const PATCH = (req: Request, { params }: Ctx) => responder(async () => atualizar((await params).id, Patch.parse(await req.json())));
export const DELETE = (_: Request, { params }: Ctx) => responder(async () => excluir((await params).id));
