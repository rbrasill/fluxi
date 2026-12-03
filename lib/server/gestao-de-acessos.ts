import 'server-only';
import { z } from 'zod';
import { NOME_DO_PAPEL, NOME_DO_RECURSO, PAPEIS_DO_PADRAO, type Papel, type TipoDeRecurso } from '@/lib/acesso/papeis';
import { acessosAtivos, esquecerAcessos, popComoNivel } from './acesso';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// Gestão do controle de acesso (decisões 178 e 179): grupos, o papel de cada pessoa ou grupo em cada organização,
// área, processo e POP, o acesso padrão, o acesso restrito e o histórico das mudanças. Quem pode chamar cada função é conferido nas rotas.

const Id = z.string().uuid();
const RECURSOS = ['organizacao', 'area', 'processo', 'pop'] as const;
const PAPEIS = ['gestor', 'editor', 'colaborador', 'leitor'] as const;
const TABELA: Record<TipoDeRecurso, string> = { organizacao: 'organizacoes', area: 'areas', processo: 'processos', pop: 'pops' };
const ARTIGO: Record<TipoDeRecurso, string> = { organizacao: 'na organização', area: 'na área', processo: 'no processo', pop: 'no POP' };
const ACIMA: Record<TipoDeRecurso, { tipo: TipoDeRecurso; coluna: string } | null> = {
  pop: { tipo: 'processo', coluna: 'processo_id' }, processo: { tipo: 'area', coluna: 'area_id' }, area: { tipo: 'organizacao', coluna: 'organizacao_id' }, organizacao: null,
};

async function exigirAtivo(recurso?: TipoDeRecurso) {
  if (!(await acessosAtivos())) throw new ErroApi(503, 'O controle de acesso por papéis ainda não está disponível.', 'sem_migracao');
  if (recurso === 'pop' && !(await popComoNivel())) throw new ErroApi(503, 'O acesso por POP ainda não está disponível.', 'sem_migracao');
}
const ok = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };

async function registrar(quem: Pessoa | null, acao: string, descricao: string) {
  const { error } = await supabase().from('acesso_eventos').insert({ tenant_id: TENANT_PADRAO, autor_id: quem?.id ?? null, autor_nome: quem?.nome ?? '', acao, descricao });
  if (error) console.error('Histórico de acessos não gravado:', error);
}

// --- Grupos --------------------------------------------------------------------------------------------------------

export const GrupoNovoSchema = z.object({ nome: z.string().trim().min(2, 'Dê um nome ao grupo.').max(80), descricao: z.string().trim().max(300).optional() });
export const GrupoAlteracaoSchema = z.object({
  nome: z.string().trim().min(2, 'Dê um nome ao grupo.').max(80).optional(),
  descricao: z.string().trim().max(300).optional(),
  pessoas: z.array(Id).max(5000).optional(),
});
type LinhaGrupo = { id: string; nome: string; descricao: string; padrao: boolean };
const nomeRepetido = (e: { code?: string }) => { if (e.code === '23505') throw new ErroApi(409, 'Já existe um grupo com esse nome.'); throw e; };

/** Os grupos, com quem faz parte de cada um. `ativo: false`: falta a migração 0039. */
export async function listarGrupos() {
  if (!(await acessosAtivos())) return { ativo: false as const, grupos: [] };
  const db = supabase();
  const [g, gp, a, p] = await Promise.all([
    db.from('grupos').select('id, nome, descricao, padrao').eq('tenant_id', TENANT_PADRAO).order('nome'),
    db.from('grupo_pessoas').select('grupo_id, pessoa_id').eq('tenant_id', TENANT_PADRAO).limit(20000),
    db.from('acessos').select('grupo_id').eq('tenant_id', TENANT_PADRAO).not('grupo_id', 'is', null).limit(20000),
    db.from('pessoas').select('id', { count: 'exact', head: true }).eq('tenant_id', TENANT_PADRAO),
  ]);
  for (const r of [g, gp, a, p]) if (r.error) throw r.error;
  const membros = new Map<string, string[]>();
  for (const l of gp.data ?? []) membros.set(l.grupo_id as string, [...(membros.get(l.grupo_id as string) ?? []), l.pessoa_id as string]);
  const acessos = new Map<string, number>();
  for (const l of a.data ?? []) acessos.set(l.grupo_id as string, (acessos.get(l.grupo_id as string) ?? 0) + 1);
  const grupos = ((g.data ?? []) as LinhaGrupo[]).map((x) => ({
    ...x, pessoas: x.padrao ? [] : membros.get(x.id) ?? [], total_pessoas: x.padrao ? p.count ?? 0 : (membros.get(x.id) ?? []).length, total_acessos: acessos.get(x.id) ?? 0,
  }));
  return { ativo: true as const, grupos: grupos.sort((x, y) => Number(y.padrao) - Number(x.padrao) || x.nome.localeCompare(y.nome, 'pt-BR')) };
}

