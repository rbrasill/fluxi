import 'server-only';
import { PRECO_VOZ_USD_MIN, type Metricas } from '@/lib/entrevista/topicos';
import type { CustosDaMaia, NivelDeCusto, RecursoDeCusto, Valor } from '@/lib/custos';
import { ErroApi } from './http';
import { TENANT_PADRAO, supabase } from './supabase';

// Custos da Maia por organização, área e processo (decisão 257).
// - As entrevistas guardam o próprio custo nas métricas (voz, análise, consultas e supervisão): o painel lê de lá.
// - Os outros usos (fluxograma, revisão de texto, ordem dos passos, transcrição de áudio) gravam uma linha em
//   `uso_da_maia` (migração 0047) na hora em que acontecem.
// - Tudo é calculado em dólar, pela tabela de preços de cada serviço, e convertido para reais pela cotação de
//   do dia de cada uso: a PTAX de venda do Banco Central (decisão 269), lida pela api.frankfurter.dev. É uma
//   estimativa: a fatura do cartão usa a cotação dele.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FUSO = 'America/Sao_Paulo';
/** O dia (AAAA-MM-DD) de um instante, no fuso de Brasília. */
export const diaDe = (quando: string | Date) => new Date(quando).toLocaleDateString('en-CA', { timeZone: FUSO });

// --- Preços dos serviços que não são da Anthropic (os do Claude ficam em entrevistas.ts) ---

/** GPT-6 Luna (OpenAI, página oficial em 16/12/2026) e os modelos de reserva da Groq (tabela de 01/12/2026), em US$ por milhão de tokens. */
const PRECOS_TEXTO_USD_MTOK: Record<string, { entrada: number; saida: number }> = {
  'gpt-6-luna': { entrada: 0.1, saida: 0.5 },
  'openai/gpt-oss-120b': { entrada: 0.33, saida: 0.71 },
  'openai/gpt-oss-20b': { entrada: 0.17, saida: 0.36 },
};
export const custoDoTexto = (modelo: string, entrada: number, saida: number) => {
  const p = PRECOS_TEXTO_USD_MTOK[modelo] ?? PRECOS_TEXTO_USD_MTOK['gpt-6-luna'];
  return (entrada * p.entrada + saida * p.saida) / 1_000_000;
};
/** AssemblyAI: Universal-3.5 Pro (US$ 0,21 por hora de áudio) com identificação de falantes (US$ 0,02 por hora). */
export const PRECO_TRANSCRICAO_USD_HORA = 0.23;
export const custoDaTranscricao = (segundos: number) => (Math.max(0, segundos) / 3600) * PRECO_TRANSCRICAO_USD_HORA;

// --- Registro dos usos ---

let temRegistro = false;
let registroConferidoEm = 0;
/** Verdadeiro quando o banco já tem o registro de usos e as cotações (migração 0047). */
export async function bancoTemCustos() {
  if (temRegistro) return true;
  if (Date.now() - registroConferidoEm < 60_000) return false;
  registroConferidoEm = Date.now();
  try {
    const [a, b] = await Promise.all([supabase().from('uso_da_maia').select('id').limit(1), supabase().from('cotacoes_do_dolar').select('dia').limit(1)]);
    temRegistro = !a.error && !b.error;
  } catch {
    temRegistro = false;
  }
  return temRegistro;
}

export type Uso = {
  recurso: Exclude<RecursoDeCusto, 'entrevistas'>;
  processo_id?: string | null;
  provedor: string;
  modelo: string;
  custo_usd: number;
  entrada_tokens?: number;
  saida_tokens?: number;
  segundos?: number;
  /** Identificador do uso no serviço de origem: com ele, o mesmo uso não é gravado duas vezes. */
  origem_id?: string;
  pessoa_id?: string | null;
};

/**
 * Grava um uso da Maia para o painel de custos. Nunca derruba quem chamou: o custo é um registro de apoio, e a
 * sugestão ou o fluxograma que a pessoa pediu valem mais que ele.
 */
