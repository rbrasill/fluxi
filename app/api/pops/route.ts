import { z } from 'zod';
import { responder } from '@/lib/server/http';
import { criar, listar } from '@/lib/server/pops';
import { exigirEm, meuAcesso, pessoaLogada } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';
const Novo = z.object({ nome: z.string().trim().max(200).optional(), processo_id: z.string().uuid().optional() });

export const GET = (req: Request) => responder(async () => {
  const a = await meuAcesso();
  const lista = await listar(new URL(req.url).searchParams.get('arquivados') === '1') as unknown as { processo_id: string | null }[];
  return lista.filter((p) => a.pode('processo', p.processo_id, 'ver'));
});
/** "Elaborado por" sai de quem está logado (decisão 137). */
export const POST = (req: Request) => responder(async () => { const dados = Novo.parse(await req.json()); await exigirEm('processo', dados.processo_id, 'editar'); const pessoa = await pessoaLogada(); return criar(dados, pessoa?.nome ?? '', pessoa?.id ?? null); });