async function grupo(id: string) {
  const g = ok(await supabase().from('grupos').select('id, nome, descricao, padrao').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle()) as LinhaGrupo | null;
  if (!g) throw new ErroApi(404, 'Grupo não encontrado');
  return g;
}

export async function criarGrupo(d: z.infer<typeof GrupoNovoSchema>, quem: Pessoa | null) {
  await exigirAtivo();
  const { data, error } = await supabase().from('grupos').insert({ tenant_id: TENANT_PADRAO, nome: d.nome, descricao: d.descricao ?? '', criado_por_id: quem?.id ?? null }).select('id').single();
  if (error) nomeRepetido(error);
  await registrar(quem, 'grupo_criado', `Criou o grupo ${d.nome}.`);
  return { id: data!.id as string };
}

export async function alterarGrupo(id: string, d: z.infer<typeof GrupoAlteracaoSchema>, quem: Pessoa | null) {
  await exigirAtivo();
  const g = await grupo(id);
  if (g.padrao) throw new ErroApi(409, 'O grupo padrão reúne todas as pessoas e não pode ser alterado.');
  const db = supabase();
  if (d.nome !== undefined || d.descricao !== undefined) {
    const { error } = await db.from('grupos').update({ ...(d.nome !== undefined ? { nome: d.nome } : {}), ...(d.descricao !== undefined ? { descricao: d.descricao } : {}), atualizado_em: new Date().toISOString() })
      .eq('tenant_id', TENANT_PADRAO).eq('id', id);
    if (error) nomeRepetido(error);
    if (d.nome && d.nome !== g.nome) await registrar(quem, 'grupo_renomeado', `Renomeou o grupo ${g.nome} para ${d.nome}.`);
  }
  if (d.pessoas) {
    const novas = [...new Set(d.pessoas)];
    const [atuais, existentes] = await Promise.all([
      db.from('grupo_pessoas').select('pessoa_id').eq('grupo_id', id),
      novas.length ? db.from('pessoas').select('id, nome').eq('tenant_id', TENANT_PADRAO).in('id', novas) : Promise.resolve({ data: [], error: null }),
    ]);
    if (atuais.error) throw atuais.error;
    if (existentes.error) throw existentes.error;
    const nomes = new Map((existentes.data ?? []).map((x) => [x.id as string, x.nome as string]));
    const antes = new Set((atuais.data ?? []).map((x) => x.pessoa_id as string));
    const entram = novas.filter((x) => nomes.has(x) && !antes.has(x));
    const saem = [...antes].filter((x) => !novas.includes(x));
    if (saem.length) ok(await db.from('grupo_pessoas').delete().eq('grupo_id', id).in('pessoa_id', saem));
    if (entram.length) ok(await db.from('grupo_pessoas').insert(entram.map((pessoa_id) => ({ grupo_id: id, pessoa_id, tenant_id: TENANT_PADRAO }))));
    if (entram.length || saem.length) {
      const partes = [entram.length ? `incluiu ${entram.map((x) => nomes.get(x)).join(', ')}` : '', saem.length ? `tirou ${saem.length} ${saem.length === 1 ? 'pessoa' : 'pessoas'}` : ''].filter(Boolean).join(' e ');
      await registrar(quem, 'grupo_pessoas', `No grupo ${d.nome ?? g.nome}, ${partes}.`);
    }
  }
  esquecerAcessos();
  return { ok: true };
}

