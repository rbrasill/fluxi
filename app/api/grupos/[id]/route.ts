import { GrupoAlteracaoSchema, alterarGrupo, excluirGrupo } from '@/lib/server/gestao-de-acessos';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Muda o nome, a descrição ou quem faz parte do grupo: só administradores. */
export const PATCH = (req: Request, { params }: Ctx) =>
  responder(async () => { const quem = await exigirAdmin(); return alterarGrupo((await params).id, GrupoAlteracaoSchema.parse(await req.json()), quem); });
export const DELETE = (_: Request, { params }: Ctx) => responder(async () => { const quem = await exigirAdmin(); return excluirGrupo((await params).id, quem); });
