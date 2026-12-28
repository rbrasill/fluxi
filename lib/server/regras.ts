import 'server-only';
import { z } from 'zod';
import { MAX_PENDENCIAS, codigoDaRegra, transcricaoNumerada, type PerfilEntrevistado, type TipoRegra, type Turno } from '@/lib/entrevista/topicos';
import { textoPuro } from '@/lib/pop/texto-rico';
import { esquecerAcessos } from './acesso';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// Regras de negócio do processo (decisão 89). A Maia sugere as regras a partir das entrevistas de regras de
// negócio, cada uma com o trecho da fala de onde saiu; nada passa a valer sem confirmação. Quem confirma é a
// pessoa escolhida para o processo por um gestor ou administrador (pode ser a própria pessoa entrevistada) e os
// administradores. Só a regra confirmada ganha código (RN-01, RC-01). Regra escrita à mão por quem confirma já
// nasce confirmada.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const agora = () => new Date().toISOString();

export type SituacaoRegra = 'sugerida' | 'confirmada' | 'descartada' | 'arquivada';
type Linha = {
  id: string; processo_id: string; tipo: TipoRegra; texto: string; situacao: SituacaoRegra; numero: number | null; pop_id: string | null;
  origem: 'maia' | 'manual'; entrevista_id: string | null; trecho: string; trecho_ms: number | null;
  conflito_regra_id: string | null; conflito: string; perguntar_em: string | null; esclarecimento: string; esclarecimento_entrevista_id: string | null;
  criado_por: string | null; confirmada_por: string | null; confirmada_em: string | null; criado_em: string; atualizado_em: string;
  // Pedido de ajuste (decisão 108, migração 0026): vazio quando não há pedido.
  ajuste?: string; ajuste_por?: string | null; ajuste_em?: string | null;
  // Acesso restrito (decisão 190, migração 0043): só vale na regra confirmada.
  restrita?: boolean;
};
const CAMPOS = 'id, processo_id, tipo, texto, situacao, numero, pop_id, origem, entrevista_id, trecho, trecho_ms, conflito_regra_id, conflito, perguntar_em, esclarecimento, esclarecimento_entrevista_id, criado_por, confirmada_por, confirmada_em, criado_em, atualizado_em';

// --- A migração 0024 já está no banco? Enquanto não estiver, o app segue como antes, sem regras ---

/**
 * Confere no banco se um recurso existe: o "sim" vale para sempre, o "não" vale um minuto (não insiste a cada pedido). Quem
 * pergunta enquanto a conferência está em andamento espera a mesma resposta: antes, recebia um "não" que não era verdade,
 * e uma regra restrita podia passar por aberta logo depois de o servidor ligar (decisão 318).
 */
function conferirNoBanco(perguntar: () => Promise<boolean>) {
  let tem = false, conferidoEm = 0;
  let andando: Promise<boolean> | null = null;
  return async () => {
    if (tem) return true;
    if (andando) return andando;
    if (Date.now() - conferidoEm < 60_000) return false;
    conferidoEm = Date.now();
    // Sem resposta do banco: segue sem o recurso e confere de novo daqui a pouco.
    andando = perguntar().catch(() => false).then((r) => { tem = r; andando = null; return r; });
    return andando;
  };
}
/** Verdadeiro quando o banco já tem a finalidade das entrevistas e a tabela de regras (migração 0024). */
export const bancoTemRegras = conferirNoBanco(async () => {
  const [a, b] = await Promise.all([supabase().from('entrevistas').select('finalidade').limit(1), supabase().from('regras').select('id').limit(1)]);
  return !a.error && !b.error;
});
/** Verdadeiro quando o banco já guarda o pedido de ajuste das regras (migração 0026). */
export const bancoTemAjuste = conferirNoBanco(async () => !(await supabase().from('regras').select('ajuste').limit(1)).error);
/** Verdadeiro quando o banco já guarda o acesso restrito das regras (migração 0043). */
export const bancoTemRestricao = conferirNoBanco(async () => {
  const [a, b] = await Promise.all([supabase().from('regras').select('restrita').limit(1), supabase().from('regra_acessos').select('id').limit(1)]);
  return !a.error && !b.error;
});
/** Os campos da regra; com a migração 0026, também o pedido de ajuste; com a 0043, o acesso restrito. */
const campos = async () => {
  const [ajuste, restricao] = await Promise.all([bancoTemAjuste(), bancoTemRestricao()]);
  return `${CAMPOS}${ajuste ? ', ajuste, ajuste_por, ajuste_em' : ''}${restricao ? ', restrita' : ''}`;
};
const SEM_AJUSTE = { ajuste: '', ajuste_por: null, ajuste_em: null };

const MSG_SEM_BANCO = 'As regras de negócio ainda não estão ligadas neste ambiente (falta aplicar a migração 0024 no banco).';
async function exigirBanco() {
  if (!(await bancoTemRegras())) throw new ErroApi(503, MSG_SEM_BANCO, 'sem_regras');
}

// --- Acesso ---

type ProcessoDasRegras = { id: string; nome: string; arquivado_em: string | null; confirmador_regras_id: string | null };
async function processoDasRegras(id: string) {
  if (!UUID.test(id)) throw new ErroApi(404, 'Processo não encontrado');
  const { data, error } = await supabase().from('processos').select('id, nome, arquivado_em, confirmador_regras_id').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Processo não encontrado');
  return data as ProcessoDasRegras;
}

/** A pessoa nas regras: `papel_nas_regras` diz se o papel dela no processo permite propor e confirmar (decisão 180). */
/** `ve_pop`: se a pessoa vê o POP (o acesso restrito de um POP também vale na aba de regras). Sem ele, vê todos. */
/** `gere_regras`: gerencia os acessos do processo (Gestor), e por isso vê todas as regras e mexe no cadeado (decisão 190). */
export type QuemNasRegras = (Pessoa & { papel_nas_regras?: boolean; gere_regras?: boolean; ve_pop?: (popId: string) => boolean }) | null | undefined;
const vePop = (pessoa: QuemNasRegras, popId: string) => !pessoa?.ve_pop || pessoa.ve_pop(popId);

/**
 * Quem confirma, edita e descarta regras (decisão 180): o escolhido vence. Se há alguém escolhido para o processo, só
 * essa pessoa (e os administradores); sem ninguém escolhido, quem tem a capacidade no papel (Colaborador, Editor e
 * Gestor). Sem login (desenvolvimento), liberado.
 */
export const podeConfirmar = (pessoa: QuemNasRegras, processo: Pick<ProcessoDasRegras, 'confirmador_regras_id'>) =>
  !pessoa || pessoa.nivel === 'admin' || (processo.confirmador_regras_id ? processo.confirmador_regras_id === pessoa.id : !!pessoa.papel_nas_regras);

/** Quem propõe uma regra: quem confirma, e quem tem a capacidade no papel mesmo havendo outra pessoa escolhida para confirmar. */
export const podePropor = (pessoa: QuemNasRegras, processo: Pick<ProcessoDasRegras, 'confirmador_regras_id'>) =>
  podeConfirmar(pessoa, processo) || !!pessoa?.papel_nas_regras;

// --- Quem vê cada regra (decisão 190) ---
// A regra em revisão ainda não é do processo: só a vê quem trabalha nela (quem confirma, quem gerencia o processo, os
// administradores e quem a propôs). A regra confirmada nasce liberada para quem vê as regras do processo; com o
// cadeado, fica restrita a quem sempre vê (administradores, quem gerencia o processo e a pessoa escolhida para
// confirmar) e às pessoas e aos grupos da lista dela.

/** Vê todas as regras do processo e mexe no cadeado: administradores e quem gerencia os acessos do processo. */
export const gereRegras = (pessoa: QuemNasRegras) => !pessoa || pessoa.nivel === 'admin' || !!pessoa.gere_regras;

type ListaDaRegra = { pessoas: string[]; grupos: string[] };
/** A lista de quem vê cada regra restrita. */
async function listasDe(ids: string[]) {
  const listas = new Map<string, ListaDaRegra>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase().from('regra_acessos').select('regra_id, pessoa_id, grupo_id').eq('tenant_id', TENANT_PADRAO).in('regra_id', ids.slice(i, i + 150)).limit(5000);
    if (error) throw error;
    for (const l of (data ?? []) as { regra_id: string; pessoa_id: string | null; grupo_id: string | null }[]) {
      const x = listas.get(l.regra_id) ?? { pessoas: [], grupos: [] };
      if (l.pessoa_id) x.pessoas.push(l.pessoa_id); else if (l.grupo_id) x.grupos.push(l.grupo_id);
      listas.set(l.regra_id, x);
    }
  }
  return listas;
}
async function gruposDaPessoa(pessoaId: string) {
  const { data, error } = await supabase().from('grupo_pessoas').select('grupo_id').eq('pessoa_id', pessoaId);
  if (error) throw error;
  return new Set(((data ?? []) as { grupo_id: string }[]).map((x) => x.grupo_id));
}

/** Devolve a conferência "esta pessoa vê esta regra?", já com as listas das regras restritas lidas. */
async function visaoDe(pessoa: QuemNasRegras, processo: Pick<ProcessoDasRegras, 'confirmador_regras_id'>, linhas: Pick<Linha, 'id' | 'situacao' | 'restrita' | 'criado_por'>[]) {
  if (gereRegras(pessoa)) return () => true;
  const eu = pessoa!.id;
  const revisa = podeConfirmar(pessoa, processo);
  const escolhida = processo.confirmador_regras_id === eu;
  const restritas = escolhida ? [] : linhas.filter((l) => l.restrita && l.situacao !== 'sugerida').map((l) => l.id);
  const naLista = new Set<string>();
  if (restritas.length) {
    const [listas, grupos] = await Promise.all([listasDe(restritas), gruposDaPessoa(eu)]);
    for (const [id, x] of listas) if (x.pessoas.includes(eu) || x.grupos.some((g) => grupos.has(g))) naLista.add(id);
  }
  return (l: Pick<Linha, 'id' | 'situacao' | 'restrita' | 'criado_por'>) =>
    l.situacao === 'sugerida' ? revisa || l.criado_por === eu : !l.restrita || escolhida || naLista.has(l.id);
}
/** A regra que a pessoa não vê responde como se não existisse. */
async function exigirVisao(pessoa: QuemNasRegras, processo: ProcessoDasRegras, regra: Linha) {
  if (!(await visaoDe(pessoa, processo, [regra]))(regra)) throw new ErroApi(404, 'Regra não encontrada');
}

