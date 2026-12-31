import 'server-only';
import { NOME_DO_PAPEL, NOME_DO_RECURSO, PAPEIS, type Papel, type TipoDeRecurso } from '@/lib/acesso/papeis';
import { acessosAtivos, acessosDeTodos, popComoNivel, type Acesso, type Explicacao } from './acesso';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// Quem acessa cada documento (decisão 334): para o administrador conferir, em Controle de acesso, as pessoas com acesso a
// um POP, processo, área ou organização, com o papel que vale e de onde ele vem. Só leitura.
//
// O papel e o motivo vêm de `Acesso.explicar`, a mesma conta que o servidor usa para liberar ou negar: a tela nunca diz
// algo diferente do que vale. Arquivado não entra. O convite para uma conversa com a Maia não é acesso ao documento.
//
// O papel no lugar não conta tudo: com o acesso padrão, todo mundo tem um papel na organização, e alguns têm mais numa
// área ou num POP de dentro. Por isso cada linha diz também o que a pessoa tem de maior dentro do lugar (`subidasDe`).

type Ref = { id: string; nome: string };
type Mapa = {
  organizacoes: Map<string, Ref>;
  areas: Map<string, Ref & { organizacao_id: string; restrito: boolean }>;
  processos: Map<string, Ref & { codigo: string; area_id: string; restrito: boolean }>;
  pops: Map<string, Ref & { codigo: string; identificacao: string; processo_id: string | null; restrito: boolean }>;
  areasDaOrganizacao: Map<string, string[]>;
  processosDaArea: Map<string, string[]>;
  popsDoProcesso: Map<string, string[]>;
};

const PAGINA = 1000; // o banco devolve no máximo 1.000 linhas por consulta
async function todas<T>(tabela: string, campos: string, ordem = 'id'): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase().from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO).order(ordem).range(de, de + PAGINA - 1);
    if (error) throw error;
    linhas.push(...((data ?? []) as unknown as T[]));
    if ((data ?? []).length < PAGINA) return linhas;
  }
}
const agrupar = <T extends { id: string }>(itens: Iterable<T>, pai: (x: T) => string) => {
  const m = new Map<string, string[]>();
  for (const x of itens) m.set(pai(x), [...(m.get(pai(x)) ?? []), x.id]);
  return m;
};

/** Tudo o que não está arquivado, com os nomes e quem está dentro de quem. O POP de processo arquivado fica de fora; o POP sem processo entra, sem caminho. */
async function mapa(): Promise<Mapa> {
  const popRestringe = await popComoNivel();
  const [o, a, p, q] = await Promise.all([
    todas<Ref>('organizacoes', 'id, nome'),
    todas<Ref & { organizacao_id: string | null; restrito: boolean }>('areas', 'id, nome, organizacao_id, restrito'),
    todas<Ref & { codigo: string; area_id: string | null; restrito: boolean; arquivado_em: string | null }>('processos', 'id, nome, codigo, area_id, restrito, arquivado_em'),
    todas<Ref & { codigo: string; identificacao: string | null; processo_id: string | null; restrito?: boolean; arquivado_em: string | null }>('pops', `id, nome, codigo, identificacao, processo_id, arquivado_em${popRestringe ? ', restrito' : ''}`),
  ]);
  const organizacoes = new Map(o.map((x) => [x.id, { id: x.id, nome: x.nome }]));
  const areas = new Map(a.filter((x) => x.organizacao_id && organizacoes.has(x.organizacao_id)).map((x) => [x.id, { id: x.id, nome: x.nome, organizacao_id: x.organizacao_id!, restrito: !!x.restrito }]));
  const processos = new Map(p.filter((x) => !x.arquivado_em && x.area_id && areas.has(x.area_id)).map((x) => [x.id, { id: x.id, nome: x.nome, codigo: x.codigo, area_id: x.area_id!, restrito: !!x.restrito }]));
  const pops = new Map(q.filter((x) => !x.arquivado_em && (!x.processo_id || processos.has(x.processo_id))).map((x) => [x.id, { id: x.id, nome: x.nome, codigo: x.codigo, identificacao: x.identificacao ?? '', processo_id: x.processo_id, restrito: !!x.restrito }]));
  return {
    organizacoes, areas, processos, pops,
    areasDaOrganizacao: agrupar(areas.values(), (x) => x.organizacao_id), processosDaArea: agrupar(processos.values(), (x) => x.area_id), popsDoProcesso: agrupar([...pops.values()].filter((x) => x.processo_id), (x) => x.processo_id!),
  };
}

