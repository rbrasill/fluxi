// Regras do catálogo da Biblioteca (decisão 323): o que cada pessoa vê, só com o que está publicado.
// Sem banco e sem React: o servidor entrega as linhas e a pergunta `consulta`; as telas usam as listas do fim.
import type { IconeDoProcesso } from '@/lib/icones';
import type { Catalogo, ItemDoCatalogo, PopNoCatalogo, ProcessoNoCatalogo, Ref } from './tipos';

export type Consulta = (tipo: 'processo' | 'pop', id: string) => boolean;
export type LinhasDoCatalogo = {
  organizacoes: Ref[];
  areas: { id: string; nome: string; descricao: string; organizacao_id: string; icone?: IconeDoProcesso | null }[];
  processos: { id: string; codigo: string; nome: string; area_id: string; arquivado_em: string | null; fora_da_biblioteca_em?: string | null; publicacao: { nome: string; codigo: string | null; descricao: string; versao?: string; publicado_em: string } | null }[];
  pops: { id: string; codigo: string; processo_id: string; status: string; arquivado_em: string | null; fora_da_biblioteca_em?: string | null; versao: string; publicacao: { nome: string; codigo: string | null; identificacao: string; publicado_em: string; objetivo: string } | null }[];
};

/** O começo de um texto puro, numa linha só; com "…" quando corta. */
export const resumir = (texto: string, max = 240) => {
  const t = texto.replace(/\s+/g, ' ').trim();
  // A metade de um emoji que sobrar no corte sai junto.
  return t.length <= max ? t : `${t.slice(0, max).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}…`;
};

/** O código guardado na publicação, quando não é o de hoje. */
const outroCodigo = (atual: string, publicado?: string | null) => (publicado && publicado !== atual ? publicado : null);

const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, 'pt-BR');

type LinhaDoProcesso = LinhasDoCatalogo['processos'][number];
type LinhaDoPop = LinhasDoCatalogo['pops'][number];

/** O que pode aparecer na Biblioteca, com os índices para achar um documento sem percorrer tudo. */
export type Acervo = {
  organizacoes: Ref[];
  areas: Map<string, LinhasDoCatalogo['areas'][number]>;
  /** Os processos não arquivados nem removidos da Biblioteca, publicados ou não. */
  processos: Map<string, LinhaDoProcesso>;
  /** Os POPs publicados, não arquivados nem removidos, desses processos. */
  pops: Map<string, LinhaDoPop>;
  popsDoProcesso: Map<string, LinhaDoPop[]>;
};

/** Nem arquivado, nem removido da Biblioteca (decisão 332). */
const disponivel = (l: { arquivado_em: string | null; fora_da_biblioteca_em?: string | null }) => !l.arquivado_em && !l.fora_da_biblioteca_em;

/** Monta os índices, uma vez por leitura do banco. Arquivado, removido, rascunho e POP sem versão publicada ficam de fora aqui. */
export function indexar(l: LinhasDoCatalogo): Acervo {
  const areas = new Map(l.areas.map((a) => [a.id, a]));
  const processos = new Map(l.processos.filter((p) => disponivel(p) && areas.has(p.area_id)).map((p) => [p.id, p]));
  const pops = new Map(l.pops.filter((o) => o.status === 'publicado' && o.publicacao && disponivel(o) && processos.has(o.processo_id)).map((o) => [o.id, o]));
  const popsDoProcesso = new Map<string, LinhaDoPop[]>();
  for (const o of pops.values()) popsDoProcesso.set(o.processo_id, [...(popsDoProcesso.get(o.processo_id) ?? []), o]);
  return { organizacoes: l.organizacoes, areas, processos, pops, popsDoProcesso };
}