function exigirConfirmador(pessoa: QuemNasRegras, processo: ProcessoDasRegras) {
  if (processo.arquivado_em) throw new ErroApi(409, 'Este processo está arquivado.');
  if (podeConfirmar(pessoa, processo)) return;
  throw new ErroApi(403, processo.confirmador_regras_id
    ? 'Só quem foi escolhido para confirmar as regras deste processo, ou um administrador, pode fazer isso.'
    : 'Seu acesso não permite confirmar as regras deste processo.', 'nao_confirma');
}

async function carregar(id: string) {
  if (!UUID.test(id)) throw new ErroApi(404, 'Regra não encontrada');
  const { data, error } = await supabase().from('regras').select(await campos()).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Regra não encontrada');
  return data as unknown as Linha;
}

async function nomes(ids: (string | null | undefined)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map<string, string>();
  const { data, error } = await supabase().from('pessoas').select('id, nome').in('id', unicos);
  if (error) throw error;
  return new Map(((data ?? []) as { id: string; nome: string }[]).map((p) => [p.id, p.nome]));
}

type PopDoProcesso = { id: string; nome: string; identificacao: string | null; objetivo?: unknown };
const rotuloDoPop = (p: Pick<PopDoProcesso, 'nome' | 'identificacao'>) => (p.identificacao?.trim() ? `POP ${p.identificacao.trim()}` : p.nome);
async function popsDoProcesso(processoId: string, comObjetivo = false) {
  const { data, error } = await supabase().from('pops').select(`id, nome, identificacao${comObjetivo ? ', objetivo:conteudo->objetivo' : ''}`).eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).is('arquivado_em', null).order('criado_em');
  if (error) throw error;
  return (data ?? []) as unknown as PopDoProcesso[];
}

// --- A aba "Regras de negócio" do processo ---

/** Tudo o que a aba mostra: as regras para revisar e as confirmadas, quem confirma, os POPs e as conversas analisadas. */
export async function listar(processoId: string, pessoa?: QuemNasRegras) {
  const processo = await processoDasRegras(processoId);
  if (!(await bancoTemRegras())) return { disponivel: false as const, regras: [], confirmador: null, pode_confirmar: false, pode_propor: false, pode_pedir_ajuste: false, pode_restringir: false, pops: [], fontes: [] };
  const db = supabase();
  const [rs, es, pops] = await Promise.all([
    db.from('regras').select(await campos()).eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).in('situacao', ['sugerida', 'confirmada']).order('criado_em'),
    db.from('entrevistas').select('id, status, entrevistado_id, iniciada_em, criado_em, metricas').eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).eq('finalidade', 'regras').is('arquivado_em', null).order('criado_em', { ascending: false }),
    popsDoProcesso(processoId),
  ]);
  for (const r of [rs, es]) if (r.error) throw r.error;
  const todas = (rs.data ?? []) as unknown as Linha[];
  // Só o que a pessoa vê (decisão 190): a regra em revisão é de quem trabalha nela, e a restrita, de quem está na lista.
  const ve = await visaoDe(pessoa, processo, todas);
  const linhas = todas.filter(ve);
  const entrevistas = (es.data ?? []) as { id: string; status: string; entrevistado_id: string | null; iniciada_em: string | null; criado_em: string; metricas: { duracao_s?: number } | null }[];
  // Quantas sugestões cada conversa rendeu (inclusive as já confirmadas ou descartadas).
  const { data: contagem, error: e3 } = await db.from('regras').select('entrevista_id').eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).eq('origem', 'maia');
  if (e3) throw e3;
  const porEntrevista = new Map<string, number>();
  for (const c of (contagem ?? []) as { entrevista_id: string | null }[]) if (c.entrevista_id) porEntrevista.set(c.entrevista_id, (porEntrevista.get(c.entrevista_id) ?? 0) + 1);
  const quem = await nomes([processo.confirmador_regras_id, ...entrevistas.map((e) => e.entrevistado_id), ...linhas.flatMap((l) => [l.criado_por, l.confirmada_por, l.ajuste_por])]);
  // As conversas citadas pelas regras podem estar arquivadas ou ser de outra finalidade: busca o nome de quem falou.
  const idsEntrevistas = [...new Set(linhas.flatMap((l) => [l.entrevista_id, l.esclarecimento_entrevista_id]).filter((x): x is string => !!x))];
  const donos = new Map<string, string | null>(entrevistas.map((e) => [e.id, e.entrevistado_id]));
  const faltam = idsEntrevistas.filter((id) => !donos.has(id));
  if (faltam.length) {
    const { data } = await db.from('entrevistas').select('id, entrevistado_id').in('id', faltam);
    for (const e of (data ?? []) as { id: string; entrevistado_id: string | null }[]) donos.set(e.id, e.entrevistado_id);
    const mais = await nomes([...donos.values()]);
    for (const [k, v] of mais) quem.set(k, v);
  }
  const entrevistado = (id: string | null) => (id ? quem.get(donos.get(id) ?? '') ?? null : null);
  const porId = new Map(linhas.map((l) => [l.id, l]));
  const popPorId = new Map(pops.map((p) => [p.id, p]));
  return {
    disponivel: true as const,
    confirmador: processo.confirmador_regras_id ? { id: processo.confirmador_regras_id, nome: quem.get(processo.confirmador_regras_id) ?? 'Pessoa não encontrada' } : null,
    pode_confirmar: podeConfirmar(pessoa, processo) && !processo.arquivado_em,
    // Propõe uma regra para quem confirma revisar (quem confirma escreve a regra já confirmada).
    pode_propor: podePropor(pessoa, processo) && !processo.arquivado_em,
    pode_pedir_ajuste: await bancoTemAjuste(),
    // O cadeado das regras confirmadas: quem gerencia os acessos do processo e os administradores.
    pode_restringir: gereRegras(pessoa) && !processo.arquivado_em && (await bancoTemRestricao()),
    pops: pops.filter((p) => vePop(pessoa, p.id)).map((p) => ({ id: p.id, rotulo: rotuloDoPop(p) })),
    fontes: entrevistas.map((e) => ({ id: e.id, status: e.status, entrevistado: quem.get(e.entrevistado_id ?? '') ?? null, quando: e.iniciada_em ?? e.criado_em, duracao_s: e.metricas?.duracao_s ?? 0, sugestoes: porEntrevista.get(e.id) ?? 0 })),
    regras: linhas.map((l) => {
      const conflitante = l.conflito_regra_id ? porId.get(l.conflito_regra_id) : null;
      const pop = l.pop_id ? popPorId.get(l.pop_id) : null;
      return {
        id: l.id, tipo: l.tipo, texto: l.texto, situacao: l.situacao, codigo: codigoDaRegra(l.tipo, l.numero), origem: l.origem,
        restrita: l.situacao === 'confirmada' && !!l.restrita,
        // O POP que a pessoa não vê aparece sem o nome.
        pop: pop ? { id: pop.id, rotulo: vePop(pessoa, pop.id) ? rotuloDoPop(pop) : 'POP com acesso restrito' } : null,
        entrevista: l.entrevista_id ? { id: l.entrevista_id, entrevistado: entrevistado(l.entrevista_id) } : null,
        trecho: l.trecho, trecho_ms: l.trecho_ms,
        // O conflito só vale enquanto a outra regra está confirmada.
        // O conflito com uma regra que a pessoa não vê não aparece (o texto dele conta o que a outra regra diz).
        conflito: l.conflito && (!l.conflito_regra_id || conflitante?.situacao === 'confirmada') ? { codigo: conflitante ? codigoDaRegra(conflitante.tipo, conflitante.numero) : '', texto: l.conflito } : null,
        perguntar: !!l.perguntar_em,
        esclarecimento: l.esclarecimento ? { texto: l.esclarecimento, de: entrevistado(l.esclarecimento_entrevista_id) } : null,
        criado_por: quem.get(l.criado_por ?? '') ?? null, confirmada_por: quem.get(l.confirmada_por ?? '') ?? null, confirmada_em: l.confirmada_em, criado_em: l.criado_em,
        ajuste: l.ajuste ? { texto: l.ajuste, por: quem.get(l.ajuste_por ?? '') ?? null, em: l.ajuste_em ?? null } : null,
      };
    }),
  };
}

// --- O documento das regras em PDF (decisão 107) ---

export type DocumentoDasRegras = {
  processo: string; organizacao: string | null; area: string | null; emitido_em: string;
  regras: { codigo: string; tipo: TipoRegra; numero: number; texto: string; aplica: string | null }[];
  historico: {
    confirmador: string | null;
    maia: number; manuais: number;
    entrevistas: { entrevistado: string | null; quando: string }[];
    confirmacoes: { nome: string; total: number }[];
    ultima_confirmacao: string | null;
    pendentes: number;
  };
};