const TRILHA = ' › ';
/** Onde o recurso está: os nomes de cima, da organização até o pai dele. */
function caminhoDe(m: Mapa, tipo: TipoDeRecurso, id: string): string {
  const partes: string[] = [];
  let processo = tipo === 'pop' ? m.pops.get(id)?.processo_id : undefined;
  let area = tipo === 'processo' ? m.processos.get(id)?.area_id : undefined;
  let organizacao = tipo === 'area' ? m.areas.get(id)?.organizacao_id : undefined;
  if (processo) { const p = m.processos.get(processo); if (p) { partes.unshift(p.nome); area = p.area_id; } }
  if (area) { const a = m.areas.get(area); if (a) { partes.unshift(a.nome); organizacao = a.organizacao_id; } }
  if (organizacao) { const o = m.organizacoes.get(organizacao); if (o) partes.unshift(o.nome); }
  return partes.join(TRILHA);
}
const noMapa = (m: Mapa, tipo: TipoDeRecurso, id: string) => (tipo === 'organizacao' ? m.organizacoes : tipo === 'area' ? m.areas : tipo === 'processo' ? m.processos : m.pops).get(id);

async function exigirAtivo() {
  if (!(await acessosAtivos())) throw new ErroApi(503, 'O controle de acesso por papéis ainda não está disponível.', 'sem_migracao');
}

// --- A lista para a busca ---

export type DocumentoParaBusca = { tipo: TipoDeRecurso; id: string; nome: string; caminho: string; codigo: string | null; identificacao: string | null };

/** Organizações, áreas, processos e POPs, com o caminho de cada um, para a busca da aba Documentos. */
export async function documentos(): Promise<DocumentoParaBusca[]> {
  await exigirAtivo();
  const m = await mapa();
  const de = (tipo: TipoDeRecurso, x: Ref & { codigo?: string; identificacao?: string }): DocumentoParaBusca =>
    ({ tipo, id: x.id, nome: x.nome, caminho: caminhoDe(m, tipo, x.id), codigo: x.codigo || null, identificacao: x.identificacao || null });
  return [...[...m.organizacoes.values()].map((x) => de('organizacao', x)), ...[...m.areas.values()].map((x) => de('area', x)), ...[...m.processos.values()].map((x) => de('processo', x)), ...[...m.pops.values()].map((x) => de('pop', x))];
}

// --- Quem acessa um recurso ---

/** O papel que vale para a pessoa no lugar. O único uso de `papel` aqui: a tela informa, não libera. */
const papelEm = (a: Acesso, tipo: TipoDeRecurso, id: string) => a.papel(tipo, id);

/** O que a pessoa alcança dentro de um lugar em que não tem papel. Cada coisa é contada uma vez, pelo nível mais alto. */
export type Parte = { areas: number; processos: number; pops: number };