export async function excluirGrupo(id: string, quem: Pessoa | null) {
  await exigirAtivo();
  const g = await grupo(id);
  if (g.padrao) throw new ErroApi(409, 'O grupo padrão não pode ser excluído.');
  ok(await supabase().from('grupos').delete().eq('tenant_id', TENANT_PADRAO).eq('id', id));
  await registrar(quem, 'grupo_excluido', `Excluiu o grupo ${g.nome}. Os acessos dados por ele deixaram de valer.`);
  esquecerAcessos();
  return { ok: true };
}

// --- Acessos de um recurso -----------------------------------------------------------------------------------------

export const RecursoSchema = z.object({ recurso: z.enum(RECURSOS), id: Id });
export const DefinirSchema = RecursoSchema.extend({ titular: z.object({ tipo: z.enum(['pessoa', 'grupo']), id: Id }), papel: z.enum(PAPEIS).nullable() });
export const RestritoSchema = z.object({ recurso: z.enum(['area', 'processo', 'pop']), id: Id, restrito: z.boolean() });

type No = { tipo: TipoDeRecurso; id: string; nome: string; restrito: boolean };
/** O recurso e o que está acima dele (o processo, a área e a organização de um POP), do mais específico para o mais geral. */
async function cadeia(tipo: TipoDeRecurso, id: string): Promise<No[]> {
  const db = supabase();
  const nos: No[] = [];
  let atual: { tipo: TipoDeRecurso; id: string | null } = { tipo, id };
  while (atual.id) {
    const acima = ACIMA[atual.tipo];
    const campos = acima ? `id, nome, restrito, ${acima.coluna}` : 'id, nome';
    const l = ok(await db.from(TABELA[atual.tipo]).select(campos).eq('tenant_id', TENANT_PADRAO).eq('id', atual.id).maybeSingle()) as unknown as Record<string, string | boolean | null> | null;
    if (!l) { if (!nos.length) throw new ErroApi(404, `${NOME_DO_RECURSO[tipo]} não ${tipo === 'processo' || tipo === 'pop' ? 'encontrado' : 'encontrada'}`); break; }
    nos.push({ tipo: atual.tipo, id: l.id as string, nome: l.nome as string, restrito: !!l.restrito });
    if (!acima) break;
    atual = { tipo: acima.tipo, id: l[acima.coluna] as string | null };
  }
  return nos;
}

type Titular = { tipo: 'pessoa' | 'grupo'; id: string; nome: string; email?: string; padrao?: boolean; total_pessoas?: number };

/** Quem tem acesso ao recurso por atribuição (decisão 179): não se muda aqui, sai junto com a atribuição. */
async function atribuidos(no: No, titulares: Map<string, Titular>) {
  const db = supabase();
  const lista: { titular: Titular; papel: Papel | null; motivo: string }[] = [];
  const de = (id: unknown, papel: Papel | null, motivo: string) => { const t = typeof id === 'string' ? titulares.get(`pessoa:${id}`) : null; if (t) lista.push({ titular: t, papel, motivo }); };
  if (no.tipo === 'pop') {
    const { data } = await db.from('pops').select('responsavel_id, validador_id').eq('tenant_id', TENANT_PADRAO).eq('id', no.id).maybeSingle();
    de(data?.responsavel_id, 'editor', 'Responsável pela criação');
    de(data?.validador_id, 'leitor', 'Valida o POP');
  } else if (no.tipo === 'processo') {
    const { data } = await db.from('processos').select('confirmador_regras_id').eq('tenant_id', TENANT_PADRAO).eq('id', no.id).maybeSingle();
    de(data?.confirmador_regras_id, null, 'Confirma as regras');
  }
  return lista;
}