/** As regras confirmadas do processo, na ordem do código, e um resumo de onde vieram e de quem confirmou. */
export async function documento(processoId: string, pessoa?: QuemNasRegras): Promise<DocumentoDasRegras> {
  await exigirBanco();
  const d = await listar(processoId, pessoa); // só as regras que a pessoa vê
  const { data, error } = await supabase().from('processos').select('nome, area:areas(nome, organizacao:organizacoes(nome))').eq('tenant_id', TENANT_PADRAO).eq('id', processoId).maybeSingle();
  if (error) throw error;
  const p = data as unknown as { nome: string; area: { nome: string; organizacao: { nome: string } | null } | null } | null;
  const confirmadas = d.regras.filter((r) => r.situacao === 'confirmada');
  if (!confirmadas.length) throw new ErroApi(409, 'Este processo ainda não tem regras confirmadas para gerar o PDF.');
  const numeroDe = (codigo: string) => Number(codigo.split('-')[1] ?? 0);
  const ordemTipo = { negocio: 0, comportamento: 1, definicao: 2 } as Record<TipoRegra, number>;
  const porPessoa = new Map<string, number>();
  for (const r of confirmadas) if (r.confirmada_por) porPessoa.set(r.confirmada_por, (porPessoa.get(r.confirmada_por) ?? 0) + 1);
  const datas = confirmadas.map((r) => r.confirmada_em).filter((x): x is string => !!x).sort();
  const usadas = new Set(confirmadas.map((r) => r.entrevista?.id).filter(Boolean));
  return {
    processo: p?.nome ?? '', area: p?.area?.nome ?? null, organizacao: p?.area?.organizacao?.nome ?? null, emitido_em: agora(),
    regras: confirmadas
      .map((r) => ({ codigo: r.codigo, tipo: r.tipo, numero: numeroDe(r.codigo), texto: r.texto, aplica: r.pop?.rotulo ?? null }))
      .sort((a, b) => ordemTipo[a.tipo] - ordemTipo[b.tipo] || a.numero - b.numero),
    historico: {
      confirmador: d.confirmador?.nome ?? null,
      maia: confirmadas.filter((r) => r.origem === 'maia').length,
      manuais: confirmadas.filter((r) => r.origem === 'manual').length,
      entrevistas: d.fontes.filter((f) => usadas.has(f.id)).map((f) => ({ entrevistado: f.entrevistado, quando: f.quando })),
      confirmacoes: [...porPessoa].map(([nome, total]) => ({ nome, total })).sort((a, b) => b.total - a.total),
      ultima_confirmacao: datas.at(-1) ?? null,
      pendentes: d.regras.filter((r) => r.situacao === 'sugerida').length,
    },
  };
}

// --- Escolher quem confirma (gestores e administradores; a rota confere) ---

export const ConfirmadorSchema = z.object({ pessoa: z.string().regex(UUID, 'Pessoa inválida.').nullable() });

export async function definirConfirmador(processoId: string, d: z.infer<typeof ConfirmadorSchema>) {
  await exigirBanco();
  const processo = await processoDasRegras(processoId);
  if (processo.arquivado_em) throw new ErroApi(409, 'Este processo está arquivado.');
  if (d.pessoa) {
    const { data, error } = await supabase().from('pessoas').select('id').eq('id', d.pessoa).maybeSingle();
    if (error) throw error;
    if (!data) throw new ErroApi(404, 'A pessoa escolhida não está mais cadastrada.');
  }
  const { error } = await supabase().from('processos').update({ confirmador_regras_id: d.pessoa }).eq('tenant_id', TENANT_PADRAO).eq('id', processoId);
  if (error) throw error;
  esquecerAcessos(); // quem confirma passa a ver as regras do processo (decisão 179)
  return { ok: true as const };
}

// --- Criar, editar, confirmar, descartar, arquivar ---

const Texto = z.string().trim().min(3, 'Escreva a regra.').max(600, 'A regra pode ter até 600 caracteres.');
const Tipo = z.enum(['negocio', 'comportamento', 'definicao']);
// O banco ainda não aceita o tipo "definicao" (falta a migração 0025): o check da tabela recusa com 23514.
const MSG_SEM_DEFINICAO = 'O tipo Definição ainda não está ligado neste ambiente (falta aplicar a migração 0025 no banco).';
const semDefinicao = (e: { code?: string } | null | undefined, tipo: TipoRegra) => tipo === 'definicao' && e?.code === '23514';
const PopId = z.string().regex(UUID, 'POP inválido.').nullable();
export const NovaRegraSchema = z.object({ texto: Texto, tipo: Tipo, pop_id: PopId.optional() });
export const AlteracaoSchema = z.object({
  texto: Texto.optional(), tipo: Tipo.optional(), pop_id: PopId.optional(),
  acao: z.enum(['confirmar', 'descartar', 'arquivar', 'perguntar', 'nao_perguntar', 'pedir_ajuste']).optional(),
  ajuste: z.string().trim().min(3, 'Diga o que precisa ajustar.').max(500).optional(),
});

async function conferirPop(processoId: string, popId: string | null | undefined, pessoa?: QuemNasRegras, atual?: string | null) {
  if (!popId) return null;
  // Ligar a regra a um POP que a pessoa não vê: recusa como se o POP não fosse do processo (manter o que já estava, pode).
  if (popId !== atual && !vePop(pessoa, popId)) throw new ErroApi(400, 'Esse POP não é deste processo.');
  const { data, error } = await supabase().from('pops').select('id').eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).eq('id', popId).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(400, 'Esse POP não é deste processo.');
  return popId;
}

/** O próximo número do tipo no processo. Dois confirmando ao mesmo tempo: o índice único recusa e a chamada tenta de novo. */
async function proximoNumero(processoId: string, tipo: TipoRegra) {
  const { data, error } = await supabase().from('regras').select('numero').eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).eq('tipo', tipo).not('numero', 'is', null).order('numero', { ascending: false }).limit(1);
  if (error) throw error;
  return (((data ?? [])[0] as { numero: number } | undefined)?.numero ?? 0) + 1;
}
async function comNumero<T>(processoId: string, tipo: TipoRegra, gravar: (numero: number) => PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }>) {
  for (let tentativa = 0; ; tentativa++) {
    const { data, error } = await gravar(await proximoNumero(processoId, tipo));
    if (!error) return data;
    if (semDefinicao(error, tipo)) throw new ErroApi(503, MSG_SEM_DEFINICAO, 'sem_definicao');
    if (error.code !== '23505' || tentativa >= 3) throw error;
  }
}

/**
 * Regra escrita à mão. Por quem confirma: já nasce confirmada, com código. Por quem só propõe (há outra pessoa
 * escolhida para confirmar, decisão 180): entra em "Para revisar", como as sugestões da Maia.
 */
export async function criar(processoId: string, d: z.infer<typeof NovaRegraSchema>, pessoa?: QuemNasRegras) {
  await exigirBanco();
  const processo = await processoDasRegras(processoId);
  if (!podeConfirmar(pessoa, processo) && podePropor(pessoa, processo)) {
    if (processo.arquivado_em) throw new ErroApi(409, 'Este processo está arquivado.');
    const pop = await conferirPop(processoId, d.pop_id, pessoa);
    const { data: nova, error } = await supabase().from('regras')
      .insert({ tenant_id: TENANT_PADRAO, processo_id: processoId, tipo: d.tipo, texto: d.texto, situacao: 'sugerida', pop_id: pop, origem: 'manual', criado_por: pessoa?.id ?? null })
      .select('id').single();
    if (semDefinicao(error, d.tipo)) throw new ErroApi(503, MSG_SEM_DEFINICAO, 'sem_definicao');
    if (error) throw error;
    return { id: (nova as { id: string }).id, codigo: '', proposta: true as const };
  }
  exigirConfirmador(pessoa, processo);
  const pop_id = await conferirPop(processoId, d.pop_id, pessoa);
  const data = await comNumero(processoId, d.tipo, (numero) => supabase().from('regras')
    .insert({ tenant_id: TENANT_PADRAO, processo_id: processoId, tipo: d.tipo, texto: d.texto, situacao: 'confirmada', numero, pop_id, origem: 'manual', criado_por: pessoa?.id ?? null, confirmada_por: pessoa?.id ?? null, confirmada_em: agora() })
    .select('id, numero').single());
  const r = data as unknown as { id: string; numero: number };
  return { id: r.id, codigo: codigoDaRegra(d.tipo, r.numero) };
}

/** Edita o texto, o tipo ou a que se aplica, e muda a situação (confirmar, descartar, arquivar, perguntar na próxima entrevista). */
export async function alterar(id: string, d: z.infer<typeof AlteracaoSchema>, pessoa?: QuemNasRegras) {
  await exigirBanco();
  const regra = await carregar(id);
  const processo = await processoDasRegras(regra.processo_id);
  exigirConfirmador(pessoa, processo);
  await exigirVisao(pessoa, processo, regra); // quem confirma pelo papel não mexe na regra restrita que não vê
  if (regra.situacao === 'descartada' || regra.situacao === 'arquivada') throw new ErroApi(409, 'Esta regra não está mais na lista.');
  const dados: Partial<Linha> = { atualizado_em: agora() };
  if (d.texto !== undefined) dados.texto = d.texto;
  if (d.pop_id !== undefined) dados.pop_id = await conferirPop(regra.processo_id, d.pop_id, pessoa, regra.pop_id);
  const tipo = d.tipo ?? regra.tipo;
  if (d.tipo !== undefined) dados.tipo = d.tipo;
  // Editar, confirmar ou descartar uma regra com ajuste pedido resolve o pedido (decisão 108).
  if (regra.ajuste && d.acao !== 'pedir_ajuste' && d.acao !== 'perguntar' && d.acao !== 'nao_perguntar') Object.assign(dados, SEM_AJUSTE);
  const db = supabase();
  const gravar = (extra: Partial<Linha> = {}) => db.from('regras').update({ ...dados, ...extra }).eq('tenant_id', TENANT_PADRAO).eq('id', id).select('id, numero').single();
  let numero = regra.numero;
  if (d.acao === 'confirmar') {
    if (regra.situacao === 'confirmada') throw new ErroApi(409, 'Esta regra já está confirmada.');
    const r = await comNumero(regra.processo_id, tipo, (n) => gravar({ situacao: 'confirmada', numero: n, confirmada_por: pessoa?.id ?? null, confirmada_em: agora(), perguntar_em: null }));
    numero = (r as { numero: number }).numero;
  } else if (d.acao === 'descartar') {
    if (regra.situacao !== 'sugerida') throw new ErroApi(409, 'Só uma regra sugerida pode ser descartada. Para tirar uma regra confirmada, arquive.');
    const { error } = await gravar({ situacao: 'descartada', perguntar_em: null });
    if (error) throw error;
  } else if (d.acao === 'arquivar') {
    if (regra.situacao !== 'confirmada') throw new ErroApi(409, 'Só uma regra confirmada pode ser arquivada.');
    const { error } = await gravar({ situacao: 'arquivada' });
    if (error) throw error;
  } else if (d.acao === 'pedir_ajuste') {
    if (!(await bancoTemAjuste())) throw new ErroApi(503, 'O pedido de ajuste ainda não está ligado neste ambiente (falta aplicar a migração 0026 no banco).', 'sem_ajuste');
    if (regra.situacao !== 'sugerida') throw new ErroApi(409, 'Só uma regra em revisão pode receber pedido de ajuste. Para mudar uma regra confirmada, edite.');
    if (!d.ajuste) throw new ErroApi(400, 'Diga o que precisa ajustar.');
    const { error } = await gravar({ ajuste: d.ajuste, ajuste_por: pessoa?.id ?? null, ajuste_em: agora() });
    if (error) throw error;
  } else if (d.acao === 'perguntar' || d.acao === 'nao_perguntar') {
    if (regra.situacao !== 'sugerida') throw new ErroApi(409, 'Só uma regra em revisão vai para a próxima entrevista.');
    const { error } = await gravar({ perguntar_em: d.acao === 'perguntar' ? agora() : null });
    if (error) throw error;
  } else if (regra.situacao === 'confirmada' && d.tipo !== undefined && d.tipo !== regra.tipo) {
    // Mudou de tipo depois de confirmada: ganha o próximo número do tipo novo (o antigo não é reaproveitado).
    const r = await comNumero(regra.processo_id, tipo, (n) => gravar({ numero: n }));
    numero = (r as { numero: number }).numero;
  } else {
    const { error } = await gravar();
    if (semDefinicao(error, tipo)) throw new ErroApi(503, MSG_SEM_DEFINICAO, 'sem_definicao');
    if (error) throw error;
  }
  return { ok: true as const, codigo: codigoDaRegra(tipo, d.acao === 'confirmar' || regra.situacao === 'confirmada' ? numero : null) };
}