function itemDoPop(o: LinhaDoPop, areaId: string): PopNoCatalogo {
  const pub = o.publicacao!;
  return {
    id: o.id, codigo: o.codigo, codigo_publicado: outroCodigo(o.codigo, pub.codigo), identificacao: pub.identificacao, nome: pub.nome, processo_id: o.processo_id, area_id: areaId,
    resumo: resumir(pub.objetivo), versao: o.versao, publicado_em: pub.publicado_em,
  };
}

/** Sem publicação à vista (`consulta` falso), o processo é só o caminho até os POPs: nome e mais nada; sem POPs, nem isso. */
function itemDoProcesso(p: LinhaDoProcesso, consulta: boolean, totalDePops: number): ProcessoNoCatalogo | null {
  const pub = consulta ? p.publicacao : null;
  if (!pub && !totalDePops) return null;
  return {
    id: p.id, codigo: p.codigo, codigo_publicado: outroCodigo(p.codigo, pub?.codigo),
    nome: p.publicacao?.nome ?? p.nome, // o do cadastro só sem publicação nenhuma
    area_id: p.area_id, publicado: !!pub,
    resumo: pub ? resumir(pub.descricao) : '', versao: pub?.versao ?? null, publicado_em: pub?.publicado_em ?? null, pops: totalDePops,
  };
}

/** O catálogo de uma organização, com o que a pessoa consulta. */
export function montarCatalogo(a: Acervo, consulta: Consulta, pedido: { org?: string | null; area?: string | null } = {}): Catalogo {
  const popsVisiveis = new Map<string, LinhaDoPop[]>();
  for (const [processoId, lista] of a.popsDoProcesso) {
    const visiveis = lista.filter((o) => consulta('pop', o.id));
    if (visiveis.length) popsVisiveis.set(processoId, visiveis);
  }
  const processosVisiveis = [...a.processos.values()].filter((p) => popsVisiveis.has(p.id) || (p.publicacao && consulta('processo', p.id)));

  const comProcesso = new Set(processosVisiveis.map((p) => p.area_id));
  const areas = [...a.areas.values()].filter((x) => comProcesso.has(x.id));
  const comArea = new Set(areas.map((x) => x.organizacao_id));
  const organizacoes = a.organizacoes.filter((o) => comArea.has(o.id)).sort(porNome).map(({ id, nome }) => ({ id, nome }));

  // A da área pedida, senão a pedida, senão a primeira por nome; sempre entre as que a pessoa vê.
  const daArea = areas.find((x) => x.id === pedido.area)?.organizacao_id;
  const organizacao = organizacoes.find((o) => o.id === daArea) ?? organizacoes.find((o) => o.id === pedido.org) ?? organizacoes[0] ?? null;

  const escolhidas = areas.filter((x) => x.organizacao_id === organizacao?.id).sort(porNome);
  const ids = new Set(escolhidas.map((x) => x.id));
  const daOrganizacao = processosVisiveis.filter((p) => ids.has(p.area_id));
  return {
    organizacoes,
    organizacao,
    areas: escolhidas.map(({ id, nome, descricao, icone }) => ({ id, nome, descricao, icone: icone ?? null })),
    processos: daOrganizacao.flatMap((p) => itemDoProcesso(p, consulta('processo', p.id), popsVisiveis.get(p.id)?.length ?? 0) ?? []).sort(porNome),
    pops: daOrganizacao.flatMap((p) => (popsVisiveis.get(p.id) ?? []).map((o) => itemDoPop(o, p.area_id))).sort(porNome),
  };
}

/** O que a pessoa consulta, um documento por vez e em qualquer organização: o mesmo item do catálogo, ou nulo. */
export type Consultados = {
  processo(id: string): ProcessoNoCatalogo | null;
  pop(id: string): PopNoCatalogo | null;
  /** Os POPs do processo como na página pública: por identificação e, depois, por nome. */
  popsDoProcesso(id: string): PopNoCatalogo[];
  nomeDaArea(id: string): string;
};

