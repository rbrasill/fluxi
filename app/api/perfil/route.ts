import { responder } from '@/lib/server/http';
import { PerfilAlteracaoSchema, alterar, obter } from '@/lib/server/perfil';
import { meuAcesso } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Meu perfil (decisão 84): cada pessoa vê e muda só o próprio. */
export const GET = () => responder(async () => { const a = await meuAcesso(); return obter(a.pessoa, (id) => a.visivel('area', id)); });
export const PATCH = (req: Request) =>
  responder(async () => { const a = await meuAcesso(); return alterar(a.pessoa, PerfilAlteracaoSchema.parse(await req.json()), (id) => a.visivel('area', id)); });