export async function registrarUso(u: Uso) {
  try {
    if (!(u.custo_usd > 0) || !(await bancoTemCustos())) return;
    const linha = {
      tenant_id: TENANT_PADRAO, processo_id: u.processo_id && UUID.test(u.processo_id) ? u.processo_id : null, recurso: u.recurso,
      provedor: u.provedor, modelo: u.modelo.slice(0, 120), entrada_tokens: Math.round(u.entrada_tokens ?? 0), saida_tokens: Math.round(u.saida_tokens ?? 0),
      segundos: u.segundos ?? null, custo_usd: Number(u.custo_usd.toFixed(6)), origem_id: u.origem_id ?? null, pessoa_id: u.pessoa_id ?? null,
    };
    let { error } = await supabase().from('uso_da_maia').insert(linha);
    // O processo informado não existe (mais): o custo entra sem processo, na organização.
    if (error?.code === '23503' && linha.processo_id) ({ error } = await supabase().from('uso_da_maia').insert({ ...linha, processo_id: null }));
    // 23505: este uso já estava gravado (a mesma transcrição consultada de novo).
    if (error && error.code !== '23505') console.warn('custos: o uso não foi gravado:', error.message);
  } catch (e) {
    console.warn('custos: o uso não foi gravado:', e instanceof Error ? e.message : e);
  }
}

// --- O custo das entrevistas excluídas (decisão 274) ---
// Excluir uma entrevista (sozinha ou junto com o processo) apaga a conversa, o áudio e o resultado, mas o que ela
// custou já foi gasto e não pode sumir dos painéis. Antes de a linha sair, cada parte do custo vira uma linha em
// `uso_da_maia`, com o dia da entrevista, o processo e a pessoa. Se o processo também sair, o custo continua na
// organização, como os outros usos (decisão 257).

/** Os recursos das linhas de uma entrevista excluída e a parte do custo que cada um representa. */
export const PARTES_DA_ENTREVISTA = {
  entrevista_voz: 'voz',
  entrevista_analise: 'analise',
  entrevista_consulta: 'apoio',
  entrevista_supervisao: 'apoio',
} as const;
type RecursoDaEntrevista = keyof typeof PARTES_DA_ENTREVISTA;
const RECURSOS_DA_ENTREVISTA = Object.keys(PARTES_DA_ENTREVISTA) as RecursoDaEntrevista[];
/** A entrevista de onde veio a linha: a origem é o id dela, ou "id#n" na n-ésima consulta. */
export const entrevistaDaOrigem = (origem: string | null) => (origem ?? '').split('#')[0];

export type EntrevistaQueSai = {
  id: string; processo_id: string | null; entrevistado_id: string | null; metricas: Metricas | null;
  criado_em: string; iniciada_em: string | null; encerrado_em: string | null;
};

/** As linhas que guardam o custo de uma entrevista; vazio quando ela não custou nada (convite que não começou). */
export function linhasDoCusto(e: EntrevistaQueSai, modeloVoz: string) {
  const m = e.metricas ?? {};
  const duracao = Math.max(0, m.duracao_s ?? 0);
  const consultas = m.consultas ?? [];
  const analise = m.analise;
  if (!duracao && !(analise?.custo_usd ?? 0) && !consultas.some((c) => (c.custo_usd ?? 0) > 0)) return [];
  const base = { tenant_id: TENANT_PADRAO, processo_id: e.processo_id, pessoa_id: e.entrevistado_id, criado_em: e.encerrado_em ?? e.iniciada_em ?? e.criado_em };
  const usd = (x: number) => Number(Math.max(0, x || 0).toFixed(6));
  return [
    // A voz é a linha de referência da entrevista: vai sempre, com a duração, mesmo que o custo seja zero.
    { ...base, recurso: 'entrevista_voz', provedor: 'openai', modelo: modeloVoz.slice(0, 120), entrada_tokens: 0, saida_tokens: 0, segundos: Number(duracao.toFixed(2)), custo_usd: usd((duracao / 60) * PRECO_VOZ_USD_MIN), origem_id: e.id },
    ...(analise ? [{ ...base, recurso: 'entrevista_analise', provedor: 'anthropic', modelo: (analise.modelo ?? '').slice(0, 120), entrada_tokens: Math.round(analise.entrada_tokens ?? 0), saida_tokens: Math.round(analise.saida_tokens ?? 0), segundos: null, custo_usd: usd(analise.custo_usd), origem_id: e.id }] : []),
    // Cada consulta da conversa é um uso: a conta das consultas e o custo da supervisão continuam os mesmos.
    ...consultas.map((c, i) => ({ ...base, recurso: c.supervisao || c.acompanhamento ? 'entrevista_supervisao' : 'entrevista_consulta', provedor: 'anthropic', modelo: '', entrada_tokens: 0, saida_tokens: 0, segundos: null, custo_usd: usd(c.custo_usd), origem_id: `${e.id}#${i}` })),
  ];
}

