import 'server-only';
import { NOME_DO_RECURSO, PAPEIS, type Papel, type TipoDeRecurso } from '@/lib/acesso/papeis';
import { acessosAtivos, acessosDeTodos, popComoNivel, type Acesso, type Explicacao } from './acesso';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// Quem acessa cada documento (decisão 334): para o administrador conferir, em Controle de acesso, as pessoas com acesso a
// um POP, processo, área ou organização, com o papel que vale e de onde ele vem. Só leitura.
//
// O papel e o motivo vêm de `Acesso.explicar`, a mesma conta que o servidor usa para liberar ou negar: a tela nunca diz
// algo diferente do que vale. Arquivado não entra. O convite para uma conversa com a Maia não é acesso ao documento.

type Ref = { id: string; nome: string };
type Mapa = {
  organizacoes: Map<string, Ref>;
  areas: Map<string, Ref & { organizacao_id: string; restrito: boolean }>;
  processos: Map<string, Ref & { codigo: string; area_id: string; restrito: boolean }>;
  pops: Map<string, Ref & { codigo: string; identificacao: string; processo_id: string; restrito: boolean }>;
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

/** Tudo o que não está arquivado, com os nomes e quem está dentro de quem. O POP de processo arquivado fica de fora. */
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
  const pops = new Map(q.filter((x) => !x.arquivado_em && x.processo_id && processos.has(x.processo_id)).map((x) => [x.id, { id: x.id, nome: x.nome, codigo: x.codigo, identificacao: x.identificacao ?? '', processo_id: x.processo_id!, restrito: !!x.restrito }]));
  return {
    organizacoes, areas, processos, pops,
    areasDaOrganizacao: agrupar(areas.values(), (x) => x.organizacao_id), processosDaArea: agrupar(processos.values(), (x) => x.area_id), popsDoProcesso: agrupar(pops.values(), (x) => x.processo_id),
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

/** O que a pessoa alcança dentro de um lugar em que não tem papel. Cada coisa é contada uma vez, pelo nível mais alto. */
export type Parte = { areas: number; processos: number; pops: number };

/** A parte de dentro do recurso que a pessoa alcança; `null`: nada. */
export function parteDe(a: Acesso, m: Mapa, tipo: TipoDeRecurso, id: string): Parte | null {
  const parte: Parte = { areas: 0, processos: 0, pops: 0 };
  // Qualquer papel conta, até o de quem só consulta na Biblioteca: a tela diz quem alcança o documento, não quem o vê no INCFlow.
  const tem = (t: TipoDeRecurso, i: string) => !!a.papel(t, i);
  const doProcesso = (p: string, coberto: boolean) => {
    const meu = coberto || tem('processo', p) || a.confirma(p);
    if (meu && !coberto) parte.processos++;
    if (!meu) for (const q of m.popsDoProcesso.get(p) ?? []) if (tem('pop', q)) parte.pops++;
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

const AQUI: Record<TipoDeRecurso, string> = { organizacao: 'nesta organização', area: 'nesta área', processo: 'neste processo', pop: 'neste POP' };
const LA: Record<TipoDeRecurso, string> = { organizacao: 'na organização', area: 'na área', processo: 'no processo', pop: 'no POP' };
const DA_TAREFA: Record<NonNullable<Explicacao['motivo']>, string> = { responsavel: 'Responsável pela criação', criador: 'Criou o POP', validador: 'Valida o POP', confirmador: 'Confirma as regras' };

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
  if (x) return { ...base, papel: x.papel, alcance: x.origem === 'admin' ? 'admin' : x.papel ? 'total' : 'parte', ...textoDaExplicacao(x, m, grupos, tipo, id) };
  const parte = parteDe(a, m, tipo, id);
  return parte && { ...base, papel: null, alcance: 'parte', detalhe: textoDaParte(parte), onde: 'daqui' };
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
