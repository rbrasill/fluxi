import 'server-only';
import { PACOTE, ehPapel, maiorPapel, pode as podeNoPapel, veOIncflow, type Capacidade, type MeuAcesso, type Papel, type TipoDeRecurso } from '@/lib/acesso/papeis';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// Controle de acesso por papéis (decisões 178, 179 e 180), a parte do servidor. Uma pessoa (ou um grupo dela) recebe um
// papel na Organização, na Área, no Processo ou no POP. O acesso nasce em cima e desce sozinho; embaixo só se
// registra a exceção.
//
// Como o papel de uma pessoa é decidido:
// 1. Administrador: tudo.
// 2. Vale o nível mais específico em que a pessoa tem papel: o POP, o processo, a área e, por fim, a organização.
// 3. No mesmo nível, o papel individual vence o do grupo; entre grupos, vale o maior. O grupo padrão ("Todas as
//    pessoas") inclui todo mundo: o papel dele num lugar é o acesso padrão dali.
// 4. Área, processo ou POP com acesso restrito não herda de cima: só vale quem está na lista dele.
// 5. O acesso também nasce da atribuição: quem é responsável pela criação de um POP edita e publica esse POP (e quem
//    criou o POP, tendo a capacidade de criar, também); quem valida vê esse POP; quem confirma as regras vê as regras. Com algo dentro do processo, a pessoa vê a
//    descrição e o fluxograma dele, para ter contexto.
// 6. O papel Leitor da biblioteca só vale para consultar o publicado na Biblioteca (`consulta`). Para o resto do INCFlow,
//    quem só tem esse papel é tratado como quem não tem acesso: nada fica à vista (`visivel`), fora o que a tarefa dá.
// 7. Um acesso gravado com um papel que este código não conhece fecha o lugar: ali a pessoa fica sem papel e não herda
//    o de cima. Papel novo só entra no banco com o código que o conhece já em produção.
//
// Toda conferência é feita aqui, no servidor. O porteiro (proxy.ts) chama `guardar` antes de qualquer rota de API.

/** O que uma rota protege. Fluxograma, conversa e regra pertencem a um processo; a gravação, a um POP. */
export type Recurso = TipoDeRecurso | 'fluxograma' | 'gravacao' | 'entrevista' | 'regra';
/**
 * `navegar`: abrir a organização, a área ou o processo para chegar a algo que a pessoa vê lá dentro.
 * `regras`: ver as regras de negócio do processo (tem leitura nele ou é quem confirma as regras).
 * `consultar`: ler o documento publicado na Biblioteca (decisão 323). Quem não pode recebe "não encontrado", nunca 403.
 */
export type Exigencia = Capacidade | 'navegar' | 'regras' | 'mover' | 'consultar';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALIDADE_MS = 5_000; // quanto uma mudança de acesso pode demorar para valer em outra instância do servidor

// --- Ligado ou não -------------------------------------------------------------------------------------------------

type ErroDoBanco = { code?: string; message?: string } | null;
const semTabela = (e: ErroDoBanco) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /could not find the table|does not exist/i.test(e.message ?? ''));
const semColuna = (e: ErroDoBanco) => !!e && (e.code === '42703' || e.code === 'PGRST204');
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
  processos: Map<string, { area_id: string | null; restrito: boolean; confirmador: string | null }>;
  pops: Map<string, { processo_id: string | null; restrito: boolean; responsavel: string | null; validador: string | null; criador: string | null }>;
  areasDaOrganizacao: Map<string, string[]>;
  processosDaArea: Map<string, string[]>;
  popsDoProcesso: Map<string, string[]>;
  /** A migração 0040 foi aplicada: o POP recebe papéis e pode ter acesso restrito. */
  popComoNivel: boolean;
};
let estruturaAtual: { em: number; e: Estrutura } | null = null;

