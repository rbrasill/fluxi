import { z } from 'zod';
import { responder } from '@/lib/server/http';
import { criar, listar } from '@/lib/server/processos';
import { exigirEm, meuAcesso, pessoaLogada } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';
const Novo = z.object({ nome: z.string().trim().min(1).max(200), area_id: z.string({ error: 'Escolha a área do processo.' }).uuid({ error: 'Escolha a área do processo.' }), descricao: z.string().trim().max(5000).optional() });

export const GET = (req: Request) => responder(async () => {
  const a = await meuAcesso();
  // `pode_criar`: a pessoa pode criar POPs neste processo (destino de mover e copiar POP, decisão 230).
  return (await listar(new URL(req.url).searchParams.get('arquivados') === '1')).filter((p) => a.visivel('processo', p.id as string)).map((p) => ({ ...p, pode_criar: a.pode('processo', p.id as string, 'criar') }));
});
/** Quem cria fica guardado (decisão 149): a prévia antes de publicar só abre para essa pessoa. */
export const POST = (req: Request) => responder(async () => { const d = Novo.parse(await req.json()); await exigirEm('area', d.area_id, 'organizar'); return criar(d, (await pessoaLogada())?.id ?? null); });