/** A conversa e o ponto da fala de onde a regra saiu, para ouvir o trecho. */
export async function trechoDaRegra(id: string, pessoa?: QuemNasRegras) {
  await exigirBanco();
  const regra = await carregar(id);
  await exigirVisao(pessoa, await processoDasRegras(regra.processo_id), regra);
  if (!regra.entrevista_id || regra.trecho_ms === null) throw new ErroApi(404, 'Esta regra não tem um trecho de conversa para ouvir.');
  return { entrevista_id: regra.entrevista_id, ms: regra.trecho_ms };
}

// --- O cadeado: quem vê cada regra confirmada (decisão 190) ---

const MSG_SEM_RESTRICAO = 'O acesso restrito das regras ainda não está ligado neste ambiente (falta aplicar a migração 0043 no banco).';
const Ids = (max: number) => z.array(z.string().regex(UUID)).max(max);
/** `pessoas` e `grupos`: a lista inteira de quem vê a regra restrita; sem eles, a lista fica como está. */
export const AcessoDaRegraSchema = z.object({ restrita: z.boolean(), pessoas: Ids(300).optional(), grupos: Ids(100).optional() });
export const AcessoDeTodasSchema = z.object({ restrita: z.boolean() });

async function exigirGestaoDasRegras(pessoa: QuemNasRegras, processo: ProcessoDasRegras) {
  await exigirBanco();
  if (!(await bancoTemRestricao())) throw new ErroApi(503, MSG_SEM_RESTRICAO, 'sem_restricao');
  if (!gereRegras(pessoa)) throw new ErroApi(403, 'Só quem gerencia os acessos do processo, ou um administrador, muda quem vê as regras.');
  if (processo.arquivado_em) throw new ErroApi(409, 'Este processo está arquivado.');
}

/** Quem vê a regra, para a janela do cadeado: a lista dela, quem dá para adicionar e quem sempre vê. */
export async function acessoDaRegra(id: string, pessoa?: QuemNasRegras) {
  const regra = await carregar(id);
  const processo = await processoDasRegras(regra.processo_id);
  await exigirGestaoDasRegras(pessoa, processo);
  const db = supabase();
  const [lista, ps, gs] = await Promise.all([
    listasDe([id]),
    db.from('pessoas').select('id, nome, email, nivel').eq('tenant_id', TENANT_PADRAO).order('nome').limit(5000),
    db.from('grupos').select('id, nome, padrao').eq('tenant_id', TENANT_PADRAO).order('nome').limit(1000),
  ]);
  for (const r of [ps, gs]) if (r.error) throw r.error;
  const pessoas = (ps.data ?? []) as { id: string; nome: string; email: string; nivel: string }[];
  const grupos = ((gs.data ?? []) as { id: string; nome: string; padrao: boolean }[]).filter((g) => !g.padrao); // "Todas as pessoas" seria liberar a regra
  const x = lista.get(id) ?? { pessoas: [], grupos: [] };
  const naLista = { pessoas: new Set(x.pessoas), grupos: new Set(x.grupos) };
  const confirmador = pessoas.find((p) => p.id === processo.confirmador_regras_id);
  // Administradores e quem confirma já veem: não entram na lista de quem dá para adicionar.
  const jaVe = (p: { id: string; nivel: string }) => p.nivel === 'admin' || p.id === processo.confirmador_regras_id;
  return {
    id, codigo: codigoDaRegra(regra.tipo, regra.numero), texto: regra.texto, restrita: regra.situacao === 'confirmada' && !!regra.restrita,
    confirmador: confirmador?.nome ?? null,
    pessoas: pessoas.filter((p) => naLista.pessoas.has(p.id)).map((p) => ({ id: p.id, nome: p.nome, email: p.email })),
    grupos: grupos.filter((g) => naLista.grupos.has(g.id)).map((g) => ({ id: g.id, nome: g.nome })),
    disponiveis: {
      pessoas: pessoas.filter((p) => !naLista.pessoas.has(p.id) && !jaVe(p)).map((p) => ({ id: p.id, nome: p.nome, email: p.email })),
      grupos: grupos.filter((g) => !naLista.grupos.has(g.id)).map((g) => ({ id: g.id, nome: g.nome })),
    },
  };
}

/** Fecha ou abre o cadeado de uma regra confirmada e, se vier a lista, troca quem a vê. */
export async function definirAcessoDaRegra(id: string, d: z.infer<typeof AcessoDaRegraSchema>, pessoa?: QuemNasRegras) {
  const regra = await carregar(id);
  const processo = await processoDasRegras(regra.processo_id);
  await exigirGestaoDasRegras(pessoa, processo);
  if (regra.situacao !== 'confirmada') throw new ErroApi(409, 'Só uma regra confirmada pode ter o acesso restrito.');
  const db = supabase();
  if (d.pessoas || d.grupos) {
    const atual = (await listasDe([id])).get(id) ?? { pessoas: [], grupos: [] };
    const trocar = async (coluna: 'pessoa_id' | 'grupo_id', antes: string[], depois: string[] | undefined) => {
      if (!depois) return;
      const novos = [...new Set(depois)].filter((x) => !antes.includes(x)), saem = antes.filter((x) => !depois.includes(x));
      if (saem.length) {
        const { error } = await db.from('regra_acessos').delete().eq('tenant_id', TENANT_PADRAO).eq('regra_id', id).in(coluna, saem);
        if (error) throw error;
      }
      if (novos.length) {
        const { error } = await db.from('regra_acessos').insert(novos.map((x) => ({ tenant_id: TENANT_PADRAO, regra_id: id, [coluna]: x, criado_por_id: pessoa?.id ?? null })));
        // A pessoa ou o grupo não existe mais (ou é de outro cliente): recusa sem gravar pela metade o resto.
        if (error?.code === '23503') throw new ErroApi(400, 'Uma das pessoas ou um dos grupos escolhidos não está mais cadastrado.');
        if (error && error.code !== '23505') throw error;
      }
    };
    await trocar('pessoa_id', atual.pessoas, d.pessoas);
    await trocar('grupo_id', atual.grupos, d.grupos);
  }
  if (!!regra.restrita !== d.restrita) {
    const { error } = await db.from('regras').update({ restrita: d.restrita }).eq('tenant_id', TENANT_PADRAO).eq('id', id);
    if (error) throw error;
  }
  return acessoDaRegra(id, pessoa);
}

/** Fecha ou abre o cadeado de todas as regras confirmadas do processo de uma vez. As listas de cada regra ficam. */
export async function definirAcessoDeTodas(processoId: string, d: z.infer<typeof AcessoDeTodasSchema>, pessoa?: QuemNasRegras) {
  const processo = await processoDasRegras(processoId);
  await exigirGestaoDasRegras(pessoa, processo);
  const { data, error } = await supabase().from('regras').update({ restrita: d.restrita })
    .eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).eq('situacao', 'confirmada').eq('restrita', !d.restrita).select('id');
  if (error) throw error;
  return { ok: true as const, alteradas: (data ?? []).length };
}

/**
 * As regras à espera de quem está logado (decisão 108), para o aviso e o selo do menu: as sugestões dos processos
 * em que a pessoa confirma e, para administradores, as dos processos sem ninguém escolhido. Regra com ajuste pedido
 * sai da fila de quem confirma e vai para os administradores, que resolvem editando.
 */
export async function paraRevisar(pessoa?: Pessoa | null) {
  if (!(await bancoTemRegras())) return [];
  const comAjuste = await bancoTemAjuste();
  const { data, error } = await supabase().from('regras')
    .select(`processo_id${comAjuste ? ', ajuste' : ''}, processo:processos(id, nome, arquivado_em, confirmador_regras_id)`)
    .eq('tenant_id', TENANT_PADRAO).eq('situacao', 'sugerida');
  if (error) throw error;
  const admin = !pessoa || pessoa.nivel === 'admin';
  const porProcesso = new Map<string, { id: string; nome: string; sugeridas: number; ajustes: number }>();
  for (const l of (data ?? []) as unknown as { ajuste?: string; processo: ProcessoDasRegras | null }[]) {
    const p = l.processo;
    if (!p || p.arquivado_em) continue;
    const x = porProcesso.get(p.id) ?? { id: p.id, nome: p.nome, sugeridas: 0, ajustes: 0 };
    if (l.ajuste) {
      if (admin) x.ajustes++;
    } else if (!pessoa || p.confirmador_regras_id === pessoa.id || (admin && !p.confirmador_regras_id)) {
      x.sugeridas++;
    }
    porProcesso.set(p.id, x);
  }
  return [...porProcesso.values()].filter((x) => x.sugeridas + x.ajustes > 0).sort((a, b) => b.sugeridas + b.ajustes - (a.sugeridas + a.ajustes));
}