type Linha = Record<string, string | boolean | null>;
/** Todas as linhas de uma tabela do cliente, em páginas (o banco devolve no máximo 1.000 por vez). */
async function todas(tabela: string, campos: string, ordem = 'id'): Promise<{ linhas: Linha[]; erro: ErroDoBanco }> {
  const PAGINA = 1000, linhas: Linha[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase().from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO).order(ordem).range(de, de + PAGINA - 1);
    if (error) return { linhas: [], erro: error };
    linhas.push(...((data ?? []) as unknown as Linha[]));
    if ((data ?? []).length < PAGINA) return { linhas, erro: null };
  }
}
/** O mesmo, tentando sem as colunas de migrações que ainda podem faltar. `completa`: veio com todas. */
async function todasCom(tabela: string, campos: string, opcionais: string): Promise<{ linhas: Linha[]; completa: boolean }> {
  const r = await todas(tabela, `${campos}, ${opcionais}`);
  if (!r.erro) return { linhas: r.linhas, completa: true };
  if (!semColuna(r.erro)) throw r.erro;
  const s = await todas(tabela, campos);
  if (s.erro) throw s.erro;
  return { linhas: s.linhas, completa: false };
}
const agrupar = (pares: [string | null, string][]) => {
  const m = new Map<string, string[]>();
  for (const [pai, filho] of pares) if (pai) m.set(pai, [...(m.get(pai) ?? []), filho]);
  return m;
};

async function estrutura(forcar = false): Promise<Estrutura> {
  if (!forcar && estruturaAtual && Date.now() - estruturaAtual.em < VALIDADE_MS) return estruturaAtual.e;
  const [a, p, o] = await Promise.all([
    todas('areas', 'id, organizacao_id, restrito'),
    todasCom('processos', 'id, area_id, restrito', 'confirmador_regras_id'),
    todasCom('pops', 'id, processo_id, responsavel_id, validador_id, criado_por_id', 'restrito'),
  ]);
  if (a.erro) throw a.erro;
  const s = (x: string | boolean | null) => (typeof x === 'string' ? x : null);
  const areas = new Map(a.linhas.map((x) => [x.id as string, { organizacao_id: s(x.organizacao_id), restrito: !!x.restrito }]));
  const processos = new Map(p.linhas.map((x) => [x.id as string, { area_id: s(x.area_id), restrito: !!x.restrito, confirmador: s(x.confirmador_regras_id ?? null) }]));
  const pops = new Map(o.linhas.map((x) => [x.id as string, { processo_id: s(x.processo_id), restrito: !!x.restrito, responsavel: s(x.responsavel_id), validador: s(x.validador_id), criador: s(x.criado_por_id) }]));
  const e: Estrutura = {
    areas, processos, pops,
    areasDaOrganizacao: agrupar([...areas].map(([id, x]) => [x.organizacao_id, id])),
    processosDaArea: agrupar([...processos].map(([id, x]) => [x.area_id, id])),
    popsDoProcesso: agrupar([...pops].map(([id, x]) => [x.processo_id, id])),
    popComoNivel: o.completa,
  };
  estruturaAtual = { em: Date.now(), e };
  return e;
}

type Origem = 'individual' | 'grupo' | 'padrao';
/**
 * `organizacao:<id>` → o papel individual da pessoa, o maior entre os grupos dela e o do acesso padrão. `barrado`: ali há
 * um acesso com um papel que este código não conhece (ver `concessoesDe`).
 */
type Concessoes = Map<string, { individual: Papel | null; grupo: Papel | null; padrao: Papel | null; barrado?: Partial<Record<Origem, true>>; grupos?: [string, Papel][] }>;
type LinhaDeAcesso = { recurso_tipo: unknown; recurso_id: unknown; papel: unknown; grupo_id?: unknown };
const concessoesEmCache = new Map<string, { em: number; c: Concessoes }>();

/**
 * As concessões de uma pessoa, a partir das linhas dela e das dos grupos dela (o padrão entre eles). `grupos` guarda de
 * que grupo veio cada papel, para `explicar`.
 */
