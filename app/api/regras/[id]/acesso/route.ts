import { responder } from '@/lib/server/http';
import { AcessoDaRegraSchema, acessoDaRegra, definirAcessoDaRegra } from '@/lib/server/regras';
import { pessoaNasRegras } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Quem vê a regra (decisão 190): a lista dela e quem dá para adicionar. Só quem gerencia os acessos do processo. */
export const GET = (_: Request, { params }: Ctx) => responder(async () => { const { id } = await params; return acessoDaRegra(id, await pessoaNasRegras('regra', id)); });

/** Fecha ou abre o cadeado da regra e troca a lista de quem a vê. */
export const PUT = (req: Request, { params }: Ctx) =>
  responder(async () => { const { id } = await params; return definirAcessoDaRegra(id, AcessoDaRegraSchema.parse(await req.json()), await pessoaNasRegras('regra', id)); });
