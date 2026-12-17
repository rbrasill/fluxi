import 'server-only';
import { gerarCodigoAntigo } from '@/lib/codigo';
import { comCodigoNovo } from './codigos';
import { ErroApi } from './http';
import { garantir as garantirProcesso, tocar } from './processos';
import { TENANT_PADRAO, supabase } from './supabase';

const RESUMO = 'id, codigo, nome, origem, miniatura, processo_id, link_publico, tem_svg, criado_em, atualizado_em';

export type Origem = 'manual' | 'ia' | 'modelo';
/** As Is: o processo atual, o que é publicado. To Be: o processo desejado, a proposta (decisão 207). */
export type Tipo = 'as_is' | 'to_be';
export const TIPOS = ['as_is', 'to_be'] as const;
const FALTA_MIGRACAO_44 = 'O fluxograma To Be ainda não está disponível: falta aplicar a migração 0044 no banco.';

// A coluna `tipo` chega com a migração 0044. Antes dela, todo fluxograma é o As Is. O "sim" vale para sempre; o
// "não" é conferido de novo depois de um minuto, para o app perceber a migração sem precisar de nova publicação.
let colunaTipo: { tem: boolean; em: number } | null = null;
export async function temTipo() {
  if (colunaTipo && (colunaTipo.tem || Date.now() - colunaTipo.em < 60_000)) return colunaTipo.tem;
  const { error } = await supabase().from('fluxogramas').select('tipo').limit(1);
  if (error && !['42703', 'PGRST204'].includes((error as { code?: string }).code ?? '')) throw error;
  colunaTipo = { tem: !error, em: Date.now() };
  return colunaTipo.tem;
}
/**
 * A biblioteca de formas do fluxograma (decisão 223): a do INCFlow (formas, cores e fonte do padrão INC) ou nenhuma
 * (as formas padrão do draw.io). Vale para o painel do editor e para o desenho montado automaticamente.
 */
export type Biblioteca = 'inc' | 'nenhuma';
export const BIBLIOTECAS = ['inc', 'nenhuma'] as const;
const FALTA_MIGRACAO_46 = 'Ainda não dá para criar o fluxograma sem a biblioteca do INCFlow: falta aplicar a migração 0046 no banco.';
// A coluna `biblioteca` chega com a migração 0046. Antes dela, todo fluxograma usa a do INCFlow. Mesma conferência do `tipo`.
let colunaBiblioteca: { tem: boolean; em: number } | null = null;
export async function temBiblioteca() {
  if (colunaBiblioteca && (colunaBiblioteca.tem || Date.now() - colunaBiblioteca.em < 60_000)) return colunaBiblioteca.tem;
  const { error } = await supabase().from('fluxogramas').select('biblioteca').limit(1);
  if (error && !['42703', 'PGRST204'].includes((error as { code?: string }).code ?? '')) throw error;
  colunaBiblioteca = { tem: !error, em: Date.now() };
  return colunaBiblioteca.tem;
}
/** Os campos pedidos, com o `tipo` e a `biblioteca` quando as colunas existem. */
const comTipo = async (campos: string) => `${campos}${(await temTipo()) ? ', tipo' : ''}${(await temBiblioteca()) ? ', biblioteca' : ''}`;
const marcar = <T>(f: T | null) => (f ? ({ tipo: 'as_is' as Tipo, biblioteca: 'inc' as Biblioteca, ...(f as object) } as T & { tipo: Tipo; biblioteca: Biblioteca }) : null);

type Resumo = { id: string; codigo: string; nome: string; origem: Origem; miniatura: string | null; processo_id: string | null; link_publico: string; tem_svg: boolean; criado_em: string; atualizado_em: string; biblioteca: Biblioteca; tipo: Tipo };

export async function listar() {
  const { data, error } = await supabase()
    .from('fluxogramas').select(await comTipo(RESUMO)).eq('tenant_id', TENANT_PADRAO).order('atualizado_em', { ascending: false });
  if (error) throw error;
  return (data as unknown as Resumo[]).map((f) => marcar(f)!);
}

export async function obter(id: string) {
  const { data, error } = await supabase()
    .from('fluxogramas').select(await comTipo(`${RESUMO}, xml, schema`)).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Fluxograma não encontrado');
  return marcar(data as unknown as Resumo & { xml: string | null; schema: unknown })!;
}

/**
 * Este fluxograma é o que está na versão publicada do processo (decisão 209): a publicação guarda o link dele. Serve
 * para o aviso crítico antes de excluir.
 */
export async function estaPublicado(f: { processo_id: string | null; link_publico: string }) {
  if (!f.processo_id) return false;
  const { data, error } = await supabase().from('processos').select('publicado_em, publicacao').eq('tenant_id', TENANT_PADRAO).eq('id', f.processo_id).maybeSingle();
  if (error) throw error;
  const p = data as { publicado_em: string | null; publicacao: { fluxograma?: { link_publico?: string } | null } | null } | null;
  return !!p?.publicado_em && p.publicacao?.fluxograma?.link_publico === f.link_publico;
}