/**
 * Guarda o custo das entrevistas antes de elas serem excluídas. Se não conseguir, interrompe a exclusão: é melhor a
 * entrevista ficar do que o custo sumir. Pode ser chamada de novo (outra tentativa): o que já foi guardado não repete.
 */
export async function guardarCustoDasEntrevistas(entrevistas: EntrevistaQueSai[], modeloVoz: string) {
  const linhas = entrevistas.flatMap((e) => linhasDoCusto(e, modeloVoz));
  if (!linhas.length) return;
  const falhou = () => new ErroApi(503, 'Não foi possível guardar o custo da entrevista antes de excluir. Nada foi excluído. Tente de novo em instantes.');
  if (!(await bancoTemCustos())) throw falhou();
  const db = supabase();
  const ja = new Set<string>();
  for (const e of entrevistas) {
    const { data, error } = await db.from('uso_da_maia').select('recurso, origem_id').eq('tenant_id', TENANT_PADRAO).in('recurso', RECURSOS_DA_ENTREVISTA)
      .or(`origem_id.eq.${e.id},origem_id.like.${e.id}#*`).limit(5000);
    if (error) { console.warn('custos: não deu para conferir o custo já guardado:', error.message); throw falhou(); }
    for (const x of (data ?? []) as { recurso: string; origem_id: string }[]) ja.add(`${x.recurso}|${x.origem_id}`);
  }
  const novas = linhas.filter((l) => !ja.has(`${l.recurso}|${l.origem_id}`));
  for (let i = 0; i < novas.length; i += 500) {
    const { error } = await db.from('uso_da_maia').insert(novas.slice(i, i + 500));
    if (error) { console.warn('custos: o custo da entrevista não foi guardado:', error.message); throw falhou(); }
  }
}

export type EntrevistaExcluida = {
  id: string; processo_id: string | null; criado_em: string; duracao_s: number; consultas: number;
  custo_voz_usd: number; custo_analise_usd: number; custo_consultas_usd: number; custo_total_usd: number;
};

/** As entrevistas excluídas, montadas de novo a partir das linhas de custo, para o Painel da Maia. */
export async function entrevistasExcluidas(): Promise<EntrevistaExcluida[]> {
  if (!(await bancoTemCustos())) return [];
  type Linha = { recurso: RecursoDaEntrevista; origem_id: string; processo_id: string | null; segundos: number | string | null; custo_usd: number | string; criado_em: string };
  const linhas = await todas<Linha>((x, y) => supabase().from('uso_da_maia').select('recurso, origem_id, processo_id, segundos, custo_usd, criado_em')
    .eq('tenant_id', TENANT_PADRAO).in('recurso', RECURSOS_DA_ENTREVISTA).order('criado_em').range(x, y));
  const mapa = new Map<string, EntrevistaExcluida>();
  for (const l of linhas) {
    const id = entrevistaDaOrigem(l.origem_id);
    if (!id) continue;
    const e = mapa.get(id) ?? { id, processo_id: l.processo_id, criado_em: l.criado_em, duracao_s: 0, consultas: 0, custo_voz_usd: 0, custo_analise_usd: 0, custo_consultas_usd: 0, custo_total_usd: 0 };
    const usd = Number(l.custo_usd) || 0;
    if (l.recurso === 'entrevista_voz') { e.duracao_s += Number(l.segundos) || 0; e.custo_voz_usd += usd; e.criado_em = l.criado_em; }
    else if (l.recurso === 'entrevista_analise') e.custo_analise_usd += usd;
    else { e.custo_consultas_usd += usd; if (l.recurso === 'entrevista_consulta') e.consultas++; }
    e.custo_total_usd += usd;
    mapa.set(id, e);
  }
  // Se a exclusão falhou depois de guardar o custo, a entrevista ainda existe: ela já conta pelas métricas.
  const ids = [...mapa.keys()];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase().from('entrevistas').select('id').eq('tenant_id', TENANT_PADRAO).in('id', ids.slice(i, i + 200));
    if (error) throw error;
    for (const x of data ?? []) mapa.delete(x.id);
  }
  return [...mapa.values()];
}

