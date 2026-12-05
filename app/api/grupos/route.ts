import { GrupoNovoSchema, criarGrupo, listarGrupos } from '@/lib/server/gestao-de-acessos';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Os grupos de pessoas do controle de acesso (decisão 178): só administradores. */
export const GET = () => responder(async () => { await exigirAdmin(); return listarGrupos(); });
export const POST = (req: Request) => responder(async () => { const quem = await exigirAdmin(); return criarGrupo(GrupoNovoSchema.parse(await req.json()), quem); });