/** As imagens geradas pelo editor (miniatura e SVG publicado), para a cópia de processo (decisão 36). */
export async function imagensDe(id: string) {
  const { data, error } = await supabase().from('fluxogramas').select('miniatura, svg').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  return { miniatura: (data?.miniatura as string | null) ?? null, svg: (data?.svg as string | null) ?? null };
}

/**
 * O fluxograma do processo, se já existe: o As Is (o padrão; é o do processo publicado) ou o To Be. Um de cada tipo
 * por processo (decisões 31 e 207). `campos` troca o que vem; sem a migração 0044, só existe o As Is.
 */
export async function doProcesso<T = Resumo>(processoId: string, tipo: Tipo = 'as_is', campos = RESUMO): Promise<(T & { tipo: Tipo }) | null> {
  const tem = await temTipo();
  if (!tem && tipo === 'to_be') return null;
  let q = supabase().from('fluxogramas').select(await comTipo(campos)).eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId);
  if (tem) q = q.eq('tipo', tipo);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return marcar(data as unknown as T | null) as (T & { tipo: Tipo }) | null;
}

/** Os dois fluxogramas do processo de uma vez. */
export async function osDoProcesso<T = Resumo>(processoId: string, campos = RESUMO) {
  const { data, error } = await supabase().from('fluxogramas').select(await comTipo(campos)).eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId);
  if (error) throw error;
  const lista = ((data ?? []) as unknown as T[]).map((f) => marcar(f)!) as (T & { tipo: Tipo })[];
  return { as_is: lista.find((f) => f.tipo === 'as_is') ?? null, to_be: lista.find((f) => f.tipo === 'to_be') ?? null };
}

/**
 * Cria o fluxograma. Num processo que já tem o dele, só com `substituir`: o desenho atual é trocado
 * (mesmo id e código, para os links continuarem valendo).
 */
export async function criar(dados: { nome: string; xml?: string; origem?: Origem; schema?: unknown; processo_id?: string | null; substituir?: boolean; tipo?: Tipo; biblioteca?: Biblioteca }) {
  if (dados.biblioteca === 'nenhuma' && !(await temBiblioteca())) throw new ErroApi(503, FALTA_MIGRACAO_46, 'falta_migracao');
  const tipo = dados.processo_id ? dados.tipo ?? 'as_is' : 'as_is'; // To Be só existe dentro de um processo
  if (tipo === 'to_be' && !(await temTipo())) throw new ErroApi(503, FALTA_MIGRACAO_44, 'falta_migracao');
  if (dados.processo_id) {
    const processo = await garantirProcesso(dados.processo_id);
    const atual = await doProcesso(dados.processo_id, tipo);
    if (atual && !dados.substituir) throw new ErroApi(409, `Este processo já tem o fluxograma ${NOME_DO_TIPO[tipo]}. Abra o fluxograma para editar ou gere de novo com a Maia para substituir.`);
    if (atual) {
      // O SVG publicado era do desenho antigo: o editor gera o novo ao abrir (e a IA já abre o editor).
      await atualizar(atual.id, { nome: dados.nome, xml: dados.xml ?? '', origem: dados.origem ?? 'manual', schema: dados.schema ?? null, miniatura: null, svg: null, ...(dados.biblioteca ? { biblioteca: dados.biblioteca } : {}) });
      return { ...atual, nome: dados.nome, origem: dados.origem ?? 'manual', tem_svg: false, biblioteca: dados.biblioteca ?? atual.biblioteca };
    }
    // O código do As Is é o do processo: é "o fluxograma do processo X". O To Be tem código próprio, porque o
    // código não se repete entre fluxogramas e o do processo já é do As Is.
    if (tipo === 'as_is') return inserir({ ...dados, tipo, codigo: processo.codigo });
  }
  // Código próprio, FL-XXX-XXX-XXX (decisão 271); tenta de novo em caso raro de código repetido.
  return comCodigoNovo('fluxograma', async (codigo) => {
    try { return { data: await inserir({ ...dados, tipo, codigo }), error: null }; } catch (e) { return { data: null, error: e as { code?: string } }; }
  }, gerarCodigoAntigo);
}

async function inserir(dados: { nome: string; xml?: string; origem?: Origem; schema?: unknown; processo_id?: string | null; codigo: string; tipo?: Tipo; biblioteca?: Biblioteca }) {
  const biblioteca = dados.biblioteca && (await temBiblioteca()) ? { biblioteca: dados.biblioteca } : {};
  const { data, error } = await supabase()
    .from('fluxogramas')
    .insert({ tenant_id: TENANT_PADRAO, codigo: dados.codigo, nome: dados.nome, xml: dados.xml ?? '', origem: dados.origem ?? 'manual', schema: dados.schema ?? null, processo_id: dados.processo_id ?? null, ...(dados.tipo === 'to_be' ? { tipo: 'to_be' } : {}), ...biblioteca })
    .select(await comTipo(RESUMO)).single();
  if (error) throw error;
  await tocar(dados.processo_id);
  return marcar(data as unknown as Resumo)!;
}

