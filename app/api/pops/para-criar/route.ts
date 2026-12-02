import { responder } from '@/lib/server/http';
import { paraCriar } from '@/lib/server/responsavel';
import { pessoaLogada } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Os POPs que a pessoa logada tem para criar: é a responsável e eles ainda não foram publicados (decisão 175). */
export const GET = () => responder(async () => paraCriar(await pessoaLogada()));