/** Quem tem acesso ao recurso: os acessos dados nele, os herdados de cima e quem ainda pode ser incluído. */
export async function doRecurso(tipo: TipoDeRecurso, id: string) {
  await exigirAtivo(tipo);
  const nos = await cadeia(tipo, id);
  const db = supabase();
  const [a, p, g, gp] = await Promise.all([
    db.from('acessos').select('recurso_tipo, recurso_id, pessoa_id, grupo_id, papel').eq('tenant_id', TENANT_PADRAO).in('recurso_id', nos.map((n) => n.id)),
    db.from('pessoas').select('id, nome, email, nivel').eq('tenant_id', TENANT_PADRAO).order('nome'),
    db.from('grupos').select('id, nome, padrao').eq('tenant_id', TENANT_PADRAO).order('nome'),
    db.from('grupo_pessoas').select('grupo_id').eq('tenant_id', TENANT_PADRAO).limit(20000),
  ]);
  for (const r of [a, p, g, gp]) if (r.error) throw r.error;
  const pessoas = (p.data ?? []) as { id: string; nome: string; email: string; nivel: string }[];
  const tamanho = new Map<string, number>();
  for (const l of gp.data ?? []) tamanho.set(l.grupo_id as string, (tamanho.get(l.grupo_id as string) ?? 0) + 1);
  const titulares = new Map<string, Titular>();
  for (const x of pessoas) titulares.set(`pessoa:${x.id}`, { tipo: 'pessoa', id: x.id, nome: x.nome, email: x.email });
  for (const x of (g.data ?? []) as { id: string; nome: string; padrao: boolean }[]) {
    titulares.set(`grupo:${x.id}`, { tipo: 'grupo', id: x.id, nome: x.nome, padrao: x.padrao, total_pessoas: x.padrao ? pessoas.length : tamanho.get(x.id) ?? 0 });
  }
  const todasAsLinhas = ((a.data ?? []) as { recurso_tipo: TipoDeRecurso; recurso_id: string; pessoa_id: string | null; grupo_id: string | null; papel: Papel }[])
    .map((l) => ({ ...l, titular: titulares.get(l.pessoa_id ? `pessoa:${l.pessoa_id}` : `grupo:${l.grupo_id}`) }))
    .filter((l): l is typeof l & { titular: Titular } => !!l.titular);
  // O acesso padrão é o papel do grupo "Todas as pessoas": aparece à parte, não na lista.
  const linhas = todasAsLinhas.filter((l) => !l.titular.padrao);
  const doPadrao = (n: No) => todasAsLinhas.find((l) => l.titular.padrao && l.recurso_tipo === n.tipo && l.recurso_id === n.id);
  const grupoPadrao = [...titulares.values()].find((t) => t.padrao) ?? null;
  let padraoHerdado: { papel: Papel; origem: { tipo: TipoDeRecurso; nome: string } } | null = null;
  for (let i = 1; i < nos.length && !nos[i - 1].restrito && !padraoHerdado; i++) {
    const l = doPadrao(nos[i]);
    if (l) padraoHerdado = { papel: l.papel, origem: { tipo: nos[i].tipo, nome: nos[i].nome } };
  }
  const ordem = (x: { titular: Titular }, y: { titular: Titular }) => Number(y.titular.tipo === 'grupo') - Number(x.titular.tipo === 'grupo') || x.titular.nome.localeCompare(y.titular.nome, 'pt-BR');
  const eu = nos[0];
  const diretos = linhas.filter((l) => l.recurso_tipo === eu.tipo && l.recurso_id === eu.id).sort(ordem).map((l) => ({ titular: l.titular, papel: l.papel }));
  const comDireto = new Set(diretos.map((d) => `${d.titular.tipo}:${d.titular.id}`));
  // Herdados: de cima para baixo, até encontrar um nível com acesso restrito (ele não herda do que está acima).
  const herdados: { titular: Titular; papel: Papel; origem: { tipo: TipoDeRecurso; nome: string } }[] = [];
  for (let i = 1; i < nos.length && !nos[i - 1].restrito; i++) {
    for (const l of linhas.filter((x) => x.recurso_tipo === nos[i].tipo && x.recurso_id === nos[i].id).sort(ordem)) {
      const chave = `${l.titular.tipo}:${l.titular.id}`;
      if (comDireto.has(chave)) continue; // o acesso dado aqui vence o herdado
      comDireto.add(chave);
      herdados.push({ titular: l.titular, papel: l.papel, origem: { tipo: nos[i].tipo, nome: nos[i].nome } });
    }
  }
  const dados = new Set(diretos.map((d) => `${d.titular.tipo}:${d.titular.id}`));
  return {
    recurso: { tipo: eu.tipo, id: eu.id, nome: eu.nome, restrito: eu.restrito },
    acima: nos.slice(1).map((n) => ({ tipo: n.tipo, nome: n.nome })),
    // O que toda pessoa cadastrada recebe aqui: o papel dado neste nível, ou o que vem de cima.
    padrao: grupoPadrao && { grupo_id: grupoPadrao.id, papel: doPadrao(eu)?.papel ?? null, herdado: padraoHerdado },
    atribuidos: await atribuidos(eu, titulares),
    diretos, herdados,
    administradores: pessoas.filter((x) => x.nivel === 'admin').length,
    disponiveis: {
      grupos: [...titulares.values()].filter((t) => t.tipo === 'grupo' && !t.padrao && !dados.has(`grupo:${t.id}`)),
      pessoas: [...titulares.values()].filter((t) => t.tipo === 'pessoa' && !dados.has(`pessoa:${t.id}`)),
    },
  };
}