// --- Cotação do dólar ---

const API_COTACAO = 'https://api.frankfurter.dev/v2';
type Cotacoes = { de: (dia: string) => number | null; hoje: { dia: string; brl: number } | null; indisponivel: boolean };
let memoria: { em: number; desde: string; mapa: Map<string, number> } | null = null;

async function buscarCotacoes(desde: string) {
  // Só a PTAX do Banco Central (decisão 269): sem o filtro, a API devolve a média de dezenas de bancos centrais,
  // que muda ao longo do dia e tem valor até no fim de semana.
  const r = await fetch(`${API_COTACAO}/rates?base=USD&quotes=BRL&providers=BCB&from=${desde}`, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (!r.ok) throw new Error(`cotação: ${r.status}`);
  const j = await r.json() as { date?: string; rate?: number }[];
  const mapa = new Map<string, number>();
  for (const x of Array.isArray(j) ? j : []) if (x.date && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && typeof x.rate === 'number' && x.rate > 0) mapa.set(x.date, x.rate);
  if (!mapa.size) throw new Error('cotação: resposta vazia');
  return mapa;
}

const diaAnterior = (dia: string, n = 1) => new Date(new Date(`${dia}T12:00:00Z`).getTime() - n * 86_400_000).toISOString().slice(0, 10);

/**
 * As cotações do dólar de `desde` até hoje. Os dias já encerrados ficam guardados no banco e não mudam mais; o de
 * hoje vem da API e só é guardado quando o dia termina. Dia sem cotação (a API não publicou) usa a do dia anterior
 * mais próximo. Se a API estiver fora do ar, vale o que estiver guardado.
 */
export async function cotacoesDesde(desde: string): Promise<Cotacoes> {
  const hoje = diaDe(new Date());
  if (desde > hoje) desde = hoje;
  const inicio = diaAnterior(desde, 7); // uma semana antes, para o primeiro dia nunca ficar sem cotação anterior
  let mapa = new Map<string, number>();
  let indisponivel = false;
  if (memoria && Date.now() - memoria.em < 30 * 60_000 && memoria.desde <= inicio) mapa = memoria.mapa;
  else {
    const guarda = await bancoTemCustos();
    if (guarda) {
      const { data } = await supabase().from('cotacoes_do_dolar').select('dia, brl').gte('dia', inicio).order('dia').limit(5000);
      for (const x of (data ?? []) as { dia: string; brl: number | string }[]) mapa.set(x.dia, Number(x.brl));
    }
    // Busca o que falta: do dia seguinte ao último guardado (ou do início) até hoje.
    const dias = [...mapa.keys()].sort();
    const primeiroGuardado = dias[0], ultimo = dias[dias.length - 1];
    const buscarDe = !ultimo || primeiroGuardado > inicio ? inicio : ultimo;
    try {
      const novas = await buscarCotacoes(buscarDe);
      const paraGuardar = cotacoesAGuardar(novas, new Set(mapa.keys()), hoje);
      for (const [dia, brl] of novas) if (!mapa.has(dia) || dia >= hoje) mapa.set(dia, brl);
      if (guarda && paraGuardar.length) {
        const { error } = await supabase().from('cotacoes_do_dolar').upsert(paraGuardar, { onConflict: 'dia', ignoreDuplicates: true });
        if (error) console.warn('custos: as cotações não foram guardadas:', error.message);
      }
      memoria = { em: Date.now(), desde: inicio, mapa };
    } catch (e) {
      console.warn('custos: a cotação do dólar não veio:', e instanceof Error ? e.message : e);
      indisponivel = true;
    }
  }
  const dias = [...mapa.keys()].sort();
  const de = (dia: string) => {
    if (!dias.length) return null;
    const exata = mapa.get(dia);
    if (exata) return exata;
    let anterior: string | undefined;
    for (const d of dias) { if (d <= dia) anterior = d; else break; }
    return mapa.get(anterior ?? dias[0]) ?? null;
  };
  const ultimoDia = dias[dias.length - 1];
  return { de, hoje: ultimoDia ? { dia: ultimoDia, brl: mapa.get(ultimoDia)! } : null, indisponivel };
}

// --- A rotina diária da cotação (decisão 268) ---

/** Quantos dias para trás a rotina olha quando o banco ainda não tem cotação nenhuma, ou está atrasado. */
const JANELA_DA_ROTINA = 60;

/**
 * As cotações a gravar: só as que a API publicou para dias já encerrados (antes de hoje) e que ainda não estão no
 * banco. Dia guardado não é regravado: o custo de uma entrevista não muda depois de fechado. Dia sem PTAX (fim de
 * semana, feriado) não é gravado: a tela usa a do dia anterior mais próximo (decisão 269).
 */
export function cotacoesAGuardar(novas: Map<string, number>, guardadas: Set<string>, hoje: string) {
  return [...novas].filter(([dia, brl]) => dia < hoje && !guardadas.has(dia) && brl > 0).sort(([a], [b]) => (a < b ? -1 : 1)).map(([dia, brl]) => ({ dia, brl }));
}

/**
 * A rotina diária (decisão 268): busca na API as cotações dos últimos dias e grava as dos dias encerrados que
 * faltam. Assim o histórico fica completo mesmo sem ninguém abrir os painéis. Devolve o que gravou.
 */
export async function guardarCotacoesDoDolar() {
  if (!(await bancoTemCustos())) throw new ErroApi(503, 'O banco ainda não tem a tabela de cotações (migração 0047).');
  const hoje = diaDe(new Date());
  const desde = diaAnterior(hoje, JANELA_DA_ROTINA);
  const { data, error } = await supabase().from('cotacoes_do_dolar').select('dia').gte('dia', desde).limit(1000);
  if (error) throw new Error(error.message);
  const guardadas = new Set(((data ?? []) as { dia: string }[]).map((x) => x.dia));
  const novas = await buscarCotacoes(desde);
  const gravar = cotacoesAGuardar(novas, guardadas, hoje);
  if (gravar.length) {
    const { error: e2 } = await supabase().from('cotacoes_do_dolar').upsert(gravar, { onConflict: 'dia', ignoreDuplicates: true });
    if (e2) throw new Error(e2.message);
  }
  memoria = null; // a próxima tela relê do banco
  const ultima = [...novas.keys()].sort().pop() ?? null;
  return { gravadas: gravar.map((x) => x.dia), ultima_publicada: ultima ? { dia: ultima, brl: novas.get(ultima)! } : null };
}

// --- A cotação nas entrevistas (decisão 264) ---

/** O dia em que o custo de uma entrevista conta: quando ela terminou ou, sem isso, quando começou ou foi criada. */
export const diaDaEntrevista = (e: { criado_em: string; encerrado_em?: string | null; iniciada_em?: string | null }) => diaDe(e.encerrado_em ?? e.iniciada_em ?? e.criado_em);

/**
 * O Painel da Maia em reais: cada entrevista ganha o dia do custo e a cotação do dólar desse dia. Sem cotação
 * (a API fora do ar e nada guardado), `cotacao` vem nula e a tela mostra em dólar.
 */
export async function comCotacoes<T extends { criado_em: string; encerrado_em?: string | null; iniciada_em?: string | null }>(entrevistas: T[]) {
  const dias = entrevistas.map(diaDaEntrevista);
  const primeiro = dias.reduce((a, d) => (d < a ? d : a), diaDe(new Date()));
  const c = await cotacoesDesde(primeiro).catch(() => null);
  return {
    entrevistas: entrevistas.map((e, i) => ({ ...e, dia: dias[i], cotacao: c?.de(dias[i]) ?? null })),
    cotacao: { hoje: c?.hoje ?? null, indisponivel: c ? c.indisponivel : true },
  };
}

// --- O painel ---

/** Lê todas as linhas de uma consulta, de mil em mil (o limite de cada resposta do banco). */
async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(error.message);
    const lote = (data ?? []) as T[];
    linhas.push(...lote);
    if (lote.length < 1000) return linhas;
  }
}