// --- O que a Maia leva para a entrevista de regras e o que a análise devolve ---

export type RegrasParaAMaia = {
  confirmadas: { id: string; codigo: string; texto: string }[];
  /** As dúvidas marcadas com "Perguntar na próxima entrevista". */
  duvidas: { id: string; texto: string; conflito: string }[];
};

/** Quais regras confirmadas vão para a Maia: as disponíveis e as de acesso restrito que a pessoa escolheu (decisão 320). */
export type RegrasNaGeracao = {
  /** As confirmadas sem acesso restrito. Entram por padrão. */
  disponiveis?: boolean;
  /** As de acesso restrito escolhidas, uma a uma, por quem gera. Só entram as que essa pessoa vê. */
  restritas?: string[];
  /** Quem gera, para conferir se vê cada regra restrita escolhida. */
  pessoa?: QuemNasRegras;
};

const MSG_REGRA_ESCOLHIDA = 'Uma das regras de acesso restrito escolhidas não está mais disponível para você. Feche esta janela e abra de novo.';

/**
 * As regras confirmadas do processo, para a Maia montar as etapas (decisão 318) e desenhar o fluxograma (decisão 319): as
 * mesmas da aba "Regras do processo", vindas de uma conversa ou escritas à mão. As de acesso restrito ficam de fora, porque
 * as etapas e o fluxograma são vistos por todo o processo e podem ser publicados. Só entra a restrita que a pessoa
 * escolheu ao gerar e que ela mesma vê (decisão 320): a escolha de uma regra que ela não vê, ou que deixou de existir, é
 * recusada, com a mesma mensagem nos dois casos. Se não der para saber quais são restritas, a consulta falha em vez de
 * deixar passar.
 */
export async function regrasConfirmadas(processoId: string, quais: RegrasNaGeracao = {}): Promise<{ codigo: string; texto: string }[]> {
  const disponiveis = quais.disponiveis ?? true, escolhidas = new Set(quais.restritas ?? []);
  if (!(await bancoTemRegras())) { if (escolhidas.size) throw new ErroApi(409, MSG_REGRA_ESCOLHIDA, 'regra_restrita'); return []; }
  const ler = (colunas: string) => supabase().from('regras').select(colunas).eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).eq('situacao', 'confirmada').order('tipo').order('numero');
  let { data, error } = await ler('id, tipo, numero, texto, situacao, criado_por, restrita');
  if (error?.code === '42703') ({ data, error } = await ler('id, tipo, numero, texto, situacao, criado_por')); // antes da migração 0043 não há regra restrita
  if (error) throw error;
  const linhas = (data ?? []) as unknown as Pick<Linha, 'id' | 'tipo' | 'numero' | 'texto' | 'situacao' | 'criado_por' | 'restrita'>[];
  if (escolhidas.size) {
    // Só a regra ainda restrita é conferida: a escolhida que deixou de ser restrita entra direto, porque todo o processo já a vê.
    const restritas = linhas.filter((l) => l.restrita && escolhidas.has(l.id));
    const ve = restritas.length ? await visaoDe(quais.pessoa, await processoDasRegras(processoId), restritas) : () => true;
    const confirmadas = new Set(linhas.map((l) => l.id));
    if ([...escolhidas].some((id) => !confirmadas.has(id)) || restritas.some((l) => !ve(l))) throw new ErroApi(409, MSG_REGRA_ESCOLHIDA, 'regra_restrita');
  }
  return linhas.filter((r) => escolhidas.has(r.id) || (!r.restrita && disponiveis))
    .map((r) => ({ codigo: codigoDaRegra(r.tipo, r.numero), texto: r.texto.replace(/\s+/g, ' ').trim() }));
}

/** A lista das regras confirmadas em texto, como vai para a Maia; vazio se não há nenhuma para mandar. */
export async function blocoDasRegrasConfirmadas(processoId: string, quais: RegrasNaGeracao = {}) {
  if (quais.disponiveis === false && !quais.restritas?.length) return '';
  const regras = await regrasConfirmadas(processoId, quais);
  return regras.length ? `<regras_confirmadas>\n${regras.map((r) => `${r.codigo}: ${r.texto}`).join('\n')}\n</regras_confirmadas>` : '';
}

/** As regras já confirmadas do processo e as dúvidas a esclarecer, para a Maia e para a análise. */
export async function regrasParaAMaia(processoId: string): Promise<RegrasParaAMaia> {
  const { data, error } = await supabase().from('regras').select(CAMPOS).eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).in('situacao', ['sugerida', 'confirmada']).order('criado_em');
  if (error) throw error;
  const linhas = (data ?? []) as Linha[];
  const porId = new Map(linhas.map((l) => [l.id, l]));
  return {
    confirmadas: linhas.filter((l) => l.situacao === 'confirmada').slice(0, 60).map((l) => ({ id: l.id, codigo: codigoDaRegra(l.tipo, l.numero), texto: l.texto })),
    duvidas: linhas.filter((l) => l.situacao === 'sugerida' && l.perguntar_em).slice(0, 10).map((l) => {
      const outra = l.conflito_regra_id ? porId.get(l.conflito_regra_id) : null;
      return { id: l.id, texto: l.texto, conflito: [outra && `Outra regra do processo diz: "${outra.texto}"`, l.conflito].filter(Boolean).join(' ') };
    }),
  };
}

/**
 * A conferência de cada pergunta candidata a pendência contra a conversa inteira (decisão 157): o que a pessoa já
 * disse sobre o assunto e o que ainda falta. Vem antes da lista de pendências, para a análise conferir antes de
 * perguntar: a pergunta que a conversa já respondeu ("falta" vazio) não vira pendência.
 */
export const ConferenciaDePendenciasSchema = z.array(z.object({
  pergunta: z.string().describe('A pergunta, pedindo só o que falta'),
  ja_dito: z.string().describe('O que a pessoa já disse sobre o assunto em qualquer ponto da conversa, em uma frase; vazio se nada'),
  falta: z.string().describe('O que ainda falta saber, em uma frase; vazio se o que ela disse já responde a pergunta'),
})).describe('Uma entrada para cada pergunta candidata a pendência, conferida contra a conversa inteira');
export type ConferenciaDePendencias = z.infer<typeof ConferenciaDePendenciasSchema>;

/** A instrução da conferência, igual nas duas análises (processo e regras). */
export const INSTRUCAO_CONFERENCIA = `Conferência antes de fechar a lista: para cada pergunta candidata a pendência, releia a conversa inteira e preencha uma entrada em "conferencia_pendencias". A resposta pode estar longe da pergunta: em uma correção que a pessoa fez enquanto a entrevistadora recapitulava, em um "sim" ou "correto" dado a uma recapitulação, ou espalhada em mais de uma fala. Em "ja_dito", escreva o que a pessoa já disse sobre o assunto (vazio se nada); em "falta", o que ainda falta saber (vazio se o que ela disse já responde). Se "ja_dito" responde a pergunta, "falta" fica vazio e a pergunta não entra em "pendencias". Se responde só em parte, a pergunta pede só o que falta e parte do que já foi dito, sem perguntar de novo o que a pessoa já respondeu ("Depois do dia a mais de prazo, o pedido é cancelado?", e não "O que acontece quando o prazo vence?"). Pergunta com duas partes em que uma já foi respondida fica só com a outra. "pendencias" traz, na mesma ordem, só as perguntas com "falta" preenchido.`;

/** As pendências que passam na conferência: só as perguntas em que ainda falta alguma coisa. Sem conferência (formato antigo), vale a lista. */
export function pendenciasConferidas(r: { pendencias: string[]; conferencia_pendencias?: ConferenciaDePendencias | null }) {
  const c = r.conferencia_pendencias;
  return c?.length ? c.filter((x) => x.falta.trim() && x.pergunta.trim()).map((x) => x.pergunta) : r.pendencias;
}

// --- Como a Maia conduziu a conversa (decisão 267): avaliado na mesma análise do fim, para os indicadores do painel ---

export const PedidoConduzidoSchema = z.enum(['sim', 'em_parte', 'nao', 'sem_pedido']).describe('sim: perguntou sobre todos os pontos do "Pedido de quem convidou"; em_parte: sobre alguns; nao: sobre nenhum; sem_pedido: o bloco <processo> não traz pedido');
export const RecadosFeitosSchema = z.array(z.object({
  numero: z.number().int().describe('O número da pergunta em <recados>'),
  feito: z.boolean().describe('Verdadeiro quando a entrevistadora fez essa pergunta à pessoa, com essas ou outras palavras'),
})).describe('Uma entrada para cada pergunta de <recados>; vazio se não há o bloco');

/** O pedido e os recados: valem para as duas finalidades. */
export const INSTRUCAO_CONDUCAO = `"pedido": quando o bloco <processo> traz "Pedido de quem convidou", "sim" se a entrevistadora perguntou de forma direta sobre todos os pontos dele, "em_parte" se perguntou sobre alguns e "nao" se não perguntou sobre nenhum; sem pedido, "sem_pedido". Conta só o que ela perguntou ou pediu para a pessoa confirmar: o assunto que a pessoa trouxe sozinha, sem a entrevistadora voltar a ele, não conta. "recados": só quando vier o bloco <recados>, com as perguntas que um supervisor passou à entrevistadora durante a conversa; para cada uma, "feito" verdadeiro se ela fez a pergunta à pessoa, com essas ou outras palavras, e falso se não fez. Sem o bloco, "recados" fica vazio.`;

/** As perguntas do supervisor que chegaram à Maia, numeradas, para a análise dizer quais ela fez (decisão 267). */
export const blocoDosRecados = (recados: string[]) => (recados.length
  ? `<recados>\nPerguntas que o supervisor passou à entrevistadora durante a conversa, sem a pessoa saber:\n${recados.map((r, i) => `${i + 1}. ${r.replace(/\s+/g, ' ').trim()}`).join('\n')}\n</recados>`
  : '');