/** Dá, muda ou tira (com `papel: null`) o papel de uma pessoa ou de um grupo no recurso. */
export async function definir(d: z.infer<typeof DefinirSchema>, quem: Pessoa | null) {
  await exigirAtivo(d.recurso);
  const db = supabase();
  const [no] = await cadeia(d.recurso, d.id);
  const t = ok(await db.from(d.titular.tipo === 'pessoa' ? 'pessoas' : 'grupos').select(d.titular.tipo === 'pessoa' ? 'id, nome' : 'id, nome, padrao').eq('tenant_id', TENANT_PADRAO).eq('id', d.titular.id).maybeSingle()) as unknown as { id: string; nome: string; padrao?: boolean } | null;
  if (!t) throw new ErroApi(404, d.titular.tipo === 'pessoa' ? 'Pessoa não encontrada' : 'Grupo não encontrado');
  // O acesso padrão vale para todo mundo: nunca dá gestão.
  if (t.padrao && d.papel && !PAPEIS_DO_PADRAO.includes(d.papel)) throw new ErroApi(409, 'O acesso padrão só pode ser Leitor ou Editor.');
  const coluna = d.titular.tipo === 'pessoa' ? 'pessoa_id' : 'grupo_id';
  const atual = ok(await db.from('acessos').select('id, papel').eq('tenant_id', TENANT_PADRAO).eq('recurso_tipo', d.recurso).eq('recurso_id', d.id).eq(coluna, t.id).maybeSingle()) as { id: string; papel: Papel } | null;
  const quemE = d.titular.tipo === 'grupo' ? `ao grupo ${t.nome}` : `a ${t.nome}`;
  const deQuem = d.titular.tipo === 'grupo' ? `do grupo ${t.nome}` : `de ${t.nome}`;
  const onde = `${ARTIGO[d.recurso]} ${no.nome}`;
  if (!d.papel) {
    if (atual) {
      ok(await db.from('acessos').delete().eq('id', atual.id));
      await registrar(quem, 'acesso_tirado', t.padrao ? `Tirou o acesso padrão ${onde} (era ${NOME_DO_PAPEL[atual.papel]}).` : `Tirou o acesso ${deQuem} ${onde} (era ${NOME_DO_PAPEL[atual.papel]}).`);
    }
  } else if (atual) {
    if (atual.papel !== d.papel) {
      ok(await db.from('acessos').update({ papel: d.papel, atualizado_em: new Date().toISOString() }).eq('id', atual.id));
      await registrar(quem, 'acesso_mudado', t.padrao ? `Mudou o acesso padrão ${onde}: de ${NOME_DO_PAPEL[atual.papel]} para ${NOME_DO_PAPEL[d.papel]}.` : `Mudou o papel ${deQuem} ${onde}: de ${NOME_DO_PAPEL[atual.papel]} para ${NOME_DO_PAPEL[d.papel]}.`);
    }
  } else {
    ok(await db.from('acessos').insert({ tenant_id: TENANT_PADRAO, recurso_tipo: d.recurso, recurso_id: d.id, [coluna]: t.id, papel: d.papel, criado_por_id: quem?.id ?? null }));
    await registrar(quem, 'acesso_dado', t.padrao ? `Definiu o acesso padrão ${onde}: ${NOME_DO_PAPEL[d.papel]}.` : `Deu ${quemE} o papel ${NOME_DO_PAPEL[d.papel]} ${onde}.`);
  }
  esquecerAcessos();
  return doRecurso(d.recurso, d.id);
}