/** A parte de dentro do recurso que a pessoa alcança; `null`: nada. */
export function parteDe(a: Acesso, m: Mapa, tipo: TipoDeRecurso, id: string): Parte | null {
  const parte: Parte = { areas: 0, processos: 0, pops: 0 };
  // Qualquer papel conta, até o de quem só consulta na Biblioteca: a tela diz quem alcança o documento, não quem o vê no INCFlow.
  const tem = (t: TipoDeRecurso, i: string) => !!papelEm(a, t, i);
  const doProcesso = (p: string, coberto: boolean) => {
    // Só o papel no processo cobre os POPs dele: quem apenas confirma as regras não tem papel neles.
    const comPapel = coberto || tem('processo', p);
    if (!coberto && (comPapel || a.confirma(p))) parte.processos++;
    if (!comPapel) for (const q of m.popsDoProcesso.get(p) ?? []) if (tem('pop', q)) parte.pops++;
  };
  const daArea = (x: string, contar: boolean) => {
    const minha = contar && tem('area', x);
    if (minha) parte.areas++;
    for (const p of m.processosDaArea.get(x) ?? []) doProcesso(p, minha);
  };
  if (tipo === 'organizacao') for (const x of m.areasDaOrganizacao.get(id) ?? []) daArea(x, true);
  else if (tipo === 'area') daArea(id, false);
  else if (tipo === 'processo') for (const q of m.popsDoProcesso.get(id) ?? []) if (tem('pop', q)) parte.pops++;
  return parte.areas + parte.processos + parte.pops ? parte : null;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (partes: string[]) => (partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`);
/** "1 área", "2 processos e 1 POP". */
export const textoDaParte = (p: Parte) => lista([p.areas && plural(p.areas, 'área', 'áreas'), p.processos && plural(p.processos, 'processo', 'processos'), p.pops && plural(p.pops, 'POP', 'POPs')].filter((x): x is string => !!x));

/** Do menor para o maior; sem papel, zero. */
const peso = (p: Papel | null) => (p ? PAPEIS.length - PAPEIS.findIndex((x) => x.id === p) : 0);
/** Onde, dentro de um lugar, o papel da pessoa sobe, por papel; e de quantos processos dali ela confirma as regras. */
type Subidas = { porPapel: Map<Papel, Parte>; confirma: number; lugares: Set<string> };

/**
 * O que a pessoa tem dentro do lugar acima do papel que tem nele. Cada ponto em que o papel sobe conta uma vez, pelo papel
 * de lá: Editor de uma área dentro da organização é "1 área", e os processos dela não contam de novo.
 */
function subidasDe(a: Acesso, m: Mapa, tipo: TipoDeRecurso, id: string): Subidas {
  const s: Subidas = { porPapel: new Map(), confirma: 0, lugares: new Set() };
  /** Conta o lugar se o papel nele passa do que a pessoa já tinha acima; devolve o novo teto. */
  const sobe = (t: 'area' | 'processo' | 'pop', i: string, teto: number) => {
    const papel = papelEm(a, t, i);
    if (!papel || peso(papel) <= teto) return teto;
    const conta = s.porPapel.get(papel) ?? { areas: 0, processos: 0, pops: 0 };
    conta[t === 'area' ? 'areas' : t === 'processo' ? 'processos' : 'pops']++;
    s.porPapel.set(papel, conta);
    s.lugares.add(`${t}:${i}`);
    return peso(papel);
  };
  const doProcesso = (p: string, teto: number) => {
    if (a.confirma(p)) { s.confirma++; s.lugares.add(`processo:${p}`); }
    const novo = sobe('processo', p, teto);
    for (const q of m.popsDoProcesso.get(p) ?? []) sobe('pop', q, novo);
  };
  const daArea = (x: string, teto: number) => { for (const p of m.processosDaArea.get(x) ?? []) doProcesso(p, teto); };
  const aqui = peso(papelEm(a, tipo, id));
  if (tipo === 'organizacao') for (const x of m.areasDaOrganizacao.get(id) ?? []) daArea(x, sobe('area', x, aqui));
  else if (tipo === 'area') daArea(id, aqui);
  else if (tipo === 'processo') for (const q of m.popsDoProcesso.get(id) ?? []) sobe('pop', q, aqui);
  return s;
}
/** Em quantos itens a pessoa tem mais: o processo em que o papel sobe e de que ela também confirma as regras é um só. */
const quantasSubidas = (s: Subidas) => s.lugares.size;
/** "Editor em 1 área, Leitor em 2 POPs, Confirma as regras em 1 processo". */
const textoDasSubidas = (s: Subidas) => [
  ...PAPEIS.flatMap((p) => { const c = s.porPapel.get(p.id); return c ? [`${NOME_DO_PAPEL[p.id]} em ${textoDaParte(c)}`] : []; }),
  ...(s.confirma ? [`${CONFIRMA} em ${plural(s.confirma, 'processo', 'processos')}`] : []),
].join(', ');

const CONFIRMA = 'Confirma as regras';
const AQUI: Record<TipoDeRecurso, string> = { organizacao: 'nesta organização', area: 'nesta área', processo: 'neste processo', pop: 'neste POP' };
const LA: Record<TipoDeRecurso, string> = { organizacao: 'na organização', area: 'na área', processo: 'no processo', pop: 'no POP' };
const DA_TAREFA: Record<NonNullable<Explicacao['motivo']>, string> = { responsavel: 'Responsável pela criação', criador: 'Criou o POP', validador: 'Valida o POP', confirmador: CONFIRMA };

/** O motivo em palavras: de onde vem o papel ("Grupo Compras") e em que lugar foi dado ("na área Compras"). */
export function textoDaExplicacao(x: Explicacao, m: Mapa, grupos: Map<string, string>, tipo: TipoDeRecurso, id: string): { detalhe: string; onde: string } {
  if (x.origem === 'admin' || !x.onde) return { detalhe: 'Acessa tudo', onde: '' };
  const nomes = x.grupos.map((g) => grupos.get(g)).filter((n): n is string => !!n).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const detalhe = x.origem === 'individual' ? 'Papel individual' : x.origem === 'padrao' ? 'Acesso padrão' : x.origem === 'atribuicao' ? DA_TAREFA[x.motivo!]
    : nomes.length > 1 ? `Grupos ${lista(nomes)}` : `Grupo ${nomes[0] ?? ''}`.trim();
  const aqui = x.onde.tipo === tipo && x.onde.id === id;
  return { detalhe, onde: aqui ? AQUI[tipo] : `${LA[x.onde.tipo]} ${noMapa(m, x.onde.tipo, x.onde.id)?.nome ?? ''}`.trim() };
}

export type LinhaDeQuemAcessa = {
  id: string; nome: string; email: string;
  /** O papel que vale ali; nulo para quem só alcança uma parte. */
  papel: Papel | null;
  /** `parte`: não tem papel no recurso, só em algo de dentro dele (ou confirma as regras do processo). */
  alcance: 'admin' | 'total' | 'parte';
  edita: boolean;
  detalhe: string;
  onde: string;
  /** O que a pessoa tem além disso: um papel maior em algo de dentro, ou a confirmação das regras. Vazio: nada. */
  mais: string;
};

type PessoaDaLista = Pessoa & { nome: string; email: string };
/** As pessoas cadastradas, com o acesso de cada uma, e os nomes dos grupos. */
async function todoMundo() {
  const [pessoas, grupos] = await Promise.all([todas<PessoaDaLista>('pessoas', 'id, nome, email, nivel, versao_sessao', 'nome'), todas<Ref>('grupos', 'id, nome')]);
  return { pessoas, acessos: await acessosDeTodos(pessoas), grupos: new Map(grupos.map((g) => [g.id, g.nome])) };
}

const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, 'pt-BR');
/** Administradores, depois do maior papel para o menor, depois quem só alcança uma parte. */
const ordem = (l: LinhaDeQuemAcessa) => (l.alcance === 'admin' ? 0 : l.alcance === 'parte' ? 99 : 1 + PAPEIS.findIndex((p) => p.id === l.papel));

/** A linha de uma pessoa num recurso, ou `null` se ela não alcança nada dali. */
function linhaDe(p: PessoaDaLista, a: Acesso, m: Mapa, grupos: Map<string, string>, tipo: TipoDeRecurso, id: string): LinhaDeQuemAcessa | null {
  const base = { id: p.id, nome: p.nome, email: p.email, edita: a.pode(tipo, id, 'editar') };
  const x = a.explicar(tipo, id);
  if (x?.origem === 'admin') return { ...base, papel: x.papel, alcance: 'admin', ...textoDaExplicacao(x, m, grupos, tipo, id), mais: '' };
  const dentro = textoDasSubidas(subidasDe(a, m, tipo, id));
  // Sem papel no lugar: só entra quem tem algo dentro, e a linha diz o quê.
  if (!x) return dentro ? { ...base, papel: null, alcance: 'parte', detalhe: dentro, onde: '', mais: '' } : null;
  // Com papel no processo, a explicação não diz que a pessoa também confirma as regras dele.
  const confirma = tipo === 'processo' && x.papel && a.confirma(id) ? CONFIRMA : '';
  return { ...base, papel: x.papel, alcance: x.papel ? 'total' : 'parte', ...textoDaExplicacao(x, m, grupos, tipo, id), mais: [confirma, dentro].filter(Boolean).join(', ') };
}

/** Quem tem acesso ao recurso, com o papel que vale e de onde ele vem. */
export async function quemAcessa(tipo: TipoDeRecurso, id: string): Promise<{ recurso: { tipo: TipoDeRecurso; id: string; nome: string; caminho: string; restrito: boolean }; pessoas: LinhaDeQuemAcessa[] }> {
  await exigirAtivo();
  // Um depois do outro: os dois usam a estrutura dos acessos, e juntos ela seria lida duas vezes.
  const m = await mapa(), { pessoas, acessos, grupos } = await todoMundo();
  const alvo = noMapa(m, tipo, id);
  if (!alvo) throw new ErroApi(404, `${NOME_DO_RECURSO[tipo]} não ${tipo === 'processo' || tipo === 'pop' ? 'encontrado' : 'encontrada'}`);
  const linhas = pessoas.flatMap((p) => linhaDe(p, acessos.get(p.id)!, m, grupos, tipo, id) ?? []);
  return {
    recurso: { tipo, id, nome: alvo.nome, caminho: caminhoDe(m, tipo, id), restrito: !!(alvo as { restrito?: boolean }).restrito },
    pessoas: linhas.sort((a, b) => ordem(a) - ordem(b) || porNome(a, b)),
  };
}

// --- Visão geral: pessoas por áreas ---

/** O que a pessoa tem numa área: o papel que vale nela (`mais`: em quantos itens de dentro tem um papel maior ou confirma as regras) ou, sem papel, a parte de dentro que ela alcança. */
export type Casa = { papel: Papel; mais?: number } | { parte: { processos: number; pops: number } };

/** As pessoas que não são administradoras e o que cada uma tem em cada área da organização. Sem acesso, a área não vem em `casas`. */
export async function visaoGeral(org?: string | null): Promise<{
  organizacoes: Ref[]; organizacao: Ref | null; areas: Ref[];
  pessoas: { id: string; nome: string; email: string; casas: Record<string, Casa> }[];
  administradores: number;
}> {
  await exigirAtivo();
  const m = await mapa(), { pessoas, acessos } = await todoMundo();
  const organizacoes = [...m.organizacoes.values()].sort(porNome);
  // A pedida ou, sem pedido válido, a primeira por nome.
  const organizacao = organizacoes.find((o) => o.id === org) ?? organizacoes[0] ?? null;
  const areas = (organizacao ? m.areasDaOrganizacao.get(organizacao.id) ?? [] : []).map((id) => { const a = m.areas.get(id)!; return { id: a.id, nome: a.nome }; }).sort(porNome);
  const administradores = pessoas.filter((p) => p.nivel === 'admin').length;
  if (!organizacao) return { organizacoes, organizacao, areas, pessoas: [], administradores };
  const casaDe = (a: Acesso, area: string): Casa | null => {
    const papel = a.explicar('area', area)?.papel;
    if (papel) { const mais = quantasSubidas(subidasDe(a, m, 'area', area)); return mais ? { papel, mais } : { papel }; }
    const parte = parteDe(a, m, 'area', area);
    return parte && { parte: { processos: parte.processos, pops: parte.pops } };
  };
  return {
    organizacoes, organizacao, areas, administradores,
    pessoas: pessoas.filter((p) => p.nivel !== 'admin').map((p) => {
      const a = acessos.get(p.id)!;
      return { id: p.id, nome: p.nome, email: p.email, casas: Object.fromEntries(areas.flatMap((x) => { const c = casaDe(a, x.id); return c ? [[x.id, c] as const] : []; })) };
    }),
  };
}

/**
 * O detalhe de uma casa: o papel da pessoa na área, com a origem, e os processos e POPs de dentro em que ela tem um acesso
 * próprio dali (dado no item ou por uma tarefa). O que só herda da área não é repetido. Tudo o que o "+N" da casa conta
 * (`subidasDe`) está entre esses itens.
 */
export async function detalheDaCasa(pessoaId: string, areaId: string): Promise<{
  pessoa: Ref; area: Ref;
  naArea: { papel: Papel; detalhe: string; onde: string } | null;
  itens: { tipo: 'processo' | 'pop'; id: string; nome: string; papel: Papel | null; detalhe: string }[];
}> {
  await exigirAtivo();
  const m = await mapa(), { pessoas, acessos, grupos } = await todoMundo();
  const pessoa = pessoas.find((p) => p.id === pessoaId), area = m.areas.get(areaId);
  if (!pessoa) throw new ErroApi(404, 'Pessoa não encontrada');
  if (!area) throw new ErroApi(404, 'Área não encontrada');
  const a = acessos.get(pessoa.id)!;
  const daArea = a.explicar('area', areaId);
  const itens: Awaited<ReturnType<typeof detalheDaCasa>>['itens'] = [];
  /** Dado no próprio item, ou por uma tarefa: o que vem de cima já está dito pelo lugar de cima. */
  const proprio = (tipo: 'processo' | 'pop', id: string) => {
    const x = a.explicar(tipo, id);
    return x && x.origem !== 'admin' && x.onde?.tipo === tipo && x.onde.id === id ? { papel: x.papel, detalhe: textoDaExplicacao(x, m, grupos, tipo, id).detalhe } : null;
  };
  const doNome = <T extends Ref>(ids: string[], de: Map<string, T>) => ids.map((i) => de.get(i)!).sort(porNome);
  for (const p of doNome(m.processosDaArea.get(areaId) ?? [], m.processos)) {
    // A confirmação das regras aparece sempre: com papel dado no processo, junto dele; com papel herdado ou sem papel, sozinha.
    const doProcesso = proprio('processo', p.id), confirma = a.confirma(p.id);
    if (doProcesso) itens.push({ tipo: 'processo', id: p.id, nome: p.nome, papel: doProcesso.papel, detalhe: confirma && doProcesso.papel ? `${doProcesso.detalhe} · ${CONFIRMA}` : doProcesso.detalhe });
    else if (confirma) itens.push({ tipo: 'processo', id: p.id, nome: p.nome, papel: null, detalhe: CONFIRMA });
    for (const q of doNome(m.popsDoProcesso.get(p.id) ?? [], m.pops)) { const doPop = proprio('pop', q.id); if (doPop) itens.push({ tipo: 'pop', id: q.id, nome: q.nome, ...doPop }); }
  }
  return {
    pessoa: { id: pessoa.id, nome: pessoa.nome }, area: { id: area.id, nome: area.nome },
    naArea: daArea?.papel ? { papel: daArea.papel, ...textoDaExplicacao(daArea, m, grupos, 'area', areaId) } : null,
    itens,
  };
}
