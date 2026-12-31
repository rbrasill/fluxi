import { catalogo } from '@/lib/server/biblioteca';
import { responder } from '@/lib/server/http';
import { meuAcesso } from '@/lib/server/sessao';

// O catálogo da Biblioteca (decisão 323): o que a pessoa logada pode consultar. `?org=` e `?area=` escolhem a organização.
export const dynamic = 'force-dynamic';

export const GET = (req: Request) => responder(async () => {
  const q = new URL(req.url).searchParams;
  return catalogo(await meuAcesso(), { org: q.get('org'), area: q.get('area') });
});