/**
 * Liga ou desliga o acesso restrito da área ou do processo. Quem restringe sem ter acesso próprio ali (só herdado)
 * entra na lista como Gestor, para não se trancar do lado de fora.
 */
export async function restringir(d: z.infer<typeof RestritoSchema>, quem: Pessoa | null) {
  await exigirAtivo(d.recurso);
  const db = supabase();
  const [no] = await cadeia(d.recurso, d.id);
  if (no.restrito !== d.restrito) {
    if (d.restrito && quem && quem.nivel !== 'admin') {
      const meu = ok(await db.from('acessos').select('id').eq('tenant_id', TENANT_PADRAO).eq('recurso_tipo', d.recurso).eq('recurso_id', d.id).eq('pessoa_id', quem.id).maybeSingle());
      if (!meu) ok(await db.from('acessos').insert({ tenant_id: TENANT_PADRAO, recurso_tipo: d.recurso, recurso_id: d.id, pessoa_id: quem.id, papel: 'gestor', criado_por_id: quem.id }));
    }
    ok(await db.from(TABELA[d.recurso]).update({ restrito: d.restrito }).eq('tenant_id', TENANT_PADRAO).eq('id', d.id));
    await registrar(quem, d.restrito ? 'restrito_ligado' : 'restrito_desligado', d.restrito
      ? `Restringiu o acesso ${ARTIGO[d.recurso]} ${no.nome}: só quem está na lista.`
      : `Tirou a restrição de acesso ${ARTIGO[d.recurso]} ${no.nome}: voltou a herdar de cima.`);
    esquecerAcessos();
  }
  return doRecurso(d.recurso, d.id);
}

// --- Visão do administrador ----------------------------------------------------------------------------------------

/** Por pessoa: os grupos de que faz parte e quantos acessos individuais tem (para a lista de pessoas). */
export async function resumoPorPessoa() {
  if (!(await acessosAtivos())) return { ativo: false as const, pessoas: {} as Record<string, { grupos: string[]; acessos: number }> };
  const db = supabase();
  const [a, g, gp] = await Promise.all([
    db.from('acessos').select('pessoa_id, grupo_id').eq('tenant_id', TENANT_PADRAO).limit(20000),
    db.from('grupos').select('id, nome, padrao').eq('tenant_id', TENANT_PADRAO),
    db.from('grupo_pessoas').select('grupo_id, pessoa_id').eq('tenant_id', TENANT_PADRAO).limit(20000),
  ]);
  for (const r of [a, g, gp]) if (r.error) throw r.error;
  const nome = new Map((g.data ?? []).map((x) => [x.id as string, x.nome as string]));
  const pessoas: Record<string, { grupos: string[]; acessos: number }> = {};
  const de = (id: string) => (pessoas[id] ??= { grupos: [], acessos: 0 });
  for (const l of gp.data ?? []) if (nome.has(l.grupo_id as string)) de(l.pessoa_id as string).grupos.push(nome.get(l.grupo_id as string)!);
  for (const l of a.data ?? []) if (l.pessoa_id) de(l.pessoa_id as string).acessos++;
  // O grupo padrão com algum acesso dá acesso a todo mundo.
  const padraoComAcesso = (g.data ?? []).some((x) => x.padrao && (a.data ?? []).some((l) => l.grupo_id === x.id));
  const gruposComAcesso = new Set((a.data ?? []).map((l) => l.grupo_id as string | null).filter(Boolean) as string[]);
  const porGrupo: Record<string, boolean> = {};
  for (const l of gp.data ?? []) if (gruposComAcesso.has(l.grupo_id as string)) porGrupo[l.pessoa_id as string] = true;
  return { ativo: true as const, pessoas, padrao_com_acesso: padraoComAcesso, por_grupo: porGrupo };
}

