import 'server-only';
import type { Acesso } from './acesso';
import { pendentesDe as comentariosPendentes } from './comentarios';
import { semColunaDoCriador } from './criador';
import { listar as listarConversas } from './entrevistas';
import type { Pessoa } from './login';
import { temAlteracoesNaoPublicadas } from './pops';
import { paraRevisar } from './regras';
import { TENANT_PADRAO, supabase } from './supabase';

// Minhas tarefas (decisão 187): tudo o que espera a pessoa logada, num lugar só. Junta o que já aparecia em avisos
// soltos no Início (criar e validar POP, conversas com a Maia, regras para confirmar) com os POPs dela que ficaram
// em rascunho ou com alterações sem publicar. Só entra o que a pessoa vê; cada item leva aonde a tarefa se faz.

export type TipoDeTarefa = 'ajustar_pop' | 'validar_pop' | 'regras' | 'conversa' | 'criar_pop' | 'rascunho' | 'alteracoes';

export type Tarefa = {
  tipo: TipoDeTarefa;
  id: string;
  /** O POP, o processo ou o assunto da conversa. */
  titulo: string;
  /** O processo do POP (nas tarefas de regras e de conversas, o título já é o processo). */
  processo: string | null;
  area: string | null;
  /** A última atualização do que a tarefa abre (POP, regras do processo ou conversa). */
  atualizado: string | null;
  /** Ainda não dá para fazer: depende de outra pessoa (validar antes de a criação terminar). */
  aguardando: boolean;
  href: string;
  /** Nos comentários de ajuste (decisão 210): o passo e o começo do comentário. */
  detalhe?: string;
};

type Onde = { nome: string; arquivado_em: string | null; area: { nome: string } | null } | null;
const ONDE = 'processo:processos(nome, arquivado_em, area:areas(nome))';

type Conversa = {
  id: string; tema: string; status: string; entrevistado_id: string | null; arquivado_em: string | null; convidado_por: string | null;
  convidado_em: string | null; criado_em: string; complemento_pendencias: number | null; falas: number; processo: { id: string; nome: string } | null;
};

type LinhaDoPop = {
  id: string; nome: string; status: string; publicado_em: string | null; atualizado_em: string; criado_em: string;
  posicao: { rotulo?: string } | null; responsavel_id?: string | null; responsavel_por_id?: string | null; responsavel_em?: string | null;
  validador_id?: string | null; validado_em?: string | null; validador_em?: string | null; criado_por_id?: string | null;
  editado_por_id?: string | null; editado_em?: string | null; processo: Onde;
};

/** Os POPs ligados à pessoa: responsável, quem valida, quem criou ou quem alterou por último. */
async function popsDaPessoa(pessoaId: string): Promise<LinhaDoPop[]> {
  const base = `id, nome, status, publicado_em, atualizado_em, criado_em, posicao, ${ONDE}`;
  const consulta = async (coluna: string, campos: string) => {
    const { data, error } = await supabase().from('pops').select(`${base}, ${campos}`).eq('tenant_id', TENANT_PADRAO).eq(coluna, pessoaId).is('arquivado_em', null);
    if (error) {
      if (semColunaDoCriador(error)) return []; // migração ainda não aplicada: esse vínculo não existe
      throw error;
    }
    return (data ?? []) as unknown as LinhaDoPop[];
  };
  const comuns = 'responsavel_id, responsavel_por_id, responsavel_em, validador_id, validado_em, validador_em, criado_por_id';
  const listas = await Promise.all([
    consulta('responsavel_id', comuns),
    consulta('validador_id', comuns),
    consulta('criado_por_id', comuns),
    consulta('editado_por_id', `${comuns}, editado_por_id, editado_em`),
  ]);
  const porId = new Map<string, LinhaDoPop>();
  for (const l of listas.flat()) porId.set(l.id, { ...porId.get(l.id), ...l });
  return [...porId.values()].filter((p) => !p.processo?.arquivado_em);
}

/** A área de cada processo. */
async function areasDosProcessos(ids: string[]) {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return new Map<string, string | null>();
  const { data, error } = await supabase().from('processos').select('id, area:areas(nome)').eq('tenant_id', TENANT_PADRAO).in('id', unicos);
  if (error) throw error;
  return new Map(((data ?? []) as unknown as { id: string; area: { nome: string } | null }[]).map((p) => [p.id, p.area?.nome ?? null]));
}

/** A data mais recente de cada linha, agrupada pela chave (as regras para confirmar de cada processo, cada conversa). */
async function maisRecente(tabela: 'regras' | 'entrevistas', chave: 'processo_id' | 'id', ids: string[], soSugeridas = false) {
  const datas = new Map<string, string>();
  if (!ids.length) return datas;
  const q = supabase().from(tabela).select(`${chave}, atualizado_em`).eq('tenant_id', TENANT_PADRAO).in(chave, [...new Set(ids)]);
  const { data, error } = await (soSugeridas ? q.eq('situacao', 'sugerida') : q);
  if (error) throw error;
  for (const l of (data ?? []) as unknown as Record<string, string>[]) {
    const atual = datas.get(l[chave]);
    if (l.atualizado_em && (!atual || l.atualizado_em > atual)) datas.set(l[chave], l.atualizado_em);
  }
  return datas;
}

