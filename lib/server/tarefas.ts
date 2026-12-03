import 'server-only';
import type { Acesso } from './acesso';
import { semColunaDoCriador } from './criador';
import { listar as listarConversas } from './entrevistas';
import type { Pessoa } from './login';
import { temAlteracoesNaoPublicadas } from './pops';
import { paraRevisar } from './regras';
import { TENANT_PADRAO, supabase } from './supabase';

// Minhas tarefas (decisão 187): tudo o que espera a pessoa logada, num lugar só. Junta o que já aparecia em avisos
// soltos no Início (criar e validar POP, conversas com a Maia, regras para confirmar) com os POPs dela que ficaram
// em rascunho ou com alterações sem publicar. Só entra o que a pessoa vê; cada item leva aonde a tarefa se faz.

export type TipoDeTarefa = 'validar_pop' | 'regras' | 'conversa' | 'criar_pop' | 'rascunho' | 'alteracoes';

export type Tarefa = {
  tipo: TipoDeTarefa;
  id: string;
  /** O POP, o processo ou o assunto da conversa. */
  titulo: string;
  /** Organização, área e processo. */
  onde: string[];
  detalhe: string | null;
  /** Ainda não dá para fazer: depende de outra pessoa (validar antes de a criação terminar). */
  aguardando: boolean;
  href: string;
  acao: string;
  /** Desde quando a tarefa espera (para ordenar da mais antiga para a mais nova). */
  desde: string | null;
};

type Onde = { nome: string; arquivado_em: string | null; area: { nome: string; organizacao: { nome: string } | null } | null } | null;
const ONDE = 'processo:processos(nome, arquivado_em, area:areas(nome, organizacao:organizacoes(nome)))';
const caminho = (p: Onde) => (p ? [p.area?.organizacao?.nome, p.area?.nome, p.nome].filter((x): x is string => !!x) : []);
const data = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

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

async function nomesDe(ids: (string | null | undefined)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map<string, string>();
  const { data, error } = await supabase().from('pessoas').select('id, nome').eq('tenant_id', TENANT_PADRAO).in('id', unicos);
  if (error) throw error;
  return new Map(((data ?? []) as { id: string; nome: string }[]).map((p) => [p.id, p.nome]));
}

async function ondeDosProcessos(ids: string[]) {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return new Map<string, string[]>();
  const { data, error } = await supabase().from('processos').select('id, nome, arquivado_em, area:areas(nome, organizacao:organizacoes(nome))').eq('tenant_id', TENANT_PADRAO).in('id', unicos);
  if (error) throw error;
  return new Map(((data ?? []) as unknown as ({ id: string } & NonNullable<Onde>)[]).map((p) => [p.id, caminho(p)]));
}