/** As últimas mudanças de acesso. */
export async function eventos() {
  if (!(await acessosAtivos())) return [];
  const { data, error } = await supabase().from('acesso_eventos').select('id, autor_nome, acao, descricao, criado_em').eq('tenant_id', TENANT_PADRAO).order('criado_em', { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []) as { id: string; autor_nome: string; acao: string; descricao: string; criado_em: string }[];
}

type Origem = 'individual' | 'grupo' | 'padrao' | 'atribuicao';
type Fonte = { tipo: TipoDeRecurso; id: string; nome: string; caminho: string; papel: Papel | null; origem: Origem; detalhe: string; restrito: boolean };

/**
 * Por que a pessoa tem acesso (decisão 179): tudo o que dá acesso a ela, com a origem de cada coisa (o acesso padrão,
 * um grupo, um papel individual ou uma atribuição). O que está dentro de cada lugar herda dele, salvo exceção listada.
 */
export async function daPessoa(pessoaId: string) {
  await exigirAtivo();
  const db = supabase();
  const pessoa = ok(await db.from('pessoas').select('id, nome, email, nivel').eq('tenant_id', TENANT_PADRAO).eq('id', pessoaId).maybeSingle()) as { id: string; nome: string; email: string; nivel: string } | null;
  if (!pessoa) throw new ErroApi(404, 'Pessoa não encontrada');
  const base = { pessoa: { id: pessoa.id, nome: pessoa.nome, email: pessoa.email, admin: pessoa.nivel === 'admin' } };
  if (pessoa.nivel === 'admin') return { ...base, grupos: [] as string[], fontes: [] as Fonte[] };
  const [g, gp, ind, resp, val, conf, conv] = await Promise.all([
    db.from('grupos').select('id, nome, padrao').eq('tenant_id', TENANT_PADRAO),
    db.from('grupo_pessoas').select('grupo_id').eq('pessoa_id', pessoaId),
    db.from('acessos').select('recurso_tipo, recurso_id, papel').eq('tenant_id', TENANT_PADRAO).eq('pessoa_id', pessoaId),
    db.from('pops').select('id').eq('tenant_id', TENANT_PADRAO).eq('responsavel_id', pessoaId).is('arquivado_em', null),
    db.from('pops').select('id').eq('tenant_id', TENANT_PADRAO).eq('validador_id', pessoaId).is('arquivado_em', null),
    db.from('processos').select('id').eq('tenant_id', TENANT_PADRAO).eq('confirmador_regras_id', pessoaId).is('arquivado_em', null),
    db.from('entrevistas').select('processo_id').eq('tenant_id', TENANT_PADRAO).eq('entrevistado_id', pessoaId).is('arquivado_em', null),
  ]);
  for (const r of [g, gp, ind]) if (r.error) throw r.error;
  const meus = new Set((gp.data ?? []).map((x) => x.grupo_id as string));
  const grupos = ((g.data ?? []) as { id: string; nome: string; padrao: boolean }[]).filter((x) => x.padrao || meus.has(x.id));
  const dosGrupos = grupos.length ? ok(await db.from('acessos').select('recurso_tipo, recurso_id, grupo_id, papel').eq('tenant_id', TENANT_PADRAO).in('grupo_id', grupos.map((x) => x.id))) as { recurso_tipo: TipoDeRecurso; recurso_id: string; grupo_id: string; papel: Papel }[] : [];
  type Bruta = { tipo: TipoDeRecurso; id: string; papel: Papel | null; origem: Origem; detalhe: string };
  const brutas: Bruta[] = [
    ...((ind.data ?? []) as { recurso_tipo: TipoDeRecurso; recurso_id: string; papel: Papel }[]).map((l) => ({ tipo: l.recurso_tipo, id: l.recurso_id, papel: l.papel, origem: 'individual' as const, detalhe: 'Papel individual' })),
    ...dosGrupos.map((l) => { const gr = grupos.find((x) => x.id === l.grupo_id)!; return { tipo: l.recurso_tipo, id: l.recurso_id, papel: l.papel, origem: gr.padrao ? 'padrao' as const : 'grupo' as const, detalhe: gr.padrao ? 'Acesso padrão' : `Grupo ${gr.nome}` }; }),
    ...(resp.data ?? []).map((l) => ({ tipo: 'pop' as const, id: l.id as string, papel: 'editor' as const, origem: 'atribuicao' as const, detalhe: 'Responsável pela criação' })),
    ...(val.data ?? []).map((l) => ({ tipo: 'pop' as const, id: l.id as string, papel: 'leitor' as const, origem: 'atribuicao' as const, detalhe: 'Valida o POP' })),
    ...(conf.data ?? []).map((l) => ({ tipo: 'processo' as const, id: l.id as string, papel: null, origem: 'atribuicao' as const, detalhe: 'Confirma as regras' })),
    ...[...new Set((conv.data ?? []).map((l) => l.processo_id as string).filter(Boolean))].map((id) => ({ tipo: 'processo' as const, id, papel: null, origem: 'atribuicao' as const, detalhe: 'Conversa com a Maia (só a própria)' })),
  ];
  // Os nomes e o caminho de cada lugar.
  const ids = (t: TipoDeRecurso) => [...new Set(brutas.filter((b) => b.tipo === t).map((b) => b.id))];
  const buscar = async (t: TipoDeRecurso, campos: string) => (ids(t).length ? ((await db.from(TABELA[t]).select(campos).eq('tenant_id', TENANT_PADRAO).in('id', ids(t))).data ?? []) as unknown as Record<string, unknown>[] : []);
  const [orgs, areas, processos, pops] = await Promise.all([
    buscar('organizacao', 'id, nome'),
    buscar('area', 'id, nome, restrito, organizacao:organizacoes(nome)'),
    buscar('processo', 'id, nome, restrito, area:areas(nome, organizacao:organizacoes(nome))'),
    buscar('pop', 'id, nome, processo:processos(nome, area:areas(nome, organizacao:organizacoes(nome)))'),
  ]);
  type Nomeado = { nome?: string; area?: Nomeado | null; organizacao?: Nomeado | null; processo?: Nomeado | null } | null | undefined;
  const trilha = (...partes: (string | undefined)[]) => partes.filter(Boolean).join(' › ');
  const info = new Map<string, { nome: string; caminho: string; restrito: boolean }>();
  for (const x of orgs) info.set(`organizacao:${x.id}`, { nome: x.nome as string, caminho: '', restrito: false });
  for (const x of areas) info.set(`area:${x.id}`, { nome: x.nome as string, caminho: trilha((x.organizacao as Nomeado)?.nome), restrito: !!x.restrito });
  for (const x of processos) { const a = x.area as Nomeado; info.set(`processo:${x.id}`, { nome: x.nome as string, caminho: trilha(a?.organizacao?.nome, a?.nome), restrito: !!x.restrito }); }
  for (const x of pops) { const pr = x.processo as Nomeado; info.set(`pop:${x.id}`, { nome: x.nome as string, caminho: trilha(pr?.area?.organizacao?.nome, pr?.area?.nome, pr?.nome), restrito: false }); }
  const NIVEL: Record<TipoDeRecurso, number> = { organizacao: 0, area: 1, processo: 2, pop: 3 };
  const fontes: Fonte[] = brutas.filter((b) => info.has(`${b.tipo}:${b.id}`)).map((b) => ({ ...b, ...info.get(`${b.tipo}:${b.id}`)! }))
    .sort((x, y) => NIVEL[x.tipo] - NIVEL[y.tipo] || `${x.caminho} ${x.nome}`.localeCompare(`${y.caminho} ${y.nome}`, 'pt-BR'));
  return { ...base, grupos: grupos.filter((x) => !x.padrao).map((x) => x.nome), fontes };
}
