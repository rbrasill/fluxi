import { daPessoa } from '@/lib/server/gestao-de-acessos';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

type Ctx = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

/** Por que a pessoa tem acesso (decisão 179): tudo o que dá acesso a ela e de onde vem. Só administradores. */
export const GET = (_: Request, { params }: Ctx) => responder(async () => { await exigirAdmin(); return daPessoa((await params).id); });
