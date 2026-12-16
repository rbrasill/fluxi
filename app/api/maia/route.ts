import { comCotacoes } from '@/lib/server/custos';
import { painel } from '@/lib/server/entrevistas';
import { responder } from '@/lib/server/http';
import { exigirAdmin } from '@/lib/server/sessao';

export const dynamic = 'force-dynamic';

/**
 * Painel da Maia (decisão 52): como ela está configurada e as entrevistas com tempos, métricas e custos, com a
 * cotação do dólar do dia de cada uma (decisão 264). Só administradores.
 */
export const GET = () =>
  responder(async () => {
    await exigirAdmin();
    const p = await painel();
    // As datas vêm da linha do banco, que o painel repassa sem tipar.
    type ComDatas = (typeof p.entrevistas)[number] & { criado_em: string; encerrado_em: string | null; iniciada_em: string | null };
    return { configuracao: p.configuracao, ...(await comCotacoes(p.entrevistas as unknown as ComDatas[])) };
  });