function montarConcessoes(individuais: LinhaDeAcesso[], dosGrupos: LinhaDeAcesso[], doPadrao: Set<string>, desconhecidos: string[]): Concessoes {
  const c: Concessoes = new Map();
  // Um papel que este código não conhece (de uma migração mais nova) não é ignorado: ele fecha o lugar. Ali a pessoa fica
  // sem papel e não herda o de cima, porque o papel novo pode ter vindo justamente para tirar acesso. Não derruba nada.
  const receber = (l: LinhaDeAcesso, origem: Origem) => {
    const chave = `${l.recurso_tipo}:${l.recurso_id}`;
    let x = c.get(chave);
    if (!x) c.set(chave, (x = { individual: null, grupo: null, padrao: null }));
    if (!ehPapel(l.papel)) { (x.barrado ??= {})[origem] = true; desconhecidos.push(String(l.papel)); return; }
    x[origem] = maiorPapel(x[origem], l.papel);
    if (origem === 'grupo') (x.grupos ??= []).push([l.grupo_id as string, l.papel]);
  };
  for (const l of individuais) receber(l, 'individual');
  for (const l of dosGrupos) receber(l, doPadrao.has(l.grupo_id as string) ? 'padrao' : 'grupo');
  return c;
}
const avisarDesconhecidos = (d: string[]) => { if (d.length) console.warn(`Acessos com papel desconhecido, tratados como sem acesso: ${d.length} (${[...new Set(d)].join(', ')})`); };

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
  const doPadrao = new Set((padrao.data ?? []).map((x) => x.id as string));
  // De mil em mil: o banco corta respostas maiores, e uma concessão que faltasse mudaria o papel da pessoa.
  const dosGrupos: { recurso_tipo: unknown; recurso_id: unknown; papel: unknown; grupo_id: unknown }[] = [];
  for (let de = 0; grupos.length; de += 1000) {
    const r = await db.from('acessos').select('recurso_tipo, recurso_id, papel, grupo_id').eq('tenant_id', TENANT_PADRAO).in('grupo_id', grupos).order('id').range(de, de + 999);
    if (r.error) throw r.error;
    dosGrupos.push(...(r.data ?? []));
    if ((r.data ?? []).length < 1000) break;
  }
  const desconhecidos: string[] = [];
  const c = montarConcessoes(ind.data ?? [], dosGrupos, doPadrao, desconhecidos);
  avisarDesconhecidos(desconhecidos);
  if (concessoesEmCache.size > 500) concessoesEmCache.clear();
  concessoesEmCache.set(pessoaId, { em: Date.now(), c });
  return c;
}

/** Depois de mudar um acesso, um grupo, uma atribuição ou a estrutura: a próxima conferência lê do banco. */
export function esquecerAcessos() {
  estruturaAtual = null;
  concessoesEmCache.clear();
}

// --- O acesso de uma pessoa ----------------------------------------------------------------------------------------

// Antes da migração, o que cada nível antigo pode (para a tela e as conferências novas não mudarem nada).
const LEGADO_COMUM: Capacidade[] = ['consultar', 'ver', 'criar', 'editar', 'publicar', 'conversas', 'organizar'];
const LEGADO_GESTOR: Capacidade[] = [...LEGADO_COMUM, 'entrevistas', 'atribuir'];

let ultimaReleitura = 0;

/** Um nível da subida: o papel achado ali, se é o individual, se é o acesso padrão e em que lugar. `nivel`: 0 na organização, 3 no POP. */
type Subida = { papel: Papel | null; individual: boolean; nivel: number; padrao: boolean; onde: { tipo: TipoDeRecurso; id: string } };

/** De onde vem o acesso de uma pessoa a um recurso (`Acesso.explicar`). */
export type Explicacao = {
  /** Nulo: sem papel, só confirma as regras do processo. */
  papel: Papel | null;
  origem: 'admin' | 'individual' | 'grupo' | 'padrao' | 'atribuicao';
  /** O lugar em que o papel foi dado (o próprio recurso ou um de cima); nulo para administrador. */
  onde: { tipo: TipoDeRecurso; id: string } | null;
  /** Os grupos que dão o papel que venceu, quando a origem é um grupo. */
  grupos: string[];
  /** A tarefa, quando a origem é uma atribuição. */
  motivo?: 'responsavel' | 'criador' | 'validador' | 'confirmador';
};

export class Acesso {
  constructor(readonly pessoa: Pessoa | null, readonly ativo: boolean, private e: Estrutura | null, private c: Concessoes | null) {}

