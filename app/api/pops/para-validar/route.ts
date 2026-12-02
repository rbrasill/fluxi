import { responder } from '@/lib/server/http';
import { paraValidar } from '@/lib/server/responsavel';
import { pessoaLogada } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/** Os POPs que a pessoa logada tem para validar: foi escolhida e ainda não validou (decisão 177). */
export const GET = () => responder(async () => paraValidar(await pessoaLogada()));