export async function minhasTarefas(pessoa: Pessoa | null, acesso: Acesso): Promise<Tarefa[]> {
  if (!pessoa) return [];
  const eu = pessoa.id;
  const [pops, regras, conversas] = await Promise.all([
    popsDaPessoa(eu),
    paraRevisar(pessoa),
    // Só as conversas da própria pessoa, mesmo para quem gerencia as dos outros.
    listarConversas({ ...pessoa, nivel: 'comum' }),
  ]);
  const tarefas: Tarefa[] = [];
  const nomes = await nomesDe(pops.flatMap((p) => [p.responsavel_por_id, p.validador_id === eu ? p.responsavel_id : null]));

  // POPs: validar, criar, rascunho e alterações sem publicar. Cada POP entra uma vez, na tarefa mais específica.
  const candidatosAAlteracao: LinhaDoPop[] = [];
  for (const p of pops) {
    if (!acesso.visivel('pop', p.id)) continue;
    const onde = caminho(p.processo);
    const publicado = !!p.publicado_em;
    if (p.validador_id === eu && !p.validado_em && p.responsavel_id !== eu) {
      const quemCria = p.responsavel_id ? nomes.get(p.responsavel_id) : null;
      tarefas.push({
        tipo: 'validar_pop', id: p.id, titulo: p.nome, onde,
        detalhe: publicado ? 'Pronto para validar' : `Aguardando a criação${quemCria ? ` por ${quemCria}` : ''}`,
        aguardando: !publicado, href: `/app/pops/${p.id}`, acao: publicado ? 'Validar' : 'Abrir POP', desde: p.validador_em ?? p.criado_em,
      });
      continue;
    }
    if (p.responsavel_id === eu && !publicado) {
      const por = p.responsavel_por_id ? nomes.get(p.responsavel_por_id) : null;
      tarefas.push({
        tipo: 'criar_pop', id: p.id, titulo: p.nome, onde,
        detalhe: [por ? `Atribuído por ${por}` : 'Atribuído a você', p.responsavel_em ? `em ${data(p.responsavel_em)}` : ''].filter(Boolean).join(' ') + (p.posicao?.rotulo ? ` · Parou em: ${p.posicao.rotulo}` : ''),
        aguardando: false, href: `/app/pops/${p.id}?retomar=1`, acao: p.status === 'rascunho' && p.posicao ? 'Continuar' : 'Abrir POP', desde: p.responsavel_em ?? p.criado_em,
      });
      continue;
    }
    // Rascunho que a própria pessoa começou, sem ninguém escolhido para criar.
    if (p.criado_por_id === eu && !p.responsavel_id && !publicado && acesso.pode('pop', p.id, 'editar')) {
      tarefas.push({
        tipo: 'rascunho', id: p.id, titulo: p.nome, onde,
        detalhe: [`Atualizado em ${data(p.atualizado_em)}`, p.posicao?.rotulo ? `Parou em: ${p.posicao.rotulo}` : ''].filter(Boolean).join(' · '),
        aguardando: false, href: `/app/pops/${p.id}?retomar=1`, acao: 'Continuar', desde: p.atualizado_em,
      });
      continue;
    }
    // Publicado e alterado depois: lembra quem alterou por último e quem cuida do POP (responsável ou quem criou).
    if (publicado && (p.editado_por_id === eu || p.responsavel_id === eu || p.criado_por_id === eu) && acesso.pode('pop', p.id, 'publicar')) candidatosAAlteracao.push(p);
  }
  const alterados = await Promise.all(candidatosAAlteracao.map(async (p) => ((await temAlteracoesNaoPublicadas(p.id)) ? p : null)));
  for (const p of alterados) {
    if (!p) continue;
    tarefas.push({
      tipo: 'alteracoes', id: p.id, titulo: p.nome, onde: caminho(p.processo),
      detalhe: `Alterado em ${data(p.editado_em ?? p.atualizado_em)}`,
      aguardando: false, href: `/app/pops/${p.id}`, acao: 'Revisar e publicar', desde: p.editado_em ?? p.atualizado_em,
    });
  }

  // Conversas com a Maia que esperam a pessoa (convidadas ou em andamento).
  const minhas = (conversas as unknown as Conversa[]).filter((c) => c.entrevistado_id === eu && !c.arquivado_em && (c.status === 'convidada' || c.status === 'em_andamento'));
  // Regras de negócio para confirmar (e, para administradores, pedidos de ajuste).
  const comRegras = regras.filter((r) => acesso.veRegras(r.id));
  const onde = await ondeDosProcessos([...minhas.map((c) => c.processo?.id).filter((x): x is string => !!x), ...comRegras.map((r) => r.id)]);

  for (const c of minhas) {
    const pendencias = c.complemento_pendencias;
    const comecou = c.falas > 0;
    tarefas.push({
      tipo: 'conversa', id: c.id, titulo: c.processo?.nome ?? (c.tema || 'Conversa com a Maia'), onde: (c.processo && onde.get(c.processo.id)?.slice(0, -1)) ?? [],
      detalhe: pendencias ? `${plural(pendencias, 'ponto', 'pontos')} em aberto para fechar` : comecou ? 'Em andamento' : `Convite${c.convidado_por ? ` de ${c.convidado_por}` : ''}${c.convidado_em ? ` em ${data(c.convidado_em)}` : ''}`,
      aguardando: false, href: `/app/entrevistas/${c.id}`, acao: comecou ? 'Continuar' : 'Ligar para a Maia', desde: c.convidado_em ?? c.criado_em,
    });
  }
  for (const r of comRegras) {
    const partes = [r.sugeridas ? plural(r.sugeridas, 'regra para confirmar', 'regras para confirmar') : '', r.ajustes ? plural(r.ajustes, 'pedido de ajuste', 'pedidos de ajuste') : ''].filter(Boolean);
    tarefas.push({
      tipo: 'regras', id: r.id, titulo: r.nome, onde: onde.get(r.id)?.slice(0, -1) ?? [],
      detalhe: partes.join(' e '), aguardando: false, href: `/app/processos/${r.id}#regras`, acao: 'Revisar regras', desde: null,
    });
  }

  return tarefas.sort((a, b) => (a.desde ?? '').localeCompare(b.desde ?? ''));
}
