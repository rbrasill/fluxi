import 'server-only';
import { lerEtapas, nomesNasEtapas, paraPublicar, semLacunas, type EtapaDoProcesso, type EtapasGuardadas } from '@/lib/processo/etapas';
import { ErroApi } from './http';
import { TENANT_PADRAO, supabase } from './supabase';

// Onde ficam as etapas do processo (decisão 299): a coluna `processos.etapas`, da migração 0049. Antes dela, a seção não
// aparece e nada mais muda. Quem gera as etapas com a Maia é `gerar-etapas.ts`.

let coluna: { tem: boolean; em: number } | null = null;
/** O banco já tem a coluna? A resposta "não" vale por um minuto: aplicada a migração, a seção aparece sem novo deploy. */
export async function temEtapas() {
  if (coluna && (coluna.tem || Date.now() - coluna.em < 60_000)) return coluna.tem;
  const { error } = await supabase().from('processos').select('etapas').limit(1);
  if (error && !['42703', 'PGRST204'].includes((error as { code?: string }).code ?? '')) throw error;
  coluna = { tem: !error, em: Date.now() };
  return coluna.tem;
}

/** As etapas de um processo. `disponivel` falso: falta a migração. `vazia`: a coluna está sem nada (nunca houve etapas). */
export async function doProcesso(id: string): Promise<{ disponivel: boolean; guardadas: EtapasGuardadas | null; vazia: boolean }> {
  if (!(await temEtapas())) return { disponivel: false, guardadas: null, vazia: true };
  const { data, error } = await supabase().from('processos').select('etapas').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  const bruto = (data as { etapas?: unknown } | null)?.etapas ?? null;
  return { disponivel: true, guardadas: lerEtapas(bruto), vazia: bruto === null };
}
/** Como vão para a página pública, a versão e o PDF. */
export const paraPublicacao = async (id: string) => paraPublicar((await doProcesso(id)).guardadas?.etapas);

/** O que o PDF das etapas precisa, como está agora na página do processo: uma consulta só, sem o resto da prévia. */
export async function paraPdf(id: string) {
  if (!(await temEtapas())) throw new ErroApi(409, 'Este processo ainda não tem etapas para baixar.');
  const { data, error } = await supabase().from('processos').select('nome, descricao, etapas, area:areas(nome, organizacao:organizacoes(nome))').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Processo não encontrado');
  const area = data.area as unknown as { nome: string; organizacao: { nome: string } | null } | null;
  return {
    nome: data.nome as string, descricao: (data.descricao as string | null) ?? '', etapas: paraPublicar(lerEtapas(data.etapas)?.etapas),
    onde: { organizacao: area?.organizacao?.nome ?? null, area: area?.nome ?? null },
  };
}

/** Os nomes das pessoas cadastradas, para conferir que nenhum ficou nas etapas. */
export async function nomesCadastrados() {
  // O banco devolve no máximo 1.000 linhas por consulta: lê em páginas, para nenhuma pessoa ficar fora da conferência.
  const nomes: string[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase().from('pessoas').select('nome').eq('tenant_id', TENANT_PADRAO).order('id').range(de, de + 999);
    if (error) throw error;
    nomes.push(...((data ?? []) as { nome: string | null }[]).map((p) => p.nome ?? '').filter(Boolean));
    if ((data ?? []).length < 1000) return nomes;
  }
}

/**
 * Grava as etapas do processo. `antes` é a gravação que a tela tinha aberto: se outra pessoa salvou depois, o pedido é
 * recusado. Nome de pessoa não entra: a gravação para e avisa, e a pessoa pode manter (`com_nomes`) quando a palavra não
 * é o nome de ninguém.
 */
export async function salvar(id: string, p: { etapas: EtapaDoProcesso[]; antes: string | null; com_nomes?: boolean }): Promise<EtapasGuardadas> {
  const atual = await doProcesso(id);
  if (!atual.disponivel) throw new ErroApi(409, 'As etapas do processo ainda não estão disponíveis: falta aplicar a migração 0049 no banco.');
  if ((atual.guardadas?.salvo_em ?? null) !== p.antes) throw new ErroApi(409, 'As etapas mudaram desde que você abriu a página. Atualize a página e tente de novo.', 'etapas_mudaram');
  if (!p.com_nomes) {
    // Só o que muda nesta gravação: um texto que já foi aceito antes não pergunta de novo a cada edição.
    const pessoas = await nomesCadastrados();
    const antes = new Set(nomesNasEtapas(atual.guardadas?.etapas ?? [], pessoas));
    const nomes = nomesNasEtapas(p.etapas, pessoas).filter((n) => !antes.has(n));
    if (nomes.length) throw new ErroApi(409, `O texto cita ${nomes.join(', ')}. As etapas usam o cargo ou a equipe, sem nome de pessoa.`, 'nome_de_pessoa');
  }
  const agora = new Date().toISOString();
  // A lacuna de uma divergência (`{{A}}`) só existe na proposta da Maia: se alguma chegar até aqui, não é gravada.
  const limpar = <T extends { texto: string }>(x: T): T => ({ ...x, texto: semLacunas(x.texto) });
  const etapas: EtapasGuardadas = { etapas: p.etapas.map((e) => ({ ...limpar(e), subetapas: e.subetapas.map(limpar) })), salvo_em: agora };
  // A gravação só acontece se as etapas ainda forem as que foram lidas acima: se duas pessoas salvarem no mesmo instante,
  // a segunda é recusada em vez de apagar o que a primeira fez.
  let gravar = supabase().from('processos').update({ etapas, atualizado_em: agora }).eq('tenant_id', TENANT_PADRAO).eq('id', id);
  if (atual.guardadas) gravar = gravar.eq('etapas->>salvo_em', atual.guardadas.salvo_em);
  else if (atual.vazia) gravar = gravar.is('etapas', null);
  const { data, error } = await gravar.select('id').maybeSingle();
  if (error) throw error;
  if (!data) {
    const existe = await supabase().from('processos').select('id').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
    if (existe.error) throw existe.error;
    if (!existe.data) throw new ErroApi(404, 'Processo não encontrado');
    throw new ErroApi(409, 'As etapas mudaram desde que você abriu a página. Atualize a página e tente de novo.', 'etapas_mudaram');
  }
  return etapas;
}