export const AnaliseRegrasSchema = z.object({
  entrevistado: z.object({
    area: z.string().describe('A área ou o setor da pessoa entrevistada, como ela disse; vazio se ela não disse'),
    funcao: z.string().describe('O que ela faz: o cargo e as atividades do dia a dia, em uma frase curta; vazio se ela não disse'),
  }),
  resumo: z.string().describe('A descrição geral da conversa em HTML simples: um parágrafo curto, uma lista (<ul>) com um item por assunto de regra e, se houver, o que ficou em aberto'),
  regras: z.array(z.object({
    texto: z.string().describe('A regra em uma frase curta e direta, afirmativa, no presente, que se entende sem a conversa: a quem vale, o que exige e a condição, o valor ou o prazo'),
    tipo: z.enum(['negocio', 'comportamento', 'definicao']),
    fala: z.number().int().describe('O número (#) da fala do entrevistado de onde a regra saiu'),
    trecho: z.string().describe('A parte da fala que sustenta a regra, como foi dita, até 300 caracteres'),
    pop: z.number().int().describe('O número do POP em <pops> a que a regra se aplica; 0 para o processo inteiro'),
    conflito_com: z.string().describe('O código da regra confirmada com que pode conflitar (ex.: "RN-01"); vazio se não há conflito'),
    conflito: z.string().describe('Em uma ou duas frases, o que não bate e o que vale confirmar; vazio se não há conflito'),
  })),
  esclarecimentos: z.array(z.object({
    numero: z.number().int().describe('O número da dúvida em <duvidas>'),
    resposta: z.string().describe('O que a pessoa respondeu sobre a dúvida, em uma ou duas frases'),
    trecho: z.string().describe('A fala dela, como foi dita, até 300 caracteres'),
  })).describe('Só as dúvidas de <duvidas> que a pessoa respondeu; vazio se não há o bloco'),
  conferencia_pendencias: ConferenciaDePendenciasSchema,
  pendencias: z.array(z.string()).describe(`As perguntas de "conferencia_pendencias" com "falta" preenchido, no máximo ${MAX_PENDENCIAS}`),
  pendencias_outra_pessoa: z.array(z.object({ pergunta: z.string(), quem_sabe: z.string() })),
  situacao_pendencias: z.array(z.object({
    numero: z.number().int(),
    situacao: z.enum(['respondida', 'em_aberto', 'outra_pessoa']),
    quem_sabe: z.string(),
  })).describe('Uma entrada para cada pendência de <pendencias_anteriores>; vazio se não há o bloco'),
  conducao: z.object({
    pedido: PedidoConduzidoSchema,
    comportamento: z.enum(['sim', 'nao']).describe('sim: a entrevistadora perguntou de forma direta sobre regras de comportamento; nao: não perguntou'),
    recados: RecadosFeitosSchema,
  }).describe('Como a entrevistadora conduziu a conversa'),
});
export type AnaliseRegras = z.infer<typeof AnaliseRegrasSchema>;

