import { ErroCliente } from './fluxogramas';

// Custos da Maia por organização, área e processo (decisão 257). Só administradores.

export type NivelDeCusto = 'organizacao' | 'area' | 'processo';
export type RecursoDeCusto = 'entrevistas' | 'fluxograma' | 'texto' | 'ordem' | 'etapas' | 'transcricao' | 'outros';
/** Em dólar (o que os serviços cobram) e em reais, pela cotação do dia de cada uso; `brl` é null sem cotação. */
export type Valor = { usd: number; brl: number | null };

export type CustosDaMaia = {
  nivel: NivelDeCusto; id: string; nome: string;
  periodo: { de: string | null; ate: string | null };
  total: Valor;
  recursos: (Valor & { recurso: RecursoDeCusto; usos: number; partes?: { voz: Valor; analise: Valor; apoio: Valor } })[];
  /** O nível abaixo, do maior custo para o menor: as áreas da organização ou os processos da área. */
  filhos: (Valor & { id: string; nome: string })[];
  /** Na organização: usos que não pertencem a um processo (o texto do perfil, um fluxograma avulso). */
  sem_processo: Valor | null;
  cotacao: { hoje: { dia: string; brl: number } | null; indisponivel: boolean };
  /** O banco já registra os usos além das entrevistas (migração 0047). */
  registro: boolean;
};

export const NOME_DO_RECURSO: Record<RecursoDeCusto, string> = {
  entrevistas: 'Entrevistas',
  fluxograma: 'Fluxogramas',
  texto: 'Revisão de textos',
  ordem: 'Ordem dos passos',
  etapas: 'Etapas do processo',
  transcricao: 'Transcrição de áudio',
  outros: 'Outros',
};

async function api<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}

export const obterCustos = (nivel: NivelDeCusto, id: string, periodo: { de?: string; ate?: string } = {}) =>
  api<CustosDaMaia>(`/api/custos?nivel=${nivel}&id=${id}${periodo.de ? `&de=${periodo.de}` : ''}${periodo.ate ? `&ate=${periodo.ate}` : ''}`);