export async function minhasTarefas(pessoa: Pessoa | null, acesso: Acesso): Promise<Tarefa[]> {
  if (!pessoa) return [];
  const eu = pessoa.id;
  const [pops, regras, conversas, comentarios] = await Promise.all([
    popsDaPessoa(eu),
    paraRevisar(pessoa),
    // Só as conversas da própria pessoa, mesmo para quem gerencia as dos outros.
    listarConversas({ ...pessoa, nivel: 'comum' }),
    comentariosPendentes(eu),
  ]);
  const tarefas: Tarefa[] = [];
  // Comentários de ajuste nos passos dos POPs que a pessoa cria (decisão 210): um por comentário, até ela marcar que entendeu.
  for (const x of comentarios) {
    if (!acesso.visivel('pop', x.pop_id)) continue;
    tarefas.push({ tipo: 'ajustar_pop', id: x.id, titulo: x.pop_nome, processo: x.processo, area: x.area, atualizado: x.criado_em, aguardando: false, href: `/app/pops/${x.pop_id}?comentario=${x.id}`, detalhe: `${x.rotulo}: ${x.trecho}` });
  }
  const doPop = (p: LinhaDoPop, tipo: TipoDeTarefa, href: string, aguardando = false): Tarefa => ({
    tipo, id: p.id, titulo: p.nome, processo: p.processo?.nome ?? null, area: p.processo?.area?.nome ?? null, atualizado: p.atualizado_em, aguardando, href,
  });

  // POPs: validar, criar, rascunho e alterações sem publicar. Cada POP entra uma vez, na tarefa mais específica.
  const candidatosAAlteracao: LinhaDoPop[] = [];
  for (const p of pops) {
    if (!acesso.visivel('pop', p.id)) continue;
    const publicado = !!p.publicado_em;
    if (p.validador_id === eu && !p.validado_em && p.responsavel_id !== eu) {
      tarefas.push(doPop(p, 'validar_pop', `/app/pops/${p.id}`, !publicado));
      continue;
    }
    if (p.responsavel_id === eu && !publicado) {
      tarefas.push(doPop(p, 'criar_pop', `/app/pops/${p.id}?retomar=1`));
      continue;
    }
    // Rascunho que a própria pessoa começou, sem ninguém escolhido para criar.
    if (p.criado_por_id === eu && !p.responsavel_id && !publicado && acesso.pode('pop', p.id, 'editar')) {
      tarefas.push(doPop(p, 'rascunho', `/app/pops/${p.id}?retomar=1`));
      continue;
    }
    // Publicado e alterado depois: lembra quem alterou por último e quem cuida do POP (responsável ou quem criou).
    if (publicado && (p.editado_por_id === eu || p.responsavel_id === eu || p.criado_por_id === eu) && acesso.pode('pop', p.id, 'publicar')) candidatosAAlteracao.push(p);
  }
  const alterados = await Promise.all(candidatosAAlteracao.map(async (p) => ((await temAlteracoesNaoPublicadas(p.id)) ? p : null)));
  for (const p of alterados) if (p) tarefas.push(doPop(p, 'alteracoes', `/app/pops/${p.id}`));

  // Conversas com a Maia que esperam a pessoa (convidadas ou em andamento).
  const minhas = (conversas as unknown as Conversa[]).filter((c) => c.entrevistado_id === eu && !c.arquivado_em && (c.status === 'convidada' || c.status === 'em_andamento'));
  // Regras de negócio para confirmar (e, para administradores, pedidos de ajuste).
  const comRegras = regras.filter((r) => acesso.veRegras(r.id));
  const [areas, quandoRegras, quandoConversas] = await Promise.all([
    areasDosProcessos([...minhas.map((c) => c.processo?.id).filter((x): x is string => !!x), ...comRegras.map((r) => r.id)]),
    maisRecente('regras', 'processo_id', comRegras.map((r) => r.id), true),
    maisRecente('entrevistas', 'id', minhas.map((c) => c.id)),
  ]);
  for (const c of minhas) {
    tarefas.push({
      tipo: 'conversa', id: c.id, titulo: c.processo?.nome ?? (c.tema || 'Conversa com a Maia'), processo: null,
      area: c.processo ? areas.get(c.processo.id) ?? null : null, atualizado: quandoConversas.get(c.id) ?? c.convidado_em ?? c.criado_em,
      aguardando: false, href: `/app/entrevistas/${c.id}?de=tarefas`,
    });
  }
  for (const r of comRegras) {
    tarefas.push({ tipo: 'regras', id: r.id, titulo: r.nome, processo: null, area: areas.get(r.id) ?? null, atualizado: quandoRegras.get(r.id) ?? null, aguardando: false, href: `/app/processos/${r.id}#regras` });
  }

  // O que mudou por último vem primeiro.
  return tarefas.sort((a, b) => (b.atualizado ?? '').localeCompare(a.atualizado ?? ''));
}
