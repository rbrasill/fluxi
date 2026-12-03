import 'server-only';
import { PACOTE, maiorPapel, pode as podeNoPapel, type Capacidade, type MeuAcesso, type Papel, type TipoDeRecurso } from '@/lib/acesso/papeis';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// Controle de acesso por papéis (decisão 178), a parte do servidor. Ninguém vê nada até receber acesso: a pessoa (ou
// um grupo dela) recebe um papel na Organização, na Área ou no Processo.
//
// Como o papel de uma pessoa num processo é decidido:
// 1. Administrador: tudo.
// 2. Vale o nível mais específico em que a pessoa tem papel: o processo, depois a área, depois a organização.
// 3. No mesmo nível, o papel individual vence o do grupo; entre grupos, vale o maior.
// 4. Área ou processo com acesso restrito não herda de cima: só vale quem está na lista dele.
//
// Toda conferência é feita aqui, no servidor. O porteiro (proxy.ts) chama `guardar` antes de qualquer rota de API.

/** O que uma rota protege. Tudo o que não é organização nem área pertence a um processo. */
export type Recurso = TipoDeRecurso | 'pop' | 'fluxograma' | 'gravacao' | 'entrevista' | 'regra';
/** `navegar`: abrir a organização ou a área para chegar a algo que a pessoa vê lá dentro. */
export type Exigencia = Capacidade | 'navegar';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALIDADE_MS = 5_000; // quanto uma mudança de acesso pode demorar para valer em outra instância do servidor

// --- Ligado ou não -------------------------------------------------------------------------------------------------

type ErroDoBanco = { code?: string; message?: string } | null;
const semTabela = (e: ErroDoBanco) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /could not find the table|does not exist/i.test(e.message ?? ''));
let ligado = false, conferidoEm = 0;

/**
 * O controle por papéis vale depois da migração 0039. Antes dela, o INCFlow segue com os níveis antigos (comum, gestor
 * e administrador). `INCFLOW_ACESSOS=desligado` volta ao modo antigo sem mexer no banco (válvula para uma emergência).
 */
export async function acessosAtivos(): Promise<boolean> {
  if (process.env.INCFLOW_ACESSOS === 'desligado') return false;
  if (ligado) return true;
  if (Date.now() - conferidoEm < 30_000) return false;
  const { error } = await supabase().from('acessos').select('id').limit(1);
  if (error && !semTabela(error)) throw error;
  conferidoEm = Date.now();
  ligado = !error;
  return ligado;
}

// --- Estrutura e concessões ----------------------------------------------------------------------------------------

type Estrutura = {
  areas: Map<string, { organizacao_id: string | null; restrito: boolean }>;
  processos: Map<string, { area_id: string | null; restrito: boolean }>;
};
let estruturaAtual: { em: number; e: Estrutura } | null = null;

async function estrutura(forcar = false): Promise<Estrutura> {
  if (!forcar && estruturaAtual && Date.now() - estruturaAtual.em < VALIDADE_MS) return estruturaAtual.e;
  const db = supabase();
  const [a, p] = await Promise.all([
    db.from('areas').select('id, organizacao_id, restrito').eq('tenant_id', TENANT_PADRAO).limit(10000),
    db.from('processos').select('id, area_id, restrito').eq('tenant_id', TENANT_PADRAO).limit(10000),
  ]);
  if (a.error) throw a.error;
  if (p.error) throw p.error;
  const e: Estrutura = {
    areas: new Map((a.data ?? []).map((x) => [x.id as string, { organizacao_id: (x.organizacao_id as string | null) ?? null, restrito: !!x.restrito }])),
    processos: new Map((p.data ?? []).map((x) => [x.id as string, { area_id: (x.area_id as string | null) ?? null, restrito: !!x.restrito }])),
  };
  estruturaAtual = { em: Date.now(), e };
  return e;
}

/** `organizacao:<id>` → o papel individual da pessoa e o maior papel entre os grupos dela. */
type Concessoes = Map<string, { individual: Papel | null; grupo: Papel | null }>;
const concessoesEmCache = new Map<string, { em: number; c: Concessoes }>();

