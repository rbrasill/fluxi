// Regras do catálogo da Biblioteca (decisão 323): o que cada pessoa vê, só com o que está publicado.
// Sem banco e sem React: o servidor entrega as linhas e a pergunta `consulta`; as telas usam as listas do fim.
import type { Catalogo, ItemDoCatalogo, PopNoCatalogo, ProcessoNoCatalogo, Ref } from './tipos';

export type Consulta = (tipo: 'processo' | 'pop', id: string) => boolean;
export type LinhasDoCatalogo = {
  organizacoes: Ref[];
  areas: { id: string; nome: string; descricao: string; organizacao_id: string }[];
  processos: { id: string; codigo: string; nome: string; area_id: string; arquivado_em: string | null; publicacao: { nome: string; codigo: string | null; descricao: string; versao?: string; publicado_em: string } | null }[];
  pops: { id: string; codigo: string; processo_id: string; status: string; arquivado_em: string | null; versao: string; publicacao: { nome: string; codigo: string | null; identificacao: string; publicado_em: string; objetivo: string } | null }[];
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

/** O catálogo de uma organização ou, com `todas`, o de todas as que a pessoa vê. */
export function montarCatalogo(l: LinhasDoCatalogo, consulta: Consulta, pedido: { org?: string | null; area?: string | null; todas?: boolean } = {}): Catalogo {
  const areaPorId = new Map(l.areas.map((a) => [a.id, a]));
  const ativos = new Map(l.processos.filter((p) => !p.arquivado_em && areaPorId.has(p.area_id)).map((p) => [p.id, p]));

  const pops: PopNoCatalogo[] = [];
  const popsDoProcesso = new Map<string, number>();
  for (const o of l.pops) {
    const processo = ativos.get(o.processo_id);
    const pub = o.publicacao;
    if (o.status !== 'publicado' || !pub || o.arquivado_em || !processo || !consulta('pop', o.id)) continue;
    popsDoProcesso.set(processo.id, (popsDoProcesso.get(processo.id) ?? 0) + 1);
    pops.push({
      id: o.id, codigo: o.codigo, codigo_publicado: outroCodigo(o.codigo, pub.codigo), identificacao: pub.identificacao, nome: pub.nome, processo_id: processo.id, area_id: processo.area_id,
      resumo: resumir(pub.objetivo), versao: o.versao, publicado_em: pub.publicado_em,
    });
  }

  const processos: ProcessoNoCatalogo[] = [];
  for (const p of ativos.values()) {
    // Sem publicação à vista, o processo entra só como caminho até os POPs: nome e mais nada.
    const pub = p.publicacao && consulta('processo', p.id) ? p.publicacao : null;
    const total = popsDoProcesso.get(p.id) ?? 0;
    if (!pub && !total) continue;
    processos.push({
      id: p.id, codigo: p.codigo, codigo_publicado: outroCodigo(p.codigo, pub?.codigo),
      nome: p.publicacao?.nome ?? p.nome, // o do cadastro só sem publicação nenhuma
      area_id: p.area_id, publicado: !!pub,
      resumo: pub ? resumir(pub.descricao) : '', versao: pub?.versao ?? null, publicado_em: pub?.publicado_em ?? null, pops: total,
    });
  }

  const comProcesso = new Set(processos.map((p) => p.area_id));
  const areas = l.areas.filter((a) => comProcesso.has(a.id));
  const comArea = new Set(areas.map((a) => a.organizacao_id));
  const organizacoes = l.organizacoes.filter((o) => comArea.has(o.id)).sort(porNome).map(({ id, nome }) => ({ id, nome }));

  // A da área pedida, senão a pedida, senão a primeira por nome; sempre entre as que a pessoa vê.
  const daArea = areas.find((a) => a.id === pedido.area)?.organizacao_id;
  const organizacao = organizacoes.find((o) => o.id === daArea) ?? organizacoes.find((o) => o.id === pedido.org) ?? organizacoes[0] ?? null;

  const escolhidas = areas.filter((a) => pedido.todas || a.organizacao_id === organizacao?.id).sort(porNome);
  const ids = new Set(escolhidas.map((a) => a.id));
  return {
    organizacoes,
    organizacao,
    areas: escolhidas.map(({ id, nome, descricao }) => ({ id, nome, descricao })),
    processos: processos.filter((p) => ids.has(p.area_id)).sort(porNome),
    pops: pops.filter((o) => ids.has(o.area_id)).sort(porNome),
  };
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
