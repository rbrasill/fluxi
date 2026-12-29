import { indice } from '@/lib/server/biblioteca';
import { responder } from '@/lib/server/http';
import { meuAcesso } from '@/lib/server/sessao';

// O índice da busca da Biblioteca: os textos publicados do que a pessoa consulta, na organização de `?org=`.
export const dynamic = 'force-dynamic';

export const GET = (req: Request) => responder(async () => indice(await meuAcesso(), { org: new URL(req.url).searchParams.get('org') }));