  /** Administrador, ou sem login no desenvolvimento: tudo. */
  get total() { return !this.pessoa || this.pessoa.nivel === 'admin'; }

  /**
   * O que a pessoa recebeu neste nível: o papel individual vence o do grupo. `padrao`: só o acesso padrão. `papel` nulo:
   * o acesso dali tem um papel desconhecido, que fecha o lugar (sem papel, e sem herdar de cima). Entre grupos, o papel
   * conhecido vale: é o mínimo que a pessoa tem ali.
   */
  private noNivel(tipo: TipoDeRecurso, id: string, padrao: boolean): { papel: Papel | null; individual: boolean } | null {
    const x = this.c?.get(`${tipo}:${id}`);
    if (!x) return null;
    if (padrao) return x.padrao || x.barrado?.padrao ? { papel: x.padrao, individual: false } : null;
    if (x.individual || x.barrado?.individual) return { papel: x.individual, individual: true };
    return x.grupo || x.barrado?.grupo ? { papel: x.grupo, individual: false } : null;
  }

  /**
   * Sobe do recurso até achar o primeiro nível com papel (o mais específico vence); o acesso restrito corta a subida.
   * `nivel`: 0 na organização, 3 no POP.
   */
  private subir(tipo: TipoDeRecurso, id: string | null, padrao: boolean): Subida | null {
    if (!id || !this.e) return null;
    const aqui = (nivel: number) => { const x = this.noNivel(tipo, id, padrao); return x ? { ...x, nivel, padrao, onde: { tipo, id } } : null; };
    if (tipo === 'organizacao') return aqui(0);
    if (tipo === 'area') {
      const a = this.e.areas.get(id);
      if (!a) return null;
      return aqui(1) ?? (a.restrito ? null : this.subir('organizacao', a.organizacao_id, padrao));
    }
    if (tipo === 'processo') {
      const p = this.e.processos.get(id);
      if (!p) return null;
      return aqui(2) ?? (p.restrito ? null : this.subir('area', p.area_id, padrao));
    }
    const o = this.e.pops.get(id);
    if (!o) return null;
    return aqui(3) ?? (o.restrito ? null : this.subir('processo', o.processo_id, padrao));
  }

  /**
   * O papel que vem das concessões, com a herança. Vale o mais específico, e no mesmo nível o individual vence o
   * grupo. O acesso padrão é um piso (decisão 183): definido num nível mais específico, ele não rebaixa quem herda
   * um papel maior de cima; senão, mudar o padrão de uma área tiraria o Gestor de quem cuida dela.
   */
  private concedido(tipo: TipoDeRecurso, id: string): Papel | null {
    return this.concessaoQueVale(tipo, id)?.papel ?? null;
  }

  /** O mesmo, dizendo de que lugar veio o papel que vale. `papel` nulo: um papel desconhecido fechou o lugar. */
  private concessaoQueVale(tipo: TipoDeRecurso, id: string): Subida | null {
    const proprio = this.subir(tipo, id, false);
    const padrao = this.subir(tipo, id, true);
    if (!proprio || !padrao) return proprio ?? padrao;
    if (proprio.nivel > padrao.nivel || (proprio.nivel === padrao.nivel && proprio.individual)) return proprio;
    // O maior dos dois; no empate, o da própria pessoa.
    return maiorPapel(proprio.papel, padrao.papel) === padrao.papel && proprio.papel !== padrao.papel ? padrao : proprio;
  }