type Item = { processo_id: string | null; recurso: RecursoDeCusto; parte?: 'voz' | 'analise' | 'apoio'; usd: number; dia: string; uso: string };
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Os custos de uma organização (todas as áreas e processos), de uma área (os processos dela) ou de um processo. */
export async function custosDe(nivel: NivelDeCusto, id: string, periodo: { de?: string; ate?: string }): Promise<CustosDaMaia> {
  if (!UUID.test(id)) throw new ErroApi(404, 'Não encontrado');
  const de = periodo.de && DIA.test(periodo.de) ? periodo.de : null;
  const ate = periodo.ate && DIA.test(periodo.ate) ? periodo.ate : null;
  const db = supabase();

  // 1. O que está dentro do nível: os processos e, na organização, as áreas.
  let nome = '';
  let areas: { id: string; nome: string }[] = [];
  let processos: { id: string; nome: string; area_id: string | null }[] = [];
  if (nivel === 'processo') {
    const { data, error } = await db.from('processos').select('id, nome, area_id').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) throw new ErroApi(404, 'Processo não encontrado');
    nome = data.nome; processos = [data];
  } else {
    if (nivel === 'area') {
      const { data, error } = await db.from('areas').select('id, nome').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
      if (error) throw error;
      if (!data) throw new ErroApi(404, 'Área não encontrada');
      nome = data.nome; areas = [data];
    } else {
      const [o, a] = await Promise.all([
        db.from('organizacoes').select('id, nome').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle(),
        db.from('areas').select('id, nome').eq('tenant_id', TENANT_PADRAO).eq('organizacao_id', id).order('nome'),
      ]);
      if (o.error) throw o.error;
      if (a.error) throw a.error;
      if (!o.data) throw new ErroApi(404, 'Organização não encontrada');
      nome = o.data.nome; areas = a.data ?? [];
    }
    if (areas.length) {
      processos = await todas((x, y) => db.from('processos').select('id, nome, area_id').eq('tenant_id', TENANT_PADRAO).in('area_id', areas.map((a) => a.id)).order('nome').range(x, y));
    }
  }
  const doNivel = new Set(processos.map((p) => p.id));
  // Poucos processos: o banco filtra. Muitos (a organização inteira): lê tudo do tenant e filtra aqui.
  const filtrarNoBanco = processos.length <= 60;
  const ids = processos.map((p) => p.id);

  // 2. As entrevistas: o custo está nas métricas de cada uma.
  const itens: Item[] = [];
  type Entrevista = { id: string; processo_id: string | null; metricas: Metricas | null; encerrado_em: string | null; iniciada_em: string | null; criado_em: string };
  const entrevistas = !processos.length ? [] : await todas<Entrevista>((x, y) => {
    const q = db.from('entrevistas').select('id, processo_id, metricas, encerrado_em, iniciada_em, criado_em').eq('tenant_id', TENANT_PADRAO);
    return (filtrarNoBanco ? q.in('processo_id', ids) : q).order('criado_em').range(x, y);
  });
  for (const e of entrevistas) {
    if (!e.processo_id || !doNivel.has(e.processo_id)) continue;
    const m = e.metricas ?? {};
    const dia = diaDe(e.encerrado_em ?? e.iniciada_em ?? e.criado_em);
    const partes: [Item['parte'], number][] = [
      ['voz', ((m.duracao_s ?? 0) / 60) * PRECO_VOZ_USD_MIN],
      ['analise', m.analise?.custo_usd ?? 0],
      ['apoio', (m.consultas ?? []).reduce((a, c) => a + (c.custo_usd || 0), 0)],
    ];
    for (const [parte, usd] of partes) if (usd > 0) itens.push({ processo_id: e.processo_id, recurso: 'entrevistas', parte, usd, dia, uso: e.id });
  }

  // 3. Os outros usos, gravados em `uso_da_maia`. Na organização entram também os que não têm processo.
  const existentes = new Set(entrevistas.map((e) => e.id));
  const registro = await bancoTemCustos();
  if (registro && (processos.length || nivel === 'organizacao')) {
    type Linha = { id: string; processo_id: string | null; recurso: string; custo_usd: number | string; criado_em: string; origem_id: string | null };
    const usos = await todas<Linha>((x, y) => {
      const q = db.from('uso_da_maia').select('id, processo_id, recurso, custo_usd, criado_em, origem_id').eq('tenant_id', TENANT_PADRAO);
      return (nivel !== 'organizacao' && filtrarNoBanco ? q.in('processo_id', ids) : q).order('criado_em').range(x, y);
    });
    for (const u of usos) {
      if (u.processo_id ? !doNivel.has(u.processo_id) : nivel !== 'organizacao') continue;
      // O custo de uma entrevista excluída (decisão 274) volta para a linha das entrevistas, na parte dele.
      const parte = PARTES_DA_ENTREVISTA[u.recurso as RecursoDaEntrevista];
      if (parte) {
        // Se a entrevista ainda existe (a exclusão falhou depois de guardar o custo), ela já entrou pelas métricas.
        if (existentes.has(entrevistaDaOrigem(u.origem_id))) continue;
        itens.push({ processo_id: u.processo_id, recurso: 'entrevistas', parte, usd: Number(u.custo_usd) || 0, dia: diaDe(u.criado_em), uso: entrevistaDaOrigem(u.origem_id) });
        continue;
      }
      const recurso = (['fluxograma', 'texto', 'ordem', 'etapas', 'transcricao'] as const).find((r) => r === u.recurso) ?? 'outros';
      itens.push({ processo_id: u.processo_id, recurso, usd: Number(u.custo_usd) || 0, dia: diaDe(u.criado_em), uso: u.id });
    }
  }

  // 4. O período e a conversão para reais, pela cotação do dia de cada uso.
  const noPeriodo = itens.filter((i) => (!de || i.dia >= de) && (!ate || i.dia <= ate));
  const primeiroDia = noPeriodo.reduce((a, i) => (i.dia < a ? i.dia : a), diaDe(new Date()));
  const cotacoes = await cotacoesDesde(primeiroDia);
  const semCotacao = !cotacoes.hoje;
  const somar = (lista: Item[]): Valor => {
    let usd = 0, brl = 0;
    for (const i of lista) { usd += i.usd; brl += i.usd * (cotacoes.de(i.dia) ?? 0); }
    return { usd, brl: semCotacao ? null : brl };
  };

  const ORDEM: RecursoDeCusto[] = ['entrevistas', 'fluxograma', 'etapas', 'texto', 'ordem', 'transcricao', 'outros'];
  const recursos = ORDEM.map((r) => {
    const lista = noPeriodo.filter((i) => i.recurso === r);
    return {
      recurso: r, ...somar(lista), usos: new Set(lista.map((i) => i.uso)).size,
      ...(r === 'entrevistas' ? { partes: { voz: somar(lista.filter((i) => i.parte === 'voz')), analise: somar(lista.filter((i) => i.parte === 'analise')), apoio: somar(lista.filter((i) => i.parte === 'apoio')) } } : {}),
    };
  }).filter((r) => r.usd > 0);

  // 5. O nível abaixo: as áreas da organização ou os processos da área.
  const areaDe = new Map(processos.map((p) => [p.id, p.area_id]));
  const filhos = nivel === 'processo' ? [] : (nivel === 'organizacao' ? areas : processos)
    .map((f) => ({ id: f.id, nome: f.nome, ...somar(noPeriodo.filter((i) => i.processo_id && (nivel === 'organizacao' ? areaDe.get(i.processo_id) === f.id : i.processo_id === f.id))) }))
    .filter((f) => f.usd > 0)
    .sort((a, b) => b.usd - a.usd);
  const soltos = nivel === 'organizacao' ? somar(noPeriodo.filter((i) => !i.processo_id)) : null;

  return {
    nivel, id, nome, periodo: { de, ate }, total: somar(noPeriodo), recursos, filhos,
    sem_processo: soltos && soltos.usd > 0 ? soltos : null,
    cotacao: { hoje: cotacoes.hoje, indisponivel: cotacoes.indisponivel },
    registro,
  };
}
