import { z } from 'zod';
import { comCotacoes, entrevistasExcluidas } from '@/lib/server/custos';
import { painel } from '@/lib/server/entrevistas';
import { ErroApi, responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/**
 * Painel da Maia (decisão 52): como ela está configurada e as entrevistas com tempos, métricas, custos e o que cada
 * uma produziu, com a cotação do dólar do dia de cada uma (decisões 264 e 266). Com `?entrevista=`, só os números
 * daquela entrevista, para o painel dela. As entrevistas excluídas vêm à parte, só com o tempo e o custo, para os
 * totais não perderem o que já foi gasto (decisão 274). Só administradores.
 */
export const GET = (req: Request) =>
  responder(async () => {
    await exigirAdmin();
    const pedida = new URL(req.url).searchParams.get('entrevista');
    const id = pedida === null ? undefined : z.string().uuid().parse(pedida);
    const p = await painel(id);
    // As datas vêm da linha do banco, que o painel repassa sem tipar.
    type ComDatas = (typeof p.entrevistas)[number] & { criado_em: string; encerrado_em: string | null; iniciada_em: string | null };
    if (!id) {
      // As entrevistas excluídas continuam nos custos (decisão 274), cada uma pela cotação do dia dela.
      const excluidas = await entrevistasExcluidas();
      const c = await comCotacoes([...(p.entrevistas as unknown as ComDatas[]), ...excluidas]);
      const n = p.entrevistas.length;
      return { configuracao: p.configuracao, entrevistas: c.entrevistas.slice(0, n), excluidas: c.entrevistas.slice(n), cotacao: c.cotacao };
    }
    const c = await comCotacoes(p.entrevistas as unknown as ComDatas[]);
    if (!c.entrevistas.length) throw new ErroApi(404, 'Entrevista não encontrada');
    return { entrevista: c.entrevistas[0], cotacao: c.cotacao };
  });
