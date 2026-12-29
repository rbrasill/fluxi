import { responder } from '@/lib/server/http';
import { visaoGeral } from '@/lib/server/quem-acessa';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Pessoas por áreas de uma organização (decisão 334): só administradores. Sem `org` válida, a primeira por nome. */
export const GET = (req: Request) => responder(async () => { await exigirAdmin(); return visaoGeral(new URL(req.url).searchParams.get('org')); });
