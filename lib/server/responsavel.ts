import 'server-only';
import { z } from 'zod';
import { esquecerAcessos } from './acesso';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// Responsável pela criação do POP (decisão 175). Um gestor ou administrador escolhe a pessoa que vai criar o POP;
// ela vê a pendência no Início. A criação está concluída quando o POP é publicado (com ou sem página pública no ar).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ResponsavelSchema = z.object({ pessoa: z.string().uuid().nullable() });

/** Antes da migração 0037 as colunas não existem: a tela mostra o POP sem o cartão, em vez de falhar. */
const semColuna = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42703' || e.code === 'PGRST204' || /responsavel|validad/.test(e.message ?? ''));

/** Quem está olhando o POP: `valida_pelo_papel` diz se o papel dela no POP permite validar (decisão 180). */
export type EuNoPop = { id: string; valida_pelo_papel: boolean } | null;

type LinhaPop = { id: string; responsavel_id: string | null; responsavel_por_id: string | null; responsavel_em: string | null; publicado_em: string | null; criado_por_id: string | null };

async function nomes(ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map<string, string>();
  const { data } = await supabase().from('pessoas').select('id, nome').in('id', unicos);
  return new Map((data ?? []).map((p) => [p.id as string, p.nome as string]));
}

/** Quem é o responsável pela criação do POP, quem escolheu e quando. `disponivel: false`: falta a migração. */
export async function doPop(popId: string, eu: EuNoPop = null) {
  if (!UUID.test(popId)) throw new ErroApi(404, 'POP não encontrado');
  const { data, error } = await supabase().from('pops').select('id, responsavel_id, responsavel_por_id, responsavel_em, publicado_em, criado_por_id').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (semColuna(error)) return { disponivel: false as const, responsavel: null, atribuido_por: null, atribuido_em: null, criacao: null, validacao: null };
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'POP não encontrado');
  const l = data as LinhaPop;
  // Publicado: quem criou e quando a criação foi concluída (a primeira publicação). Quem criou é o responsável;
  // sem responsável, quem abriu o POP; sem isso, quem publicou a primeira versão.
  let criacao: { por: string | null; em: string } | null = null, primeiraPor: string | null = null;
  if (l.publicado_em) {
    const { data: v } = await supabase().from('pop_versoes').select('publicado_em, publicado_por_id, publicado_por')
      .eq('pop_id', popId).order('publicado_em', { ascending: true }).limit(1).maybeSingle();
    criacao = { por: null, em: (v?.publicado_em as string | undefined) ?? l.publicado_em };
    primeiraPor = (v?.publicado_por_id as string | null) ?? null;
    if (!primeiraPor && v?.publicado_por) criacao.por = v.publicado_por as string;
  }
  const n = await nomes([l.responsavel_id, l.responsavel_por_id, l.criado_por_id, primeiraPor]);
  const responsavel = l.responsavel_id && n.has(l.responsavel_id) ? { id: l.responsavel_id, nome: n.get(l.responsavel_id)! } : null;
  if (criacao) criacao.por = responsavel?.nome ?? (l.criado_por_id && n.get(l.criado_por_id)) ?? (primeiraPor && n.get(primeiraPor)) ?? criacao.por;
  return {
    disponivel: true as const,
    responsavel,
    atribuido_por: l.responsavel_por_id ? n.get(l.responsavel_por_id) ?? null : null,
    atribuido_em: l.responsavel_em,
    criacao,
    validacao: await validacaoDoPop(popId, eu, { publicado: !!l.publicado_em, responsavel: l.responsavel_id, criador: l.criado_por_id }),
  };
}

/**
 * Quem escreve o POP não valida o próprio POP (decisão 183): é a pessoa responsável pela criação; sem responsável,
 * quem criou o POP. Quem só abriu o POP e passou a criação para outra pessoa pode validar.
 */
const autorDoPop = (pop: { responsavel: string | null; criador: string | null }, pessoaId: string) => (pop.responsavel ? pop.responsavel === pessoaId : pop.criador === pessoaId);

/**
 * A validação do POP (decisões 177 e 180): quem valida, quem escolheu e, se já validou, quando e em qual versão.
 * `pode_validar`: quem está olhando pode validar agora. O escolhido vence; sem ninguém escolhido, vale o papel.
 * `null`: falta a migração 0038.
 */