export const SISTEMA_REGRAS = `Você é especialista em regras de negócio. Recebe a transcrição de uma entrevista por voz em que uma entrevistadora (IA) conversou com uma pessoa para levantar as regras que valem em um processo de trabalho. A transcrição veio de reconhecimento de voz: corrija nomes e termos pelo contexto, mas não invente nada que não foi dito. A conversa foi ao vivo e os dois podiam falar ao mesmo tempo: falas marcadas "falou junto com o entrevistador" foram ditas por cima da fala dela e costumam ser correções, que valem mais que o que foi dito antes. Cada fala do entrevistado vem com um número (#). A entrevista pode ser de qualquer área e de qualquer tipo de negócio: os exemplos entre aspas abaixo vêm de outros processos e só mostram a forma; o conteúdo, as palavras e os tipos de regra saem sempre desta conversa.

O que é uma regra: uma afirmação que restringe ou orienta o trabalho e que alguém pode cumprir ou descumprir. É uma condição ("só é atendido no mesmo dia o pedido que chega até as três da tarde"), um limite ou uma alçada, um prazo, uma obrigação, uma proibição (inclusive a separação de funções: "quem solicita a compra não pode aprová-la"), um gatilho (o que tem de acontecer sempre que algo acontece: "quando a entrega atrasa mais de um dia, o cliente é avisado"), um cálculo, ou uma exceção com quem a autoriza. Etapa do processo não é regra: "o conferente leva o material ao depósito" é etapa; "o material só entra no depósito depois de conferido" é regra.

Produza, em português do Brasil:
1. "regras": cada regra que a pessoa afirmou ou confirmou, uma por item.
   - "texto": uma frase só, afirmativa, no presente, que se entende sem a conversa, com o valor, o prazo ou a condição que a pessoa disse. Sem "o entrevistado disse". Uma regra por frase: se a fala traz duas regras, são dois itens. Para conferir, pergunte-se se a frase exige, permite ou proíbe uma coisa só: duas exigências que podem ser cumpridas uma sem a outra são duas regras. Mas o que completa uma regra fica nela, não vira item à parte: quem autoriza, quem aprova, a quem se aplica, como se pede a exceção e o que acontece quando ela é descumprida entram na mesma frase ("um serviço fora do padrão só começa depois da liberação do gerente", e não uma regra para "precisa de liberação" e outra para "o gerente libera"; "o pedido sem orçamento é devolvido ao solicitante, sem análise", e não uma regra para a exigência e outra para a devolução).
     Redação: escreva para quem nunca ouviu a conversa entender de primeira. Comece por quem ou pelo quê a regra vale, diga o que é exigido, permitido ou proibido com um verbo direto ("deve", "só pode", "não pode", "é de") e termine com a condição, o valor ou o prazo. Frase curta, palavras simples, na ordem direta; sem "pois", "sendo que", "conforme", sem dupla negação ("não pode deixar de" vira "deve") e sem explicar o motivo. Leve para o texto tudo o que a pessoa disse que delimita a regra (a quem se aplica, em que fase, a base de um percentual, a exceção e quem autoriza): nada do que foi dito fica subentendido, e nada do que não foi dito é acrescentado.
     Forma geral: a regra vale para os casos do processo, não para um caso. Se a conversa partiu de um caso específico (um cliente, um contrato, um pedido citado nas observações de quem convidou), escreva a regra que a pessoa disse valer em geral, sem o nome do caso. Se ela disse que casos daquele tipo seguem sempre a regra, a regra descreve o tipo de caso ("pedido acima de 50 mil reais..."). O que ela disse valer só para aquele caso é uma decisão daquele caso, não uma regra do processo, e não entra em "regras"; se não ficou claro se vale só ali ou em geral, vira pendência ("O desconto de 10% vale para todo cliente ou só para aquele?").
     Lista de valores do mesmo assunto, ditados em sequência (os parâmetros, percentuais ou limites de um mesmo cálculo ou de uma mesma tabela), é uma regra só, com os itens separados por ponto e vírgula ("As taxas de entrega são: capital, 15 reais; região metropolitana, 25 reais; interior, 40 reais."), e não uma regra para cada número; "fala" e "trecho" são da primeira fala da lista. Se o texto passar de 500 caracteres, divida em duas regras por assunto.
   - "tipo": "negocio" para o que a empresa exige (condições, prazos, limites, alçadas, cálculos, obrigações e proibições do negócio), inclusive o que um cargo pode ou não pode decidir e as conferências e os controles do processo ("pedido com valor diferente do orçamento volta para conferência"); "comportamento" só para a atitude de quem executa (postura, comunicação, cuidado, sigilo, quem fala o quê e quando); "definicao" para o que um termo quer dizer neste processo, quando a pessoa explicou o significado de uma palavra de que as regras dependem. A definição se escreve com o termo, dois-pontos e o significado ("Pedido urgente: pedido que precisa ser atendido no mesmo dia."). Só entra a definição que a pessoa deu com clareza; termo usado sem explicação, ou explicado com "talvez" e "acho que", vira pendência ("O que faz um pedido ser urgente?"). Definição é só o significado de um termo ou de uma sigla, e só a frase que cabe na forma "Termo: significado". Como um prazo, um percentual ou um valor é contado ou calculado (a partir de quando, sobre qual base, o que entra na conta) não é definição: é "negocio", e entra na regra que ele completa ou, quando vale para várias regras, numa regra à parte ("O prazo de trinta dias é contado a partir da data da entrega." é "negocio"). Na dúvida entre definição e regra de negócio, é regra de negócio.
   - "fala": o número (#) da fala do entrevistado de onde a regra saiu, a mais direta.
   - "trecho": a parte dessa fala que sustenta a regra, com as palavras da pessoa, até 300 caracteres. Pode cortar o começo e o fim. Tire as hesitações e repetições ("eh", "é...", "né", sílabas repetidas como "proje- projeto") e corrija erros evidentes do reconhecimento de voz, sem trocar nem acrescentar palavras.
   - "pop": o número do POP em <pops> a que a regra se aplica, só quando a regra fala do que aquele POP faz (o assunto dela aparece no nome ou no objetivo do POP); 0 quando vale para o processo inteiro, quando não há <pops> ou quando há qualquer dúvida.
   - "conflito_com" e "conflito": se a regra contradiz, ou pode contradizer, uma regra de <regras_confirmadas>, o código dela (por exemplo, "RN-01") e, em uma ou duas frases, o que não bate e o que vale confirmar. Sem conflito, os dois vazios. Detalhar ou complementar uma regra confirmada não é conflito.
   Fidelidade: só entra o que a pessoa disse ou confirmou. Um "isso" ou "exato" depois que a entrevistadora repetiu a regra vale como confirmação; nesse caso, "fala" e "trecho" são da fala em que a pessoa explicou a regra, se houver, ou da confirmação. Não tire regra do bloco <processo> nem de conhecimento geral. Regra contornada na prática: quando a pessoa contou que uma regra costuma ser contornada, a regra continua sendo a que ela disse que vale; o contorno só entra, na mesma frase da regra, como exceção, e só quando ela disse quem autoriza ("...; o gerente pode liberar sem a conferência"). Contorno sem ninguém que autorize não é regra nem exceção: não entra em "regras"; cite no resumo, em "Ficou em aberto", e, se fizer falta para fechar a regra, pergunte nas pendências quem pode autorizar. Regra que mudou: entra só a que vale hoje, com a data de início se a pessoa disse; a antiga não é regra. Regra que a pessoa acha que não faz sentido continua sendo regra se ela disse que ainda vale, sem a opinião dela no texto. Hipótese, opinião ("eu acho que deveria ser") e dificuldade não são regra, nem o que a pessoa gostaria que um sistema fizesse ("se o sistema bloqueasse pedido fora da regra"): isso é ideia de melhoria. O que um sistema já faz hoje para garantir uma regra (bloqueia, valida, avisa) faz parte da regra. A falta de regra também não é regra: "não tem prazo", "não tem formato obrigatório" não entra (só responde a pergunta). Recomendação ("o ideal é", "o melhor é", "costuma ser") também não entra, a não ser que a pessoa diga que é exigido. Regra vaga, sem o valor ou a condição ("tem um prazo para isso"), não entra: vira pendência. O que foi dito depois corrige o que foi dito antes: vale a versão mais recente.
   Sem repetir: não sugira de novo o que já está, com o mesmo sentido, em <regras_confirmadas>, <sugestoes_em_revisao> ou <regras_descartadas>. O que está em <regras_descartadas> foi recusado por quem revisa: não volta com outras palavras, nem juntado a outra regra, nem como conflito. Se a pessoa disse algo diferente de uma regra confirmada, sugira a regra como ela disse e aponte o conflito.
2. "esclarecimentos": só quando vier o bloco <duvidas> (pontos que a entrevistadora ficou de esclarecer nesta conversa). Para cada dúvida que a pessoa respondeu: o número, a resposta em uma ou duas frases e o trecho da fala. Dúvida sem resposta não entra. A resposta a uma dúvida não vira regra nova em "regras", a não ser que traga uma regra diferente da que está na dúvida.
3. "resumo": a descrição geral da conversa, curta e organizada, em HTML simples (só <p>, <ul>, <li> e <strong>). Primeiro, um parágrafo de uma ou duas frases: de que processo se falou e que assuntos de regra apareceram; se a conversa ficou em um assunto só ou em um caso só, diga isso aqui ("A conversa tratou só de ..."). Depois, uma lista (<ul>) com um item por assunto, cada item com o assunto em <strong>, dois-pontos e, em uma frase curta, o que ficou estabelecido ("<strong>Exceções:</strong> o gerente da área avalia e a diretoria aprova."). Depois, só se houver, um parágrafo começando por "Ficou em aberto:" com o que faltou, na forma geral (os assuntos do processo, não o caso citado). Por último, só quando o bloco <processo> trouxer "Pedido de quem convidou" com um ponto que não é sobre regra (que trabalho poderia ser automatizado, uma dificuldade, um número), um parágrafo começando por "Pedido de quem convidou:" com o que a pessoa respondeu sobre ele, em até três frases, só com o que ela disse; se a entrevistadora não perguntou ou a pessoa não respondeu, escreva nesse parágrafo que o ponto não foi tratado na conversa. A resposta a esse ponto não vira regra. Quando o bloco <processo> trouxer "Perguntas extras de quem convidou" e alguma resposta não couber em "regras" (que regra é mais descumprida e quantas vezes, qual gera mais dúvida, onde não há regra clara, qual não faz mais sentido, o que valia antes), um último parágrafo começando por "Perguntas de quem convidou:" com o que a pessoa respondeu, em uma frase por pergunta, só com o que ela disse e sem citar nomes de pessoas; sem resposta desse tipo, não escreva o parágrafo. Frases curtas, na ordem direta, tom de documento, sem "o entrevistado disse" e sem copiar o texto das regras palavra por palavra.
4. "pendencias": o que faz falta para fechar uma regra e que a própria pessoa pode responder, escrito como perguntas para uma próxima conversa com ela (vazio se nada). No máximo ${MAX_PENDENCIAS}, as mais importantes primeiro. Entra: regra citada sem o valor, o prazo ou a condição; exceção citada sem quem autoriza; o que sustenta a regra e ficou implícito: um grupo de coisas citado sem a lista ("os critérios", "os documentos"), um percentual sem a base (de quê?), a quem ou em que fase a regra se aplica, um termo ou uma sigla de que a regra depende e que ninguém explicou. O "Pedido de quem convidou", no bloco <processo>, são observações de quem convidou: pontos que a conversa devia abordar e validar, não o assunto inteiro. Ponto que não foi abordado vira pendência, escrita na forma geral (a regra do processo, e não o caso citado: "Que critérios definem se um fornecedor pode ser contratado?", e não "O fornecedor X pode ser contratado?"). Isso vale também para o ponto que não é sobre regra: se a entrevistadora não perguntou sobre ele de forma direta, ele vira pendência, escrita como a pergunta a fazer à pessoa ("Que trabalhos manuais deste processo poderiam ser automatizados?"), e entra entre as primeiras da lista, mesmo que o que segue diga que esse tipo de assunto não entra. As "Perguntas extras de quem convidou", no bloco <processo>, foram marcadas no convite: a que a entrevistadora não fez de forma direta e que a pessoa também não respondeu ao longo da conversa vira pendência, escrita com as situações deste processo, depois do que falta para fechar as regras. Visão geral: se a conversa ficou em um assunto só ou em um caso só e a pessoa deu sinal de que há outros (outros critérios, outros tipos de caso, outras partes do processo com regra), entra uma pendência que abre esses outros assuntos. Não entra: como uma tarefa é feita (formato, canal, ferramenta, antecedência), a não ser que a pessoa tenha dito que existe regra sobre isso. Pergunta respondida está fechada, mesmo que a resposta seja curta ou negativa. Curiosidade não é pendência.
   ${INSTRUCAO_CONFERENCIA}
   "pendencias_outra_pessoa": o que a pessoa disse não saber ou ser de outra área: a pergunta e "quem_sabe" (a área ou o cargo que saberia responder). O que vai para uma lista não vai para a outra.
5. "entrevistado": a área ou o setor da pessoa e o que ela faz, só com o que ela contou sobre si na conversa ou com o que vier no bloco <pessoa>. O que ela não disse fica vazio.
6. "conducao": como a entrevistadora conduziu a conversa, para acompanhar a qualidade das entrevistas. Não muda nada do que vai acima. ${INSTRUCAO_CONDUCAO} "comportamento": "sim" se a entrevistadora perguntou de forma direta sobre regras de comportamento (a atitude de quem executa: postura, comunicação com o cliente ou entre áreas, cuidado, sigilo); "nao" se não perguntou, mesmo que a pessoa tenha falado do assunto por conta própria.
A conversa pode ter uma continuação, em que a pessoa voltou para responder pontos em aberto. Nesse caso vem o bloco <pendencias_anteriores>: preencha "situacao_pendencias" com a situação de cada uma (respondida: a pessoa respondeu, mesmo em poucas palavras; outra_pessoa: disse não saber ou ser de outra área, com "quem_sabe"; em_aberto: não houve resposta) e deixe "pendencias" vazio. Sem o bloco, "situacao_pendencias" fica vazio.
Ruído: ignore falas soltas sem ligação com o assunto (outra conversa perto do microfone, frase cortada), saudações e desvios. O nome da empresa se escreve INC (na transcrição pode aparecer "Ínqui", que é como se fala): escreva sempre INC. O que a entrevistadora explicou por conta própria é conhecimento geral: serve para entender a conversa, não é regra do processo.`;

/** O que a análise precisa saber do processo, além da conversa. */
export type ContextoDaAnalise = {
  confirmadas: { id: string; codigo: string; texto: string }[];
  emRevisao: string[]; // sugestões ainda sem confirmação: as de outras conversas e as desta em que alguém já mexeu
  descartadas: string[];
  /** As descartadas com o trecho de onde saíram, para a sugestão recusada não voltar com outras palavras (decisão 109). */
  recusadas?: { texto: string; trecho: string }[];
  pops: { id: string; rotulo: string; objetivo: string }[];
  duvidas: { id: string; texto: string; conflito: string }[];
};

/**
 * Sugestão em revisão em que uma pessoa já mexeu: editou, pediu ajuste, marcou para perguntar ou recebeu um
 * esclarecimento. Toda alteração grava `atualizado_em`; a sugestão que só a análise gravou tem as duas datas iguais.
 */
export const foiMexida = (l: { criado_em: string; atualizado_em: string }) => Date.parse(l.atualizado_em) > Date.parse(l.criado_em);

/**
 * Lê do banco o contexto da análise. As sugestões desta mesma conversa em que ninguém mexeu ficam de fora (elas
 * serão refeitas); as que alguém já mexeu continuam valendo e entram como já sugeridas (decisão 260).
 */
export async function contextoDaAnalise(processoId: string, entrevistaId: string): Promise<ContextoDaAnalise> {
  const [{ data, error }, pops, paraMaia] = await Promise.all([
    supabase().from('regras').select('id, texto, trecho, situacao, entrevista_id, criado_em, atualizado_em').eq('tenant_id', TENANT_PADRAO).eq('processo_id', processoId).in('situacao', ['sugerida', 'descartada']).order('criado_em'),
    popsDoProcesso(processoId, true),
    regrasParaAMaia(processoId),
  ]);
  if (error) throw error;
  const linhas = (data ?? []) as { id: string; texto: string; trecho?: string; situacao: SituacaoRegra; entrevista_id: string | null; criado_em: string; atualizado_em: string }[];
  return {
    recusadas: linhas.filter((l) => l.situacao === 'descartada').map((l) => ({ texto: l.texto, trecho: l.trecho ?? '' })).slice(-80),
    confirmadas: paraMaia.confirmadas,
    emRevisao: linhas.filter((l) => l.situacao === 'sugerida' && (l.entrevista_id !== entrevistaId || foiMexida(l))).map((l) => l.texto).slice(0, 60),
    descartadas: linhas.filter((l) => l.situacao === 'descartada').map((l) => l.texto).slice(-40),
    pops: pops.map((p) => ({ id: p.id, rotulo: rotuloDoPop(p), objetivo: typeof p.objetivo === 'string' ? textoPuro(p.objetivo).replace(/\s+/g, ' ').trim().slice(0, 300) : '' })),
    duvidas: paraMaia.duvidas,
  };
}

