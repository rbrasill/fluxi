import 'server-only';
import { z } from 'zod';
import { exigirPessoaComAcesso } from './gestao-de-acessos';
import { ErroApi } from './http';
import type { Pessoa } from './login';
import { TENANT_PADRAO, supabase } from './supabase';

// Responsável pela criação do POP (decisão 175). Um gestor ou administrador escolhe a pessoa que vai criar o POP;
// ela vê a pendência no Início. A criação está concluída quando o POP é publicado (com ou sem página pública no ar).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ResponsavelSchema = z.object({ pessoa: z.string().uuid().nullable() });

/** Antes da migração 0037 as colunas não existem: a tela mostra o POP sem o cartão, em vez de falhar. */
const semColuna = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42703' || e.code === 'PGRST204' || /responsavel|validad/.test(e.message ?? ''));

type LinhaPop = { id: string; responsavel_id: string | null; responsavel_por_id: string | null; responsavel_em: string | null; publicado_em: string | null; criado_por_id: string | null };

async function nomes(ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map<string, string>();
  const { data } = await supabase().from('pessoas').select('id, nome').in('id', unicos);
  return new Map((data ?? []).map((p) => [p.id as string, p.nome as string]));
}

/** Quem é o responsável pela criação do POP, quem escolheu e quando. `disponivel: false`: falta a migração. */
export async function doPop(popId: string) {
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
    validacao: await validacaoDoPop(popId),
  };
}

/** A validação do POP (decisão 177): quem valida, quem escolheu e, se já validou, quando e em qual versão. `null`: falta a migração 0038. */
async function validacaoDoPop(popId: string) {
  const { data, error } = await supabase().from('pops').select('validador_id, validador_por_id, validador_em, validado_em, validado_versao').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (semColuna(error)) return null;
  if (error) throw error;
  const v = data as { validador_id: string | null; validador_por_id: string | null; validador_em: string | null; validado_em: string | null; validado_versao: string | null } | null;
  const n = await nomes([v?.validador_id ?? null, v?.validador_por_id ?? null]);
  return {
    validador: v?.validador_id && n.has(v.validador_id) ? { id: v.validador_id, nome: n.get(v.validador_id)! } : null,
    atribuido_por: v?.validador_por_id ? n.get(v.validador_por_id) ?? null : null,
    atribuido_em: v?.validador_em ?? null,
    validado_em: v?.validador_id ? v.validado_em : null,
    validado_versao: v?.validador_id ? v.validado_versao : null,
  };
}

/** Escolhe (ou tira, com `null`) quem valida o POP: gestores e administradores. Trocar a pessoa zera a validação. */
export async function definirValidador(popId: string, pessoaId: string | null, quem: Pessoa | null) {
  if (!UUID.test(popId)) throw new ErroApi(404, 'POP não encontrado');
  const db = supabase();
  const { data: pop, error: e0 } = await db.from('pops').select('id, arquivado_em, responsavel_id, processo_id').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (e0) throw e0;
  if (!pop) throw new ErroApi(404, 'POP não encontrado');
  if (pop.arquivado_em) throw new ErroApi(409, 'O POP está arquivado. Restaure para escolher quem valida.');
  if (pessoaId) {
    if (pessoaId === pop.responsavel_id) throw new ErroApi(409, 'Quem valida precisa ser outra pessoa, diferente de quem cria o POP.');
    await exigirPessoaComAcesso(pessoaId, pop.processo_id as string | null);
    const { data: p } = await db.from('pessoas').select('id').eq('tenant_id', TENANT_PADRAO).eq('id', pessoaId).maybeSingle();
    if (!p) throw new ErroApi(404, 'Pessoa não encontrada');
  }
  const { error } = await db.from('pops')
    .update({ validador_id: pessoaId, validador_por_id: pessoaId ? quem?.id ?? null : null, validador_em: pessoaId ? new Date().toISOString() : null, validado_em: null, validado_versao: null })
    .eq('tenant_id', TENANT_PADRAO).eq('id', popId);
  if (semColuna(error)) throw new ErroApi(503, 'A escolha de quem valida ainda não está disponível.', 'sem_migracao');
  if (error) throw error;
  return doPop(popId);
}

/** A pessoa escolhida registra a validação do POP. Só depois da criação concluída (o POP publicado). */
export async function validar(popId: string, quem: Pessoa | null) {
  if (!UUID.test(popId)) throw new ErroApi(404, 'POP não encontrado');
  const db = supabase();
  const { data: pop, error: e0 } = await db.from('pops').select('id, arquivado_em, publicado_em, versao, validador_id, validado_em').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (semColuna(e0)) throw new ErroApi(503, 'A validação ainda não está disponível.', 'sem_migracao');
  if (e0) throw e0;
  if (!pop) throw new ErroApi(404, 'POP não encontrado');
  if (!quem || pop.validador_id !== quem.id) throw new ErroApi(403, 'Só a pessoa escolhida para validar pode registrar a validação.');
  if (pop.arquivado_em) throw new ErroApi(409, 'O POP está arquivado.');
  if (!pop.publicado_em) throw new ErroApi(409, 'O POP ainda não foi publicado. A validação vem depois da criação concluída.');
  if (!pop.validado_em) {
    const { error } = await db.from('pops').update({ validado_em: new Date().toISOString(), validado_versao: (pop.versao as string) || null }).eq('tenant_id', TENANT_PADRAO).eq('id', popId);
    if (error) throw error;
  }
  return doPop(popId);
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
export async function definir(popId: string, pessoaId: string | null, quem: Pessoa | null) {
  if (!UUID.test(popId)) throw new ErroApi(404, 'POP não encontrado');
  const db = supabase();
  const { data: pop, error: e0 } = await db.from('pops').select('id, arquivado_em, processo_id').eq('tenant_id', TENANT_PADRAO).eq('id', popId).maybeSingle();
  if (e0) throw e0;
  if (!pop) throw new ErroApi(404, 'POP não encontrado');
  if (pop.arquivado_em) throw new ErroApi(409, 'O POP está arquivado. Restaure para escolher o responsável.');
  if (pessoaId) {
    await exigirPessoaComAcesso(pessoaId, pop.processo_id as string | null);
    const v = await validacaoDoPop(popId);
    if (v?.validador?.id === pessoaId) throw new ErroApi(409, 'Essa pessoa já foi escolhida para validar o POP. Quem cria precisa ser outra pessoa.');
    const { data: p } = await db.from('pessoas').select('id').eq('tenant_id', TENANT_PADRAO).eq('id', pessoaId).maybeSingle();
    if (!p) throw new ErroApi(404, 'Pessoa não encontrada');
  }
  const { error } = await db.from('pops')
    .update(pessoaId ? { responsavel_id: pessoaId, responsavel_por_id: quem?.id ?? null, responsavel_em: new Date().toISOString() } : { responsavel_id: null, responsavel_por_id: null, responsavel_em: null })
    .eq('tenant_id', TENANT_PADRAO).eq('id', popId);
  if (semColuna(error)) throw new ErroApi(503, 'A escolha do responsável ainda não está disponível.', 'sem_migracao');
  if (error) throw error;
  return doPop(popId);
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
