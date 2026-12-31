import { exigirEm, meuAcesso } from '@/lib/server/sessao';
import { z } from 'zod';
import { responder } from '@/lib/server/http';
import { excluirProcesso } from '@/lib/server/exclusao';
import { atualizar, obter } from '@/lib/server/processos';

type Ctx = { params: Promise<{ id: string }> };
const Patch = z.object({ nome: z.string().trim().min(1).max(200).optional(), area_id: z.string().uuid().optional(), descricao: z.string().max(60000).optional() });

export const dynamic = 'force-dynamic';
export const GET = (_: Request, { params }: Ctx) => responder(async () => {
  const { id } = await params;
  const [a, p] = await Promise.all([meuAcesso(), obter(id)]);
  // Só os POPs e as gravações que a pessoa vê (um POP pode ter acesso restrito, decisão 179).
  const pops = p.pops.filter((o) => a.visivel('pop', o.id as string));
  const gravacoes = p.gravacoes.filter((g) => ((g as { pop_id?: string | null }).pop_id ? a.visivel('pop', (g as { pop_id?: string }).pop_id) : a.pode('processo', id, 'ver')));
  if (a.pode('processo', id, 'ver')) return { ...p, pops, gravacoes };
  // Sem ver o processo (sem papel nele, ou só com o de Leitor da biblioteca), mas com algo dentro dele (um POP, as regras):
  // a descrição e o fluxograma, para ter contexto.
  return { ...p, pops, gravacoes, referenciado_em: [], versoes: [], conexoes: null };
});
export const PATCH = (req: Request, { params }: Ctx) => responder(async () => {
  const { id } = await params;
  const d = Patch.parse(await req.json());
  // Mudar de área é mover: precisa poder organizar na origem e no destino.
  if (d.area_id) { await exigirEm('processo', id, 'organizar'); await exigirEm('area', d.area_id, 'organizar'); }
  return atualizar(id, d);
});
/** Só processo arquivado; apaga tudo o que está dentro. */
export const DELETE = (_: Request, { params }: Ctx) => responder(async () => excluirProcesso((await params).id));