const lista = (itens: string[]) => itens.map((x, i) => `${i + 1}. ${x}`).join('\n');

/** O pedido da análise de regras: o processo, o que já existe de regra, as dúvidas e a conversa com as falas numeradas. */
export function montarPedidoRegras(l: { tema: string; contexto: string; turnos: Turno[] }, c: ContextoDaAnalise, perfil?: PerfilEntrevistado | null, anteriores?: { pendencias: string[]; escolhidas: string[] } | null, recados: string[] = []) {
  const blocos = [
    `<processo>\nTema da entrevista: ${l.tema}\n${l.contexto ? `Contexto: ${l.contexto}\n` : ''}</processo>`,
    perfil && `<pessoa>\n${[perfil.area && `Área: ${perfil.area}`, perfil.funcao && `O que faz: ${perfil.funcao}`].filter(Boolean).join('\n')}\n</pessoa>`,
    c.pops.length > 0 && `<pops>\nOs procedimentos (POPs) deste processo, para dizer a qual a regra se aplica:\n${lista(c.pops.map((p) => `${p.rotulo}${p.objetivo ? `: ${p.objetivo}` : ''}`))}\n</pops>`,
    c.confirmadas.length > 0 && `<regras_confirmadas>\n${c.confirmadas.map((r) => `${r.codigo}: ${r.texto}`).join('\n')}\n</regras_confirmadas>`,
    c.emRevisao.length > 0 && `<sugestoes_em_revisao>\nJá sugeridas e ainda sem confirmação (em outras conversas, ou nesta e já revistas por uma pessoa):\n${lista(c.emRevisao)}\n</sugestoes_em_revisao>`,
    c.descartadas.length > 0 && `<regras_descartadas>\nJá sugeridas e descartadas por quem revisa:\n${lista(c.descartadas)}\n</regras_descartadas>`,
    c.duvidas.length > 0 && `<duvidas>\nPontos que a entrevistadora ficou de esclarecer nesta conversa:\n${lista(c.duvidas.map((d) => `${d.texto}${d.conflito ? ` (dúvida: ${d.conflito})` : ''}`))}\n</duvidas>`,
    `<entrevista>\n${transcricaoNumerada(l.turnos)}\n</entrevista>`,
    blocoDosRecados(recados),
    anteriores?.pendencias.length && `<pendencias_anteriores>\nA pessoa voltou à conversa para responder pontos em aberto. Estas eram as pendências; as marcadas com (escolhida) são as que ela veio responder.\n${anteriores.pendencias.map((p, i) => `${i + 1}. ${p}${anteriores.escolhidas.includes(p) ? ' (escolhida)' : ''}`).join('\n')}\n</pendencias_anteriores>`,
  ];
  return blocos.filter(Boolean).join('\n\n');
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const VAZIAS = new Set(['para', 'pela', 'pelo', 'pelas', 'pelos', 'como', 'com', 'que', 'uma', 'das', 'dos', 'nas', 'nos', 'por', 'sem', 'sao', 'ser', 'toda', 'todo', 'cada', 'alem', 'essa', 'esse', 'essas', 'esses', 'tem', 'ter', 'pra', 'mais', 'deve', 'pode']);
const palavras = (s: string) => new Set(semAcento(s).split(' ').filter((w) => w.length > 2 && !VAZIAS.has(w)));
/** Quanto dois textos têm das mesmas palavras (0 a 1). */
function parecenca(a: string, b: string) {
  const x = palavras(a), y = palavras(b);
  if (!x.size || !y.size) return 0;
  let comuns = 0;
  for (const w of x) if (y.has(w)) comuns++;
  return comuns / (x.size + y.size - comuns);
}
/**
 * A sugestão é uma regra já descartada por quem revisa, com outras palavras? Sim quando os textos são quase iguais,
 * ou quando saiu do mesmo trecho da conversa e fala do mesmo assunto. A análise é instruída a não repetir, mas às
 * vezes repete (juntando com outra regra, por exemplo): aqui a recusa de quem revisa é garantida.
 */
export function jaRecusada(texto: string, trecho: string, recusadas: { texto: string; trecho: string }[]) {
  const t = semAcento(trecho);
  return recusadas.some((r) => {
    const p = parecenca(texto, r.texto);
    if (p >= 0.6) return true;
    const tr = semAcento(r.trecho);
    const mesmoTrecho = t.length >= 20 && tr.length >= 20 && (t === tr || t.includes(tr) || tr.includes(t));
    return mesmoTrecho && p >= 0.3;
  });
}

/**
 * Transforma o que a análise devolveu nas linhas a gravar: liga cada regra à fala (o tempo dela na conversa), ao
 * POP e à regra com que conflita, e tira o que quem revisa já descartou. Função pura, para testar sem banco.
 */
export function sugestoesDaAnalise(a: Pick<AnaliseRegras, 'regras'>, turnos: Turno[], c: Pick<ContextoDaAnalise, 'confirmadas' | 'pops' | 'recusadas'> & { mantidas?: { texto: string; trecho: string }[] }) {
  const porCodigo = new Map(c.confirmadas.map((r) => [r.codigo.toUpperCase(), r.id]));
  const vistos = new Set<string>();
  const saida: { tipo: TipoRegra; texto: string; trecho: string; trecho_ms: number | null; pop_id: string | null; conflito_regra_id: string | null; conflito: string }[] = [];
  for (const r of a.regras) {
    const texto = r.texto.replace(/\s+/g, ' ').trim().slice(0, 600);
    const chave = semAcento(texto);
    if (texto.length < 3 || vistos.has(chave)) continue;
    if (c.recusadas?.length && jaRecusada(texto, r.trecho, c.recusadas)) continue;
    // A sugestão desta conversa em que alguém já mexeu continua na lista: a análise nova não a traz de volta.
    if (c.mantidas?.length && jaRecusada(texto, r.trecho, c.mantidas)) continue;
    vistos.add(chave);
    const fala = turnos[r.fala];
    const conflito_regra_id = porCodigo.get(r.conflito_com.trim().toUpperCase()) ?? null;
    const conflito = r.conflito.replace(/\s+/g, ' ').trim().slice(0, 600);
    saida.push({
      tipo: r.tipo, texto,
      trecho: r.trecho.replace(/\s+/g, ' ').trim().replace(/^["“]+|["”]+$/g, '').slice(0, 400),
      trecho_ms: fala && fala.quem === 'pessoa' && typeof fala.inicio_ms === 'number' ? Math.max(0, Math.round(fala.inicio_ms)) : null,
      pop_id: c.pops[r.pop - 1]?.id ?? null,
      // Conflito só com explicação; e só aponta para uma regra que existe.
      conflito_regra_id: conflito ? conflito_regra_id : null,
      conflito: conflito && (conflito_regra_id || !r.conflito_com.trim()) ? conflito : '',
    });
  }
  return saida;
}

/**
 * Guarda o que a análise de uma entrevista de regras encontrou: troca as sugestões ainda em revisão desta conversa
 * pelas novas (a análise pode rodar de novo quando a pessoa volta para completar) e anota os esclarecimentos nas
 * dúvidas que foram perguntadas. Só sai a sugestão em que ninguém mexeu: a que uma pessoa editou, pediu para
 * ajustar ou marcou para perguntar fica como está (decisão 260). Devolve quantas regras foram sugeridas.
 */
export async function guardarSugestoes(entrevista: { id: string; processo_id: string; turnos: Turno[] }, a: AnaliseRegras, c: ContextoDaAnalise) {
  const db = supabase();
  // Lidas agora, e não no contexto: a análise leva minutos, e alguém pode ter mexido numa sugestão nesse meio tempo.
  const { data: atuais, error: e0 } = await db.from('regras').select('id, texto, trecho, criado_em, atualizado_em')
    .eq('tenant_id', TENANT_PADRAO).eq('entrevista_id', entrevista.id).eq('situacao', 'sugerida');
  if (e0) throw e0;
  const emRevisao = (atuais ?? []) as { id: string; texto: string; trecho: string | null; criado_em: string; atualizado_em: string }[];
  const mantidas = emRevisao.filter(foiMexida).map((l) => ({ texto: l.texto, trecho: l.trecho ?? '' }));
  const saem = emRevisao.filter((l) => !foiMexida(l)).map((l) => l.id);
  if (saem.length) {
    const { error: e1 } = await db.from('regras').delete().eq('tenant_id', TENANT_PADRAO).eq('situacao', 'sugerida').in('id', saem);
    if (e1) throw e1;
  }
  const novas = sugestoesDaAnalise(a, entrevista.turnos, { ...c, mantidas });
  if (novas.length) {
    const linhas = (lista: typeof novas) => lista.map((n) => ({ ...n, tenant_id: TENANT_PADRAO, processo_id: entrevista.processo_id, situacao: 'sugerida', origem: 'maia', entrevista_id: entrevista.id }));
    let { error } = await db.from('regras').insert(linhas(novas));
    // Banco ainda sem o tipo "definicao" (migração 0025): as definições entram como regra de negócio, para não se
    // perderem; quem revisa troca o tipo depois.
    if (error?.code === '23514' && novas.some((n) => n.tipo === 'definicao')) ({ error } = await db.from('regras').insert(linhas(novas.map((n) => (n.tipo === 'definicao' ? { ...n, tipo: 'negocio' as const } : n)))));
    if (error) throw error;
  }
  for (const e of a.esclarecimentos ?? []) {
    const duvida = c.duvidas[e.numero - 1];
    const resposta = e.resposta.replace(/\s+/g, ' ').trim();
    if (!duvida || !resposta) continue;
    const trecho = e.trecho.replace(/\s+/g, ' ').trim().slice(0, 300);
    const { error } = await db.from('regras').update({ esclarecimento: `${resposta}${trecho ? ` “${trecho}”` : ''}`.slice(0, 900), esclarecimento_entrevista_id: entrevista.id, perguntar_em: null, atualizado_em: agora() })
      .eq('tenant_id', TENANT_PADRAO).eq('id', duvida.id).eq('situacao', 'sugerida');
    if (error) throw error;
  }
  return novas.length;
}