async function concessoesDe(pessoaId: string): Promise<Concessoes> {
  const guardado = concessoesEmCache.get(pessoaId);
  if (guardado && Date.now() - guardado.em < VALIDADE_MS) return guardado.c;
  const db = supabase();
  const [gp, padrao, ind] = await Promise.all([
    db.from('grupo_pessoas').select('grupo_id').eq('pessoa_id', pessoaId),
    db.from('grupos').select('id').eq('tenant_id', TENANT_PADRAO).eq('padrao', true),
    db.from('acessos').select('recurso_tipo, recurso_id, papel').eq('tenant_id', TENANT_PADRAO).eq('pessoa_id', pessoaId),
  ]);
  for (const r of [gp, padrao, ind]) if (r.error) throw r.error;
  // O grupo padrão reúne todas as pessoas, sem lista.
  const grupos = [...new Set([...(gp.data ?? []).map((x) => x.grupo_id as string), ...(padrao.data ?? []).map((x) => x.id as string)])];
  const dosGrupos = grupos.length
    ? await db.from('acessos').select('recurso_tipo, recurso_id, papel').eq('tenant_id', TENANT_PADRAO).in('grupo_id', grupos)
    : { data: [], error: null };
  if (dosGrupos.error) throw dosGrupos.error;
  const c: Concessoes = new Map();
  const em = (l: { recurso_tipo: unknown; recurso_id: unknown }) => {
    const chave = `${l.recurso_tipo}:${l.recurso_id}`;
    let x = c.get(chave);
    if (!x) c.set(chave, (x = { individual: null, grupo: null }));
    return x;
  };
  for (const l of ind.data ?? []) em(l).individual = l.papel as Papel;
  for (const l of dosGrupos.data ?? []) { const x = em(l); x.grupo = maiorPapel(x.grupo, l.papel as Papel); }
  if (concessoesEmCache.size > 500) concessoesEmCache.clear();
  concessoesEmCache.set(pessoaId, { em: Date.now(), c });
  return c;
}

/** Depois de mudar um acesso, um grupo ou a estrutura: a próxima conferência lê do banco. */
export function esquecerAcessos() {
  estruturaAtual = null;
  concessoesEmCache.clear();
}

// --- O acesso de uma pessoa ----------------------------------------------------------------------------------------

// Antes da migração, o que cada nível antigo pode (para a tela e as conferências novas não mudarem nada).
const LEGADO_COMUM: Capacidade[] = ['ver', 'editar', 'publicar', 'organizar'];
const LEGADO_GESTOR: Capacidade[] = [...LEGADO_COMUM, 'entrevistas', 'atribuir'];

export class Acesso {
  constructor(readonly pessoa: Pessoa | null, readonly ativo: boolean, private e: Estrutura | null, private c: Concessoes | null) {}

  /** Administrador, ou sem login no desenvolvimento: tudo. */
  get total() { return !this.pessoa || this.pessoa.nivel === 'admin'; }

  private noNivel(tipo: TipoDeRecurso, id: string): Papel | null {
    const x = this.c?.get(`${tipo}:${id}`);
    return x ? x.individual ?? x.grupo : null;
  }

  /** O papel da pessoa no recurso, já com a herança. `null`: sem acesso. */
  papel(tipo: TipoDeRecurso, id: string | null | undefined): Papel | null {
    if (!id) return null;
    if (this.total) return 'gestor';
    if (!this.ativo || !this.e) return null;
    if (tipo === 'organizacao') return this.noNivel('organizacao', id);
    if (tipo === 'area') {
      const a = this.e.areas.get(id);
      if (!a) return null;
      return this.noNivel('area', id) ?? (a.restrito || !a.organizacao_id ? null : this.noNivel('organizacao', a.organizacao_id));
    }
    const p = this.e.processos.get(id);
    if (!p) return null;
    return this.noNivel('processo', id) ?? (p.restrito ? null : this.papel('area', p.area_id));
  }

  /** As capacidades da pessoa no recurso. */
  capacidades(tipo: TipoDeRecurso, id: string | null | undefined): Capacidade[] {
    if (!this.ativo) return this.legado();
    const papel = this.papel(tipo, id);
    return papel ? PACOTE[papel] : [];
  }

