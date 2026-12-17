import { createHash, timingSafeEqual } from 'node:crypto';
import { guardarCotacoesDoDolar } from '@/lib/server/custos';
import { ErroApi, responderPublico } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

/** Compara sem revelar pelo tempo quanto do segredo bateu (os dois lados viram um resumo do mesmo tamanho). */
const igual = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/**
 * A rotina diária da cotação do dólar (decisão 268), chamada pelo agendamento da Vercel (vercel.json). Não usa
 * login: a Vercel manda o segredo CRON_SECRET no cabeçalho Authorization, e sem ele a rotina não roda.
 */
export const GET = (req: Request) =>
  responderPublico(async () => {
    const segredo = process.env.CRON_SECRET;
    if (!segredo) throw new ErroApi(503, 'A rotina não está configurada (falta CRON_SECRET).');
    if (!igual(req.headers.get('authorization') ?? '', `Bearer ${segredo}`)) throw new ErroApi(401, 'Não autorizado.');
    return guardarCotacoesDoDolar();
  }, { semCache: true });