  /**
   * Por que a pessoa tem acesso ao recurso: o papel que vale, de onde ele vem e em que lugar foi dado. Sai da mesma conta
   * de `papel`, e diz sempre o mesmo papel. `null`: sem acesso. Com papel dado e tarefa empatados, mostra o papel dado.
   */
  explicar(tipo: TipoDeRecurso, id: string | null | undefined): Explicacao | null {
    if (!id) return null;
    if (this.total) return { papel: 'gestor', origem: 'admin', onde: null, grupos: [] };
    if (!this.ativo || !this.e) return null;
    const dada = this.concessaoQueVale(tipo, id);
    const daConcessao = (): Explicacao | null => {
      if (!dada?.papel) return null;
      const origem = dada.padrao ? 'padrao' : dada.individual ? 'individual' : 'grupo';
      const la = this.c?.get(`${dada.onde.tipo}:${dada.onde.id}`);
      return { papel: dada.papel, origem, onde: dada.onde, grupos: origem === 'grupo' ? (la?.grupos ?? []).filter(([, p]) => p === dada.papel).map(([g]) => g) : [] };
    };
    const daTarefa = (papel: Papel | null, motivo: NonNullable<Explicacao['motivo']>): Explicacao => ({ papel, origem: 'atribuicao', onde: { tipo, id }, grupos: [], motivo });
    if (tipo === 'processo') return daConcessao() ?? (this.confirma(id) ? daTarefa(null, 'confirmador') : null);
    if (tipo !== 'pop') return daConcessao();
    const o = this.e.pops.get(id);
    if (!o) return null;
    const eu = this.pessoa!.id;
    const tarefa = this.donoDoPop(id) ? daTarefa('editor', o.responsavel === eu ? 'responsavel' : 'criador') : o.validador === eu ? daTarefa('leitor', 'validador') : null;
    const herdado = dada?.papel ?? null;
    return tarefa && maiorPapel(herdado, tarefa.papel) !== herdado ? tarefa : daConcessao();
  }

  /** O papel da pessoa no recurso, já com a herança e com o que nasce da atribuição. `null`: sem acesso. */
  papel(tipo: TipoDeRecurso, id: string | null | undefined): Papel | null {
    if (!id) return null;
    if (this.total) return 'gestor';
    if (!this.ativo || !this.e) return null;
    const herdado = this.concedido(tipo, id);
    if (tipo !== 'pop') return herdado;
    const o = this.e.pops.get(id);
    if (!o) return null;
    // O POP próprio (donoDoPop, a mesma regra de mover e copiar): quem é dono edita e publica. Quem valida vê.
    return maiorPapel(herdado, this.donoDoPop(id) ? 'editor' : o.validador === this.pessoa!.id ? 'leitor' : null);
  }

  /** É o dono do POP (a regra do POP próprio): responsável pela criação, ou criou o POP e ainda pode criar ali. */
  donoDoPop(id: string | null | undefined): boolean {
    if (!id || !this.ativo || !this.e || !this.pessoa) return false;
    const o = this.e.pops.get(id);
    if (!o) return false;
    const eu = this.pessoa.id;
    return o.responsavel === eu || (o.criador === eu && podeNoPapel(this.concedido('pop', id), 'criar'));
  }

