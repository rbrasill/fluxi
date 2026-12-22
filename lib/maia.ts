// Cliente do Painel da Maia (decisão 52): só administradores. Custos, tempos e métricas das entrevistas e
// a configuração da Maia, para acompanhar o uso sem mostrar nada disso a quem é entrevistado.
import { ZERO, emDinheiro, somar, type Dinheiro } from './dinheiro';
import { PRECO_VOZ_USD_MIN, RITMOS, type Conducao, type Finalidade, type Ligacao, type StatusEntrevista } from './entrevista/topicos';
import { ErroCliente } from './fluxogramas';

export type ConfiguracaoMaia = {
  nome: string; /** A voz está configurada neste ambiente. */ ativa?: boolean; apresentacao: string; modelo_voz: string; voz: string; /** O modelo de voz aceita o ritmo da conversa (decisão 289). */ aceita_ritmo?: boolean; preco_voz_usd_min: number;
  modelo_consulta: string; modelo_supervisor: string; modelo_acompanhamento?: string | null; modelo_analise: string; frase_final: string; frase_pausa: string;
  sessao_min: number; inatividade_min: number; max_consultas: number;
  /** As finalidades da entrevista (decisão 89), com os assuntos que a Maia cobre em cada uma; `ligada`: já disponível neste ambiente. */
  finalidades: { id: Finalidade; rotulo: string; resumo: string; topicos: string[]; ligada: boolean }[];
};
export type EntrevistaPainel = {
  finalidade: Finalidade;
  id: string; tema: string; status: StatusEntrevista; em_ligacao: boolean; arquivada: boolean; entrevistado: string | null; processo: string | null; criado_em: string; encerrado_em: string | null;
  falas: number; duracao_s: number; sessoes: number; pausas: number; consultas: number; reacao_mediana_ms: number | null; conexao_ms: number | null;
  custo_voz_usd: number; custo_consultas_usd: number; custo_analise_usd: number; custo_total_usd: number; erros: number;
  /** O dia em que o custo conta (quando a entrevista terminou) e a cotação do dólar desse dia; nula sem cotação (decisão 264). */
  dia: string; cotacao: number | null;
  // O que a conversa produziu e como correu (decisão 266).
  entrevistado_id: string | null; processo_id: string | null;
  /** Etapas do mapeamento e perguntas que ficaram em aberto. */
  etapas: number; pendencias: number;
  /** As regras que saíram da conversa, pela situação de hoje. */
  regras: { total: number; confirmadas: number; descartadas: number; em_revisao: number };
  /** A pessoa voltou para completar a entrevista. */
  voltou: boolean;
  /** Respostas da Maia medidas e quantas demoraram mais de 2 segundos. */
  respostas: number; respostas_lentas: number;
  /** Como a Maia conduziu a conversa (decisão 267); nula nas entrevistas analisadas antes disso. */
  conducao: Conducao | null;
  /** Cada ligação da entrevista, com o ritmo dela (decisão 290); vazia nas anteriores à escolha do ritmo. */
  ligacoes: Ligacao[];
};
/** Uma entrevista excluída (decisão 274): a conversa saiu, mas o tempo e o custo continuam nos totais. */
export type EntrevistaExcluida = {
  id: string; processo_id: string | null; criado_em: string; duracao_s: number; consultas: number;
  custo_voz_usd: number; custo_analise_usd: number; custo_consultas_usd: number; custo_total_usd: number;
  dia: string; cotacao: number | null;
};
export type CotacaoDoDolar = { hoje: { dia: string; brl: number } | null; indisponivel: boolean };
export type PainelMaia = { configuracao: ConfiguracaoMaia; entrevistas: EntrevistaPainel[]; excluidas?: EntrevistaExcluida[]; cotacao: CotacaoDoDolar };

export async function obterPainelDaMaia(): Promise<PainelMaia> {
  const r = await fetch('/api/maia');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as PainelMaia;
}

/** Os números de uma entrevista só (custos, resultado e cotação do dia), para o painel dela. */
export async function obterEntrevistaDoPainel(id: string): Promise<{ entrevista: EntrevistaPainel; cotacao: CotacaoDoDolar }> {
  const r = await fetch(`/api/maia?entrevista=${id}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j;
}

/**
 * Os três ritmos lado a lado (decisão 290). Quem trocou de ritmo ao pausar conta nos dois, em cada um só com o tempo
 * daquela parte. O custo da espera é o tempo até a Maia responder, pelo preço do minuto de voz: compara os ritmos sem
 * depender do tamanho do processo.
 */
export function comparacaoDosRitmos(lista: Pick<EntrevistaPainel, 'ligacoes' | 'cotacao'>[]) {
  return RITMOS.map(({ id, nome }) => {
    const t = { id, nome, entrevistas: 0, duracao_s: 0, respostas: 0, espera_ms: 0, sobreposicoes: 0, voz: ZERO as Dinheiro, espera: ZERO as Dinheiro };
    for (const x of lista) {
      const ligacoes = x.ligacoes.filter((l) => l.ritmo === id && l.duracao_s > 0);
      if (!ligacoes.length) continue;
      t.entrevistas++;
      for (const l of ligacoes) {
        t.duracao_s += l.duracao_s;
        t.respostas += l.respostas;
        t.espera_ms += l.espera_ms;
        t.sobreposicoes += l.sobreposicoes;
        t.voz = somar(t.voz, emDinheiro((l.duracao_s / 60) * PRECO_VOZ_USD_MIN, x.cotacao));
        t.espera = somar(t.espera, emDinheiro((l.espera_ms / 60_000) * PRECO_VOZ_USD_MIN, x.cotacao));
      }
    }
    return t;
  });
}

// "claude-opus-5-6" vira "Claude Opus 5.6"; "gpt-live-1.2", "GPT Live 1.2".
export const nomeDoModelo = (id: string) => {
  const partes = id.split('-');
  const numeros = partes.filter((p) => /^[\d.]+$/.test(p)).join('.');
  const nomes = partes.filter((p) => !/^[\d.]+$/.test(p)).map((p) => (p === 'gpt' ? 'GPT' : p.charAt(0).toUpperCase() + p.slice(1)));
  return [...nomes, numeros].filter(Boolean).join(' ');
};