async function validacaoDoPop(popId: string, eu: EuNoPop, pop: { publicado: boolean; responsavel: string | null; criador: string | null }) {
  const { data, error } = await supabase().from('pops').select('validador_id, validador_por_id, validador_em, validado_em, validado_versao').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (semColuna(error)) return null;
  if (error) throw error;
  const v = data as { validador_id: string | null; validador_por_id: string | null; validador_em: string | null; validado_em: string | null; validado_versao: string | null } | null;
  const n = await nomes([v?.validador_id ?? null, v?.validador_por_id ?? null]);
  const validado = v?.validador_id ? v.validado_em : null;
  const escolhido = v?.validador_id ?? null;
  return {
    validador: v?.validador_id && n.has(v.validador_id) ? { id: v.validador_id, nome: n.get(v.validador_id)! } : null,
    atribuido_por: v?.validador_por_id ? n.get(v.validador_por_id) ?? null : null,
    atribuido_em: v?.validador_em ?? null,
    validado_em: validado,
    validado_versao: v?.validador_id ? v.validado_versao : null,
    pode_validar: !!eu && pop.publicado && !validado && !autorDoPop(pop, eu.id) && (escolhido ? escolhido === eu.id : eu.valida_pelo_papel),
  };
}

/** Escolhe (ou tira, com `null`) quem valida o POP: gestores e administradores. Trocar a pessoa zera a validação. */
export async function definirValidador(popId: string, pessoaId: string | null, quem: Pessoa | null, eu: EuNoPop = null) {
  if (!UUID.test(popId)) throw new ErroApi(404, 'POP não encontrado');
  const db = supabase();
  const { data: pop, error: e0 } = await db.from('pops').select('id, arquivado_em, responsavel_id, criado_por_id, processo_id').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (e0) throw e0;
  if (!pop) throw new ErroApi(404, 'POP não encontrado');
  if (pop.arquivado_em) throw new ErroApi(409, 'O POP está arquivado. Restaure para escolher quem valida.');
  if (pessoaId) {
    if (autorDoPop({ responsavel: pop.responsavel_id as string | null, criador: pop.criado_por_id as string | null }, pessoaId)) throw new ErroApi(409, 'Quem valida precisa ser outra pessoa, diferente de quem cria o POP.');
    const { data: p } = await db.from('pessoas').select('id').eq('tenant_id', TENANT_PADRAO).eq('id', pessoaId).maybeSingle();
    if (!p) throw new ErroApi(404, 'Pessoa não encontrada');
  }
  const { error } = await db.from('pops')
    .update({ validador_id: pessoaId, validador_por_id: pessoaId ? quem?.id ?? null : null, validador_em: pessoaId ? new Date().toISOString() : null, validado_em: null, validado_versao: null })
    .eq('tenant_id', TENANT_PADRAO).eq('id', popId);
  if (semColuna(error)) throw new ErroApi(503, 'A escolha de quem valida ainda não está disponível.', 'sem_migracao');
  if (error) throw error;
  esquecerAcessos();
  return doPop(popId, eu);
}

/**
 * Registra a validação do POP publicado (decisões 177 e 180). O escolhido vence: se há alguém escolhido para validar,
 * só essa pessoa. Sem ninguém escolhido, quem tem a capacidade no papel (Colaborador, Editor e Gestor), menos quem
 * criou o POP; a pessoa que valida fica registrada como quem validou.
 */
export async function validar(popId: string, quem: Pessoa | null, eu: EuNoPop = null) {
  if (!UUID.test(popId)) throw new ErroApi(404, 'POP não encontrado');
  const db = supabase();
  const { data: pop, error: e0 } = await db.from('pops').select('id, arquivado_em, publicado_em, versao, validador_id, validado_em, responsavel_id, criado_por_id').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (semColuna(e0)) throw new ErroApi(503, 'A validação ainda não está disponível.', 'sem_migracao');
  if (e0) throw e0;
  if (!pop) throw new ErroApi(404, 'POP não encontrado');
  if (!quem) throw new ErroApi(403, 'Entre no INCFlow para validar.');
  const escolhido = pop.validador_id as string | null;
  if (escolhido) {
    if (escolhido !== quem.id) throw new ErroApi(403, 'Só a pessoa escolhida para validar pode registrar a validação.');
  } else if (!eu?.valida_pelo_papel) throw new ErroApi(403, 'Seu acesso não permite validar este POP.');
  // Vale para o escolhido também: a pessoa pode ter virado responsável pela criação depois de ser escolhida.
  if (autorDoPop({ responsavel: pop.responsavel_id as string | null, criador: pop.criado_por_id as string | null }, quem.id)) throw new ErroApi(409, 'Quem criou o POP não valida o próprio POP. Peça a outra pessoa.');
  if (pop.arquivado_em) throw new ErroApi(409, 'O POP está arquivado.');
  if (!pop.publicado_em) throw new ErroApi(409, 'O POP ainda não foi publicado. A validação vem depois da criação concluída.');
  if (!pop.validado_em) {
    const agora = new Date().toISOString();
    const { error } = await db.from('pops')
      .update({ validado_em: agora, validado_versao: (pop.versao as string) || null, ...(escolhido ? {} : { validador_id: quem.id, validador_por_id: null, validador_em: agora }) })
      .eq('tenant_id', TENANT_PADRAO).eq('id', popId);
    if (error) throw error;
    esquecerAcessos();
  }
  return doPop(popId, eu);
}