  /**
   * Move e copia o POP (decisão 230): quem organiza (Gestor) e o dono do POP. O destino é conferido à parte: a
   * pessoa precisa poder criar POPs no processo de destino.
   */
  moveOuCopia(id: string | null | undefined): boolean {
    if (!id) return false;
    if (this.total) return true;
    if (!this.ativo) return this.legado().includes('organizar');
    return this.pode('pop', id, 'organizar') || this.donoDoPop(id);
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

  /** É quem confirma as regras de negócio do processo. */
  confirma(processoId: string | null | undefined): boolean {
    return !!processoId && !!this.pessoa && this.e?.processos.get(processoId)?.confirmador === this.pessoa.id;
  }

  /** Vê as regras de negócio do processo: tem leitura nele ou é quem confirma. */
  veRegras(processoId: string | null | undefined): boolean {
    return this.total || !this.ativo || this.pode('processo', processoId, 'ver') || this.confirma(processoId);
  }

  /**
   * Tem o recurso à vista no INCFlow: vê o recurso ou algo dentro dele (para navegar até lá). Ter papel não basta: o
   * Leitor da biblioteca só consulta.
   */
  visivel(tipo: TipoDeRecurso, id: string | null | undefined): boolean {
    if (!id) return false;
    if (this.total || !this.ativo) return true;
    if (veOIncflow(this.papel(tipo, id))) return true;
    if (!this.e || tipo === 'pop') return false;
    if (tipo === 'processo') return this.confirma(id) || (this.e.popsDoProcesso.get(id) ?? []).some((o) => veOIncflow(this.papel('pop', o)));
    if (tipo === 'area') return (this.e.processosDaArea.get(id) ?? []).some((p) => this.visivel('processo', p));
    return (this.e.areasDaOrganizacao.get(id) ?? []).some((a) => this.visivel('area', a));
  }

  /**
   * Pode ler o documento publicado na Biblioteca (decisão 323): o POP em que tem papel; o processo em que tem papel,
   * confirma as regras ou tem papel num POP. Aqui vale qualquer papel, até o Leitor da biblioteca.
   */
  consulta(tipo: 'processo' | 'pop', id: string | null | undefined): boolean {
    if (!id) return false;
    if (this.total || !this.ativo) return true;
    if (this.papel(tipo, id)) return true;
    return tipo === 'processo' && (this.confirma(id) || (this.e?.popsDoProcesso.get(id) ?? []).some((o) => !!this.papel('pop', o)));
  }

  /**
   * Usa o INCFlow: vê algo em algum lugar, ou tem um POP para criar ou validar, ou regras para confirmar. Só a parte que
   * não lê o banco: as conversas com a Maia e as outras tarefas são conferidas por fora.
   */
  usaOIncflow(): boolean {
    if (this.total || !this.ativo || this.temAlgum('ver')) return true;
    const eu = this.pessoa!.id;
    for (const o of this.e?.pops.values() ?? []) if (o.responsavel === eu || o.validador === eu) return true;
    for (const p of this.e?.processos.values() ?? []) if (p.confirmador === eu) return true;
    return false;
  }

  /** Tem a capacidade em algum lugar (para o que não pertence a um recurso, como melhorar um texto com IA). */
  temAlgum(...caps: Capacidade[]): boolean {
    if (this.total) return true;
    if (!this.ativo) return caps.some((c) => this.legado().includes(c));
    for (const x of this.c?.values() ?? []) {
      // O papel individual vence os outros dali, também quando é um papel desconhecido (que não dá nada).
      const papel = x.barrado?.individual ? null : x.individual ?? maiorPapel(x.grupo, x.padrao);
      if (papel && caps.some((c) => podeNoPapel(papel, c))) return true;
    }
    // Quem tem um POP próprio (é responsável por ele, ou criou) edita e publica esse POP.
    if (caps.some((c) => c === 'editar' || c === 'publicar')) for (const [id, o] of this.e?.pops ?? []) if ((o.responsavel === this.pessoa!.id || o.criador === this.pessoa!.id) && this.pode('pop', id, 'editar')) return true;
    return false;
  }

  /** O recurso não está na estrutura guardada (acabou de ser criado em outra instância): lê de novo. */
  async atualizarSeFaltar(tipo: TipoDeRecurso, id: string) {
    if (!this.ativo || this.total || tipo === 'organizacao') return;
    if (tipo === 'area' ? this.e?.areas.has(id) : tipo === 'processo' ? this.e?.processos.has(id) : this.e?.pops.has(id)) return;
    // No máximo uma releitura por segundo: pedir ids que não existem não pode virar três leituras completas por pedido.
    if (Date.now() - ultimaReleitura < 1000) return;
    ultimaReleitura = Date.now();
    this.e = await estrutura(true);
  }

  /** Recusa com 404 (sem acesso, como se não existisse) ou 403 (vê, mas não pode fazer isso). */
  async exigir(recurso: Recurso, id: string | null | undefined, exigencia: Exigencia, opcoes: { proprio?: boolean } = {}): Promise<void> {
    if (this.total) return;
    if (!this.ativo) {
      const cap = exigencia === 'mover' ? 'organizar' : exigencia;
      if (cap !== 'navegar' && cap !== 'regras' && cap !== 'consultar' && !this.legado().includes(cap)) throw new ErroApi(403, NEGADO[exigencia]);
      return;
    }
    const masculino = recurso === 'processo' || recurso === 'pop' || recurso === 'fluxograma';
    const naoEncontrado = () => new ErroApi(404, `${NOME[recurso]} não ${masculino ? 'encontrado' : 'encontrada'}`);
    if (!id || !UUID.test(id)) throw naoEncontrado();
    const alvo = await alvoDe(recurso, id);
    if (!alvo) throw naoEncontrado();
    // A pessoa convidada conversa com a Maia sem precisar de papel no processo.
    if (opcoes.proprio && alvo.entrevistado && alvo.entrevistado === this.pessoa!.id) return;
    if (!alvo.id) throw naoEncontrado(); // fora de qualquer processo: só administradores
    await this.atualizarSeFaltar(alvo.tipo, alvo.id);
    if (exigencia === 'consultar') {
      if ((alvo.tipo === 'processo' || alvo.tipo === 'pop') && this.consulta(alvo.tipo, alvo.id)) return;
      throw naoEncontrado();
    }
    const aVista = this.visivel(alvo.tipo, alvo.id);
    if (!aVista) throw naoEncontrado();
    if (exigencia === 'navegar') return;
    if (exigencia === 'regras') {
      if (alvo.tipo === 'processo' && this.veRegras(alvo.id)) return;
      throw new ErroApi(403, NEGADO.regras);
    }
    if (exigencia === 'mover') {
      if (alvo.tipo === 'pop' && this.moveOuCopia(alvo.id)) return;
      throw new ErroApi(403, NEGADO.mover);
    }
    if (this.pode(alvo.tipo, alvo.id, exigencia)) return;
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
    if (!this.ativo) return { ativo: false, papel: null, admin, pode: this.legado(), regras: true, mover: this.legado().includes('organizar') };
    const alvo = UUID.test(id) ? await alvoDe(recurso, id) : null;
    if (this.total) {
      // Sem a migração 0040, o POP ainda não recebe papéis: o botão "Acessos" dele não aparece.
      const semNivel = alvo?.tipo === 'pop' && !(await estrutura()).popComoNivel;
      return { ativo: true, papel: 'gestor', admin: true, pode: semNivel ? PACOTE.gestor.filter((c) => c !== 'acessos') : PACOTE.gestor, regras: true, mover: true };
    }
    if (!alvo?.id) return { ativo: true, papel: null, admin, pode: [] };
    await this.atualizarSeFaltar(alvo.tipo, alvo.id);
    const papel = this.papel(alvo.tipo, alvo.id);
    let pode = papel ? [...PACOTE[papel]] : [];
    if (alvo.tipo === 'pop' && !this.e?.popComoNivel) pode = pode.filter((c) => c !== 'acessos');
    const noProcesso = alvo.tipo === 'processo';
    return { ativo: true, papel, admin, pode, contexto: noProcesso && !veOIncflow(papel) && this.visivel('processo', alvo.id), regras: noProcesso ? this.veRegras(alvo.id) : undefined, mover: alvo.tipo === 'pop' ? this.moveOuCopia(alvo.id) : undefined };
  }
}

const NOME: Record<Recurso, string> = {
  organizacao: 'Organização', area: 'Área', processo: 'Processo', pop: 'POP', fluxograma: 'Fluxograma', gravacao: 'Gravação', entrevista: 'Entrevista', regra: 'Regra',
};
const NEGADO: Record<Exigencia, string> = {
  navegar: 'Você não tem acesso.',
  consultar: 'Você não tem acesso.',
  ver: 'Você não tem acesso.',
  regras: 'Seu acesso não permite ver as regras de negócio.',
  mover: 'Só quem é gestor ou responsável pela criação deste POP pode mover ou copiar.',
  validar: 'Seu acesso não permite validar este POP.',
  confirmar: 'Seu acesso não permite propor nem confirmar regras de negócio.',
  criar: 'Seu acesso não permite criar POPs aqui.',
  editar: 'Seu acesso não permite editar.',
  publicar: 'Seu acesso não permite publicar.',
  conversas: 'Seu acesso não permite ver as conversas de outras pessoas com a Maia.',
  organizar: 'Seu acesso não permite criar, mover, arquivar ou excluir.',
  entrevistas: 'Seu acesso não permite gerenciar as conversas com a Maia.',
  atribuir: 'Seu acesso não permite escolher responsáveis.',
  acessos: 'Seu acesso não permite gerenciar acessos.',
};

/** A que organização, área, processo ou POP o recurso pertence (`id` nulo: a nenhum processo). `null`: não existe. */
async function alvoDe(recurso: Recurso, id: string): Promise<{ tipo: TipoDeRecurso; id: string | null; entrevistado?: string | null } | null> {
  if (recurso === 'organizacao' || recurso === 'area' || recurso === 'processo' || recurso === 'pop') return { tipo: recurso, id };
  const db = supabase();
  const um = async (tabela: string, campos: string) => {
    const { data, error } = await db.from(tabela).select(campos).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
    if (error) throw error;
    return data as unknown as Record<string, string | null> | null;
  };
  if (recurso === 'gravacao') {
    const l = await um('gravacoes', 'processo_id, pop_id');
    return l && (l.pop_id ? { tipo: 'pop', id: l.pop_id } : { tipo: 'processo', id: l.processo_id });
  }
  if (recurso === 'entrevista') {
    const l = await um('entrevistas', 'processo_id, entrevistado_id');
    return l && { tipo: 'processo', id: l.processo_id, entrevistado: l.entrevistado_id };
  }
  const l = await um(recurso === 'fluxograma' ? 'fluxogramas' : 'regras', 'processo_id');
  return l && { tipo: 'processo', id: l.processo_id };
}

/** O acesso de uma pessoa (a logada vem de `meuAcesso`, em sessao.ts). */
export async function acessoDe(pessoa: Pessoa | null): Promise<Acesso> {
  const ativo = await acessosAtivos();
  if (!ativo || !pessoa || pessoa.nivel === 'admin') return new Acesso(pessoa, ativo, null, null);
  const [e, c] = await Promise.all([estrutura(), concessoesDe(pessoa.id)]);
  return new Acesso(pessoa, true, e, c);
}

/**
 * O acesso de cada pessoa da lista, para as telas que conferem todo mundo de uma vez (quem-acessa.ts): a estrutura e as
 * tabelas de acesso são lidas uma vez, e não uma vez por pessoa. Nada fica guardado entre um pedido e outro.
 */
export async function acessosDeTodos(pessoas: Pessoa[]): Promise<Map<string, Acesso>> {
  if (!(await acessosAtivos())) return new Map(pessoas.map((p) => [p.id, new Acesso(p, false, null, null)]));
  const [e, a, gp, g] = await Promise.all([estrutura(), todas('acessos', 'recurso_tipo, recurso_id, papel, pessoa_id, grupo_id'), todas('grupo_pessoas', 'grupo_id, pessoa_id', 'grupo_id,pessoa_id'), todas('grupos', 'id, padrao')]);
  for (const r of [a, gp, g]) if (r.erro) throw r.erro;
  const doPadrao = new Set(g.linhas.filter((x) => x.padrao).map((x) => x.id as string));
  // As linhas de acesso de cada pessoa e de cada grupo.
  const daPessoa = new Map<string, LinhaDeAcesso[]>(), doGrupo = new Map<string, LinhaDeAcesso[]>();
  for (const l of a.linhas as unknown as (LinhaDeAcesso & { pessoa_id: string | null; grupo_id: string | null })[]) {
    const [mapa, dono] = l.pessoa_id ? [daPessoa, l.pessoa_id] : [doGrupo, l.grupo_id];
    if (dono) mapa.set(dono, [...(mapa.get(dono) ?? []), l]);
  }
  const gruposDe = agrupar(gp.linhas.map((l) => [l.pessoa_id as string, l.grupo_id as string]));
  const desconhecidos: string[] = [];
  const todos = new Map<string, Acesso>();
  for (const p of pessoas) {
    if (p.nivel === 'admin') { todos.set(p.id, new Acesso(p, true, null, null)); continue; }
    const grupos = new Set([...(gruposDe.get(p.id) ?? []), ...doPadrao]);
    const c = montarConcessoes(daPessoa.get(p.id) ?? [], [...grupos].flatMap((id) => doGrupo.get(id) ?? []), doPadrao, desconhecidos);
    todos.set(p.id, new Acesso(p, true, e, c));
  }
  avisarDesconhecidos(desconhecidos);
  return todos;
}

/** A migração 0040 foi aplicada: o POP recebe papéis e pode ter acesso restrito. */
export async function popComoNivel(): Promise<boolean> {
  return (await acessosAtivos()) && (await estrutura()).popComoNivel;
}
