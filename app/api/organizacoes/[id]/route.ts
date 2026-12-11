import { meuAcesso } from '@/lib/server/sessao';
import { z } from 'zod';
import { responder } from '@/lib/server/http';
import { atualizar, excluir, obter } from '@/lib/server/organizacoes';

type Ctx = { params: Promise<{ id: string }> };
const Patch = z.object({ nome: z.string().trim().min(1).max(160).optional() });

export const dynamic = 'force-dynamic';
export const GET = (_: Request, { params }: Ctx) => responder(async () => {
  const [a, o] = await Promise.all([meuAcesso(), obter((await params).id)]);
  return { ...o, areas: o.areas.filter((x) => a.visivel('area', x.id as string)) };
});
export const PATCH = (req: Request, { params }: Ctx) => responder(async () => atualizar((await params).id, Patch.parse(await req.json())));
export const DELETE = (_: Request, { params }: Ctx) => responder(async () => excluir((await params).id));