  private legado(): Capacidade[] {
    return this.total || this.pessoa!.nivel !== 'comum' ? LEGADO_GESTOR : LEGADO_COMUM;
  }

  pode(tipo: TipoDeRecurso, id: string | null | undefined, cap: Capacidade): boolean {
    return this.capacidades(tipo, id).includes(cap);
  }

  /** Tem o recurso à vista: tem papel nele ou em algo dentro dele (para navegar até lá). */
  visivel(tipo: TipoDeRecurso, id: string | null | undefined): boolean {
    if (!id) return false;
    if (this.total || !this.ativo) return true;
    if (this.papel(tipo, id)) return true;
    if (!this.e || tipo === 'processo') return false;
    if (tipo === 'area') {
      for (const [pid, p] of this.e.processos) if (p.area_id === id && this.papel('processo', pid)) return true;
      return false;
    }
    for (const [aid, a] of this.e.areas) if (a.organizacao_id === id && this.visivel('area', aid)) return true;
    return false;
  }

  /** Tem a capacidade em algum lugar (para o que não pertence a um recurso, como melhorar um texto com IA). */
  temAlgum(...caps: Capacidade[]): boolean {
    if (this.total) return true;
    if (!this.ativo) return caps.some((c) => this.legado().includes(c));
    for (const x of this.c?.values() ?? []) {
      const papel = x.individual ?? x.grupo;
      if (!papel) continue;
      if (caps.some((c) => podeNoPapel(papel, c) || (papel === 'colaborador' && (c === 'editar' || c === 'publicar')))) return true;
    }
    return false;
  }

  /** O recurso não está na estrutura guardada (acabou de ser criado em outra instância): lê de novo. */
  async atualizarSeFaltar(tipo: TipoDeRecurso, id: string) {
    if (!this.ativo || this.total || tipo === 'organizacao') return;
    if (tipo === 'area' ? this.e?.areas.has(id) : this.e?.processos.has(id)) return;
    this.e = await estrutura(true);
  }

  /** Recusa com 404 (sem acesso, como se não existisse) ou 403 (vê, mas não pode fazer isso). */
  async exigir(recurso: Recurso, id: string | null | undefined, exigencia: Exigencia, opcoes: { proprio?: boolean } = {}): Promise<void> {
    if (this.total) return;
    if (!this.ativo) {
      if (exigencia !== 'navegar' && !this.legado().includes(exigencia)) throw new ErroApi(403, NEGADO[exigencia]);
      return;
    }
    const naoEncontrado = () => new ErroApi(404, `${NOME[recurso]} não ${recurso === 'processo' || recurso === 'pop' || recurso === 'fluxograma' ? 'encontrado' : 'encontrada'}`);
    if (!id || !UUID.test(id)) throw naoEncontrado();
    const alvo = await alvoDe(recurso, id);
    if (!alvo) throw naoEncontrado();
    // A pessoa convidada conversa com a Maia sem precisar de papel no processo.
    if (opcoes.proprio && alvo.entrevistado && alvo.entrevistado === this.pessoa!.id) return;
    if (!alvo.id) throw naoEncontrado(); // fora de qualquer processo: só administradores
    await this.atualizarSeFaltar(alvo.tipo, alvo.id);
    if (exigencia === 'navegar') {
      if (!this.visivel(alvo.tipo, alvo.id)) throw naoEncontrado();
      return;
    }
    const papel = this.papel(alvo.tipo, alvo.id);
    if (!papel) throw naoEncontrado();
    if (podeNoPapel(papel, exigencia)) return;
    // O Colaborador edita e publica o POP de que é responsável (e as gravações dele).
    if (papel === 'colaborador' && (exigencia === 'editar' || exigencia === 'publicar')) {
      const responsavel = recurso === 'pop' ? alvo.responsavel : recurso === 'gravacao' && alvo.pop ? await responsavelDoPop(alvo.pop) : null;
      if (responsavel && responsavel === this.pessoa!.id) return;
    }
    throw new ErroApi(403, NEGADO[exigencia]);
  }

  /** O mesmo que `exigir`, respondendo sim ou não. */
  async permite(recurso: Recurso, id: string | null | undefined, exigencia: Exigencia, opcoes: { proprio?: boolean } = {}) {
    try { await this.exigir(recurso, id, exigencia, opcoes); return true; }
    catch (e) { if (e instanceof ErroApi && (e.status === 403 || e.status === 404)) return false; throw e; }
  }

