import { exigirEm, meuAcesso, pessoaLogada } from '@/lib/server/sessao';
import { z } from 'zod';
import { ConteudoPopSchema, PosicaoSchema } from '@/lib/pop/schema';
import { responder } from '@/lib/server/http';
import { excluirPop } from '@/lib/server/exclusao';
import { atualizar, conferirTelasDoConteudo, obter } from '@/lib/server/pops';

type Ctx = { params: Promise<{ id: string }> };
const Patch = z.object({
  nome: z.string().trim().min(1).max(200).optional(),
  identificacao: z.string().trim().max(40).optional(),
  conteudo: ConteudoPopSchema.optional(),
  posicao: PosicaoSchema.nullable().optional(),
  processo_id: z.string().uuid().nullable().optional(),
});

export const dynamic = 'force-dynamic';
export const GET = (_: Request, { params }: Ctx) => responder(async () => obter((await params).id));
export const PATCH = (req: Request, { params }: Ctx) => responder(async () => {
  const { id } = await params;
  const d = Patch.parse(await req.json());
  // Trocar de processo é mover: organizar na origem e editar no destino (fora de um processo, só administradores).
  if (d.processo_id !== undefined) { await exigirEm('pop', id, 'organizar'); await exigirEm('processo', d.processo_id, 'editar'); }
  if (d.conteudo) { const acesso = await meuAcesso(); await conferirTelasDoConteudo(id, d.conteudo, (g) => acesso.permite('gravacao', g, 'ver')); }
  return atualizar(id, d, (await pessoaLogada())?.id ?? null);
});
/** Só POP arquivado; as gravações dele vão junto. */
export const DELETE = (_: Request, { params }: Ctx) => responder(async () => excluirPop((await params).id));