/** Para a página de um documento: olha só o que ela pede, sem montar o catálogo. */
export function consultados(a: Acervo, consulta: Consulta): Consultados {
  const popsDe = (id: string) => (a.popsDoProcesso.get(id) ?? []).filter((o) => consulta('pop', o.id));
  const item = (o: LinhaDoPop) => itemDoPop(o, a.processos.get(o.processo_id)!.area_id);
  return {
    processo(id) {
      const p = a.processos.get(id);
      return p ? itemDoProcesso(p, consulta('processo', id), popsDe(id).length) : null;
    },
    pop(id) {
      const o = a.pops.get(id);
      return o && consulta('pop', id) ? item(o) : null;
    },
    popsDoProcesso: (id) => popsDe(id).map(item).sort((x, y) => x.identificacao.localeCompare(y.identificacao, 'pt-BR') || porNome(x, y)),
    nomeDaArea: (id) => a.areas.get(id)?.nome ?? '',
  };
}

/** O que separa as partes da linha de `localizador`, e a marca fixa do processo ainda não publicado. */
export const SEPARADOR_DE_ONDE = ' · ', NAO_PUBLICADO = 'Processo não publicado';

/**
 * Onde cada documento está: a área e, no POP, o processo; o processo ainda não publicado é marcado. Os nomes ficam à mão,
 * para uma lista longa não procurar a área e o processo de cada item no catálogo inteiro.
 */
export function localizador(c: Catalogo | null): (i: ItemDoCatalogo) => string {
  const areas = new Map(c?.areas.map((a) => [a.id, a.nome]));
  const processos = new Map(c?.processos.map((p) => [p.id, p.nome]));
  return (i) => [
    areas.get(i.area_id),
    i.tipo === 'pop' && processos.get(i.processo_id),
    i.tipo === 'processo' && !i.publicado && NAO_PUBLICADO,
  ].filter(Boolean).join(SEPARADOR_DE_ONDE);
}

/** Um resumo curto de um texto (cyrb53, 53 bits), igual no servidor e no navegador. Não serve para segredo. */
function resumoDe(texto: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const letra = texto.charCodeAt(i);
    a = Math.imul(a ^ letra, 2654435761);
    b = Math.imul(b ^ letra, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Muda com outra organização, documento que entra ou sai e publicação nova: é quando o índice da busca fica velho. */
export function assinaturaDoCatalogo(c: Catalogo | null): string {
  if (!c) return '';
  const documentos = [
    ...c.processos.map((p) => `processo:${p.id}:${p.publicado_em ?? ''}`),
    ...c.pops.map((o) => `pop:${o.id}:${o.publicado_em}`),
  ];
  return resumoDe([c.organizacao?.id ?? '', ...documentos.sort()].join('|'));
}

/** Processos e POPs publicados, a publicação mais recente primeiro. */
export function recentes(c: Catalogo, n = 5): ItemDoCatalogo[] {
  const itens: ItemDoCatalogo[] = [
    ...c.processos.filter((p) => p.publicado).map((p) => ({ tipo: 'processo' as const, ...p })),
    ...c.pops.map((o) => ({ tipo: 'pop' as const, ...o })),
  ];
  return itens.sort((a, b) => (b.publicado_em ?? '').localeCompare(a.publicado_em ?? '')).slice(0, n);
}

/** Até 4 nomes de processos publicados, os mais recentes, para sugerir a busca; com um só, nenhum. */
export function exemplosDeBusca(c: Catalogo): string[] {
  const nomes = recentes(c, Infinity).filter((i) => i.tipo === 'processo').slice(0, 4).map((i) => i.nome);
  return nomes.length < 2 ? [] : nomes;
}

/** Os primeiros processos da área e quantos ficaram de fora. */
export function processosDaArea(c: Catalogo, areaId: string, max = 4): { nomes: string[]; mais: number } {
  const da = c.processos.filter((p) => p.area_id === areaId);
  return { nomes: da.slice(0, max).map((p) => p.nome), mais: Math.max(0, da.length - max) };
}