  /** O acesso da pessoa a um recurso, para a tela mostrar só o que ela pode fazer. */
  async resumo(recurso: Recurso, id: string): Promise<MeuAcesso> {
    const admin = !!this.pessoa && this.pessoa.nivel === 'admin';
    if (!this.ativo) return { ativo: false, papel: null, admin, pode: this.legado() };
    if (this.total) return { ativo: true, papel: 'gestor', admin: true, pode: PACOTE.gestor };
    const alvo = UUID.test(id) ? await alvoDe(recurso, id) : null;
    if (!alvo?.id) return { ativo: true, papel: null, admin, pode: [] };
    await this.atualizarSeFaltar(alvo.tipo, alvo.id);
    const papel = this.papel(alvo.tipo, alvo.id);
    let pode = papel ? [...PACOTE[papel]] : [];
    if (papel === 'colaborador' && recurso === 'pop' && alvo.responsavel === this.pessoa!.id) pode = [...pode, 'editar', 'publicar'];
    return { ativo: true, papel, admin, pode };
  }
}

const NOME: Record<Recurso, string> = {
  organizacao: 'Organização', area: 'Área', processo: 'Processo', pop: 'POP', fluxograma: 'Fluxograma', gravacao: 'Gravação', entrevista: 'Entrevista', regra: 'Regra',
};
const NEGADO: Record<Exigencia, string> = {
  navegar: 'Você não tem acesso.',
  ver: 'Você não tem acesso.',
  editar: 'Seu acesso não permite editar.',
  publicar: 'Seu acesso não permite publicar.',
  organizar: 'Seu acesso não permite criar, mover, arquivar ou excluir.',
  entrevistas: 'Seu acesso não permite gerenciar as conversas com a Maia.',
  atribuir: 'Seu acesso não permite escolher responsáveis.',
  acessos: 'Seu acesso não permite gerenciar acessos.',
};

/** A que organização, área ou processo o recurso pertence (`id` nulo: a nenhum processo). `null`: não existe. */
async function alvoDe(recurso: Recurso, id: string): Promise<{ tipo: TipoDeRecurso; id: string | null; responsavel?: string | null; entrevistado?: string | null; pop?: string | null } | null> {
  if (recurso === 'organizacao' || recurso === 'area' || recurso === 'processo') return { tipo: recurso, id };
  const db = supabase();
  const um = async (tabela: string, campos: string) => {
    const { data, error } = await db.from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
    if (error) throw error;
    return data as unknown as Record<string, string | null> | null;
  };
  if (recurso === 'pop') {
    const l = await um('pops', 'processo_id, responsavel_id');
    return l && { tipo: 'processo', id: l.processo_id, responsavel: l.responsavel_id };
  }
  if (recurso === 'gravacao') {
    const l = await um('gravacoes', 'processo_id, pop_id');
    return l && { tipo: 'processo', id: l.processo_id, pop: l.pop_id };
  }
  if (recurso === 'entrevista') {
    const l = await um('entrevistas', 'processo_id, entrevistado_id');
    return l && { tipo: 'processo', id: l.processo_id, entrevistado: l.entrevistado_id };
  }
  const l = await um(recurso === 'fluxograma' ? 'fluxogramas' : 'regras', 'processo_id');
  return l && { tipo: 'processo', id: l.processo_id };
}

async function responsavelDoPop(popId: string): Promise<string | null> {
  const { data, error } = await supabase().from('pops').select('responsavel_id').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (error) throw error;
  return (data?.responsavel_id as string | null) ?? null;
}

/** O acesso de uma pessoa (a logada vem de `meuAcesso`, em sessao.ts). */
export async function acessoDe(pessoa: Pessoa | null): Promise<Acesso> {
  const ativo = await acessosAtivos();
  if (!ativo || !pessoa || pessoa.nivel === 'admin') return new Acesso(pessoa, ativo, null, null);
  const [e, c] = await Promise.all([estrutura(), concessoesDe(pessoa.id)]);
  return new Acesso(pessoa, true, e, c);
}