export const NOME_DO_TIPO: Record<Tipo, string> = { as_is: 'As Is', to_be: 'To Be' };

/** O To Be nasce como cópia do As Is (decisão 207): o mesmo desenho, para a pessoa mudar só o que melhora. */
export async function criarToBeDoAsIs(processoId: string) {
  const asIs = await doProcesso(processoId, 'as_is');
  if (!asIs) throw new ErroApi(409, 'Este processo ainda não tem o fluxograma As Is para copiar.');
  const f = await obter(asIs.id);
  const novo = await criar({ nome: f.nome, xml: f.xml ?? '', origem: f.origem, schema: f.schema, processo_id: processoId, tipo: 'to_be', ...(f.biblioteca === 'nenhuma' ? { biblioteca: f.biblioteca } : {}) });
  const imagens = await imagensDe(asIs.id);
  if (imagens.miniatura || imagens.svg) await atualizar(novo.id, imagens);
  return { ...novo, miniatura: imagens.miniatura, tem_svg: !!imagens.svg };
}

/**
 * O To Be vira o As Is (decisão 207): a melhoria foi implantada e o processo desejado passa a ser o atual. O desenho
 * do To Be entra no lugar do As Is (mesmo id, código e link, para o que já aponta para ele continuar valendo) e o
 * To Be deixa de existir. Nada é publicado: o processo publicado continua como está até alguém publicar de novo.
 */
export async function tornarAsIs(processoId: string) {
  const { as_is, to_be } = await osDoProcesso(processoId);
  if (!to_be) throw new ErroApi(409, 'Este processo não tem o fluxograma To Be.');
  if (!as_is) {
    // Sem As Is, o próprio To Be muda de tipo e passa a ter o código do processo, como todo As Is (se o código
    // estiver em uso por um fluxograma antigo, fica com o dele).
    const processo = await garantirProcesso(processoId);
    const mudar = (campos: Record<string, unknown>) => supabase().from('fluxogramas').update({ tipo: 'as_is', atualizado_em: new Date().toISOString(), ...campos }).eq('tenant_id', TENANT_PADRAO).eq('id', to_be.id);
    let { error } = await mudar({ codigo: processo.codigo });
    if ((error as { code?: string } | null)?.code === '23505') ({ error } = await mudar({}));
    if (error) throw error;
    await tocar(processoId);
    return { id: to_be.id };
  }
  const novo = await obter(to_be.id);
  const imagens = await imagensDe(to_be.id);
  await atualizar(as_is.id, { xml: novo.xml ?? '', origem: novo.origem, schema: novo.schema ?? null, ...imagens, ...(novo.biblioteca !== as_is.biblioteca ? { biblioteca: novo.biblioteca } : {}) });
  await excluir(to_be.id);
  await tocar(processoId);
  return { id: as_is.id };
}

export async function atualizar(id: string, dados: { nome?: string; xml?: string; miniatura?: string | null; svg?: string | null; origem?: Origem; schema?: unknown; processo_id?: string | null; biblioteca?: Biblioteca }) {
  if (dados.processo_id) await garantirProcesso(dados.processo_id);
  if (dados.biblioteca && !(await temBiblioteca())) {
    if (dados.biblioteca === 'nenhuma') throw new ErroApi(503, FALTA_MIGRACAO_46, 'falta_migracao');
    dados = { ...dados }; delete dados.biblioteca; // sem a coluna, todo fluxograma já usa a do INCFlow
    if (!Object.keys(dados).length) return { id, atualizado_em: new Date().toISOString() };
  }
  // Miniatura e SVG são gerados pelo editor a partir do desenho: não contam como alteração.
  const soImagens = Object.keys(dados).every((k) => k === 'miniatura' || k === 'svg');
  const { data, error } = await supabase()
    .from('fluxogramas').update(soImagens ? dados : { ...dados, atualizado_em: new Date().toISOString() })
    .eq('tenant_id', TENANT_PADRAO).eq('id', id).select('id, atualizado_em').maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Fluxograma não encontrado');
  return data;
}

/**
 * Exclui o fluxograma (decisão 208). O processo fica sem ele, e a tela mostra "Processo sem fluxograma". A página
 * pública não muda: ela mostra a versão publicada até alguém publicar o processo de novo.
 */
export async function excluir(id: string) {
  const { data, error } = await supabase().from('fluxogramas').delete().eq('tenant_id', TENANT_PADRAO).eq('id', id).select('processo_id');
  if (error) throw error;
  await tocar((data?.[0]?.processo_id as string | null) ?? null);
  return { ok: true };
}