/** Os POPs que a pessoa tem para validar: foi escolhida e ainda não validou. `pronto`: a criação já foi concluída. */
export async function paraValidar(pessoa: Pessoa | null) {
  if (!pessoa) return [];
  const { data, error } = await supabase().from('pops')
    .select('id, nome, publicado_em, responsavel_id, processo:processos(nome, arquivado_em)')
    .eq('tenant_id', TENANT_PADRAO).eq('validador_id', pessoa.id).is('validado_em', null).is('arquivado_em', null)
    .order('validador_em', { ascending: true });
  if (semColuna(error)) return [];
  if (error) throw error;
  const linhas = (data ?? []) as unknown as { id: string; nome: string; publicado_em: string | null; responsavel_id: string | null; processo: { nome: string; arquivado_em: string | null } | null }[];
  const n = await nomes(linhas.map((l) => l.responsavel_id));
  return linhas.filter((l) => !l.processo?.arquivado_em).map((l) => ({
    id: l.id, nome: l.nome, processo: l.processo?.nome ?? null, pronto: !!l.publicado_em,
    criador: l.responsavel_id ? n.get(l.responsavel_id) ?? null : null,
  }));
}

/** Escolhe (ou tira, com `null`) o responsável pela criação do POP: gestores e administradores. */
export async function definir(popId: string, pessoaId: string | null, quem: Pessoa | null, eu: EuNoPop = null) {
  if (!UUID.test(popId)) throw new ErroApi(404, 'POP não encontrado');
  const db = supabase();
  const { data: pop, error: e0 } = await db.from('pops').select('id, arquivado_em, processo_id').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (e0) throw e0;
  if (!pop) throw new ErroApi(404, 'POP não encontrado');
  if (pop.arquivado_em) throw new ErroApi(409, 'O POP está arquivado. Restaure para escolher o responsável.');
  if (pessoaId) {
    const { data: v } = await db.from('pops').select('validador_id').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
    if (v?.validador_id === pessoaId) throw new ErroApi(409, 'Essa pessoa já foi escolhida para validar o POP. Quem cria precisa ser outra pessoa.');
    const { data: p } = await db.from('pessoas').select('id').eq('tenant_id', TENANT_PADRAO).eq('id', pessoaId).maybeSingle();
    if (!p) throw new ErroApi(404, 'Pessoa não encontrada');
  }
  const { error } = await db.from('pops')
    .update(pessoaId ? { responsavel_id: pessoaId, responsavel_por_id: quem?.id ?? null, responsavel_em: new Date().toISOString() } : { responsavel_id: null, responsavel_por_id: null, responsavel_em: null })
    .eq('tenant_id', TENANT_PADRAO).eq('id', popId);
  if (semColuna(error)) throw new ErroApi(503, 'A escolha do responsável ainda não está disponível.', 'sem_migracao');
  if (error) throw error;
  esquecerAcessos(); // o acesso ao POP nasce da atribuição (decisão 179)
  return doPop(popId, eu);
}

/** Os POPs que a pessoa tem para criar: é a responsável e o POP ainda não foi publicado (nem arquivado). */
export async function paraCriar(pessoa: Pessoa | null) {
  if (!pessoa) return [];
  const { data, error } = await supabase().from('pops')
    .select('id, nome, responsavel_por_id, responsavel_em, processo:processos(nome, arquivado_em)')
    .eq('tenant_id', TENANT_PADRAO).eq('responsavel_id', pessoa.id).is('publicado_em', null).is('arquivado_em', null)
    .order('responsavel_em', { ascending: true });
  if (semColuna(error)) return [];
  if (error) throw error;
  const linhas = (data ?? []) as unknown as { id: string; nome: string; responsavel_por_id: string | null; responsavel_em: string | null; processo: { nome: string; arquivado_em: string | null } | null }[];
  const n = await nomes(linhas.map((l) => l.responsavel_por_id));
  return linhas.filter((l) => !l.processo?.arquivado_em).map((l) => ({
    id: l.id, nome: l.nome, processo: l.processo?.nome ?? null,
    atribuido_por: l.responsavel_por_id ? n.get(l.responsavel_por_id) ?? null : null, atribuido_em: l.responsavel_em,
  }));
}
