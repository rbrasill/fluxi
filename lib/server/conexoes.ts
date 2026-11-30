import 'server-only';
import type { IconeDoProcesso } from '@/lib/icones';
import { ErroApi } from './http';
import { TENANT_PADRAO, supabase } from './supabase';

// Conexão entre processos (decisão 160, migração 0035): quais processos acontecem antes e quais acontecem depois de
// cada um. Uma linha (anterior, posterior) serve aos dois lados: o vínculo feito num processo aparece no outro.
// É organização interna: vale na hora, não entra na versão publicada nem na página pública.

export type Relacao = 'anterior' | 'posterior';
export type ProcessoVinculado = { id: string; nome: string; icone: IconeDoProcesso | null; area: { nome: string; organizacao: { nome: string } | null } | null };
export type Conexoes = { anteriores: ProcessoVinculado[]; posteriores: ProcessoVinculado[] };

const TABELA = 'processo_conexoes';
const MAX_POR_VEZ = 50;
const semTabela = (e: unknown) => ['42P01', 'PGRST205'].includes((e as { code?: string } | null)?.code ?? '');
const FALTA_MIGRACAO = 'As conexões entre processos ainda não estão disponíveis: falta aplicar a migração 0035 no banco.';

/** Os processos vinculados, sem os arquivados (voltam a aparecer se forem restaurados). Nulo: o banco ainda sem a tabela. */
export async function doProcesso(id: string): Promise<Conexoes | null> {
  const db = supabase();
  const [antes, depois] = await Promise.all([
    db.from(TABELA).select('anterior_id').eq('tenant_id', TENANT_PADRAO).eq('posterior_id', id),
    db.from(TABELA).select('posterior_id').eq('tenant_id', TENANT_PADRAO).eq('anterior_id', id),
  ]);
  for (const r of [antes, depois]) if (r.error) { if (semTabela(r.error)) return null; throw r.error; }
  const idsAntes = (antes.data ?? []).map((x) => x.anterior_id as string);
  const idsDepois = (depois.data ?? []).map((x) => x.posterior_id as string);
  const ids = [...new Set([...idsAntes, ...idsDepois])];
  if (!ids.length) return { anteriores: [], posteriores: [] };
  const { data, error } = await db.from('processos').select('id, nome, icone, area:areas(nome, organizacao:organizacoes(nome))')
    .eq('tenant_id', TENANT_PADRAO).in('id', ids).is('arquivado_em', null);
  if (error) throw error;
  const porId = new Map(((data ?? []) as unknown as ProcessoVinculado[]).map((x) => [x.id, x]));
  const lista = (l: string[]) => l.map((x) => porId.get(x)).filter((x): x is ProcessoVinculado => !!x).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { anteriores: lista(idsAntes), posteriores: lista(idsDepois) };
}

const linha = (id: string, relacao: Relacao, outro: string) => relacao === 'anterior' ? { anterior_id: outro, posterior_id: id } : { anterior_id: id, posterior_id: outro };

/** Vincula processos como anteriores ou posteriores do processo. Quem já está vinculado no mesmo sentido fica como está. */
export async function vincular(id: string, relacao: Relacao, processos: string[], pessoaId: string | null = null) {
  const ids = [...new Set(processos)];
  if (!ids.length) throw new ErroApi(400, 'Selecione ao menos um processo.');
  if (ids.length > MAX_POR_VEZ) throw new ErroApi(400, `Vincule até ${MAX_POR_VEZ} processos por vez.`);
  if (ids.includes(id)) throw new ErroApi(400, 'Um processo não pode ser vinculado a ele mesmo.');
  const db = supabase();
  const { data: alvos, error: e1 } = await db.from('processos').select('id, nome, arquivado_em').eq('tenant_id', TENANT_PADRAO).in('id', [id, ...ids]);
  if (e1) throw e1;
  const este = alvos?.find((x) => x.id === id);
  if (!este) throw new ErroApi(404, 'Processo não encontrado');
  if (este.arquivado_em) throw new ErroApi(409, 'O processo está arquivado: restaure-o antes de alterar as conexões.');
  const outros = (alvos ?? []).filter((x) => x.id !== id);
  if (outros.length !== ids.length) throw new ErroApi(404, 'Um dos processos selecionados não existe mais. Atualize a página e tente de novo.');
  const arquivadoNoMeio = outros.find((x) => x.arquivado_em);
  if (arquivadoNoMeio) throw new ErroApi(409, `O processo "${arquivadoNoMeio.nome}" está arquivado e não pode ser vinculado.`);

  // O mesmo processo não pode estar antes e depois: quem já está vinculado no sentido contrário é recusado.
  const contrario = relacao === 'anterior'
    ? db.from(TABELA).select('outro:posterior_id').eq('tenant_id', TENANT_PADRAO).eq('anterior_id', id).in('posterior_id', ids)
    : db.from(TABELA).select('outro:anterior_id').eq('tenant_id', TENANT_PADRAO).eq('posterior_id', id).in('anterior_id', ids);
  const { data: jaContrario, error: e2 } = await contrario;
  if (e2) { if (semTabela(e2)) throw new ErroApi(503, FALTA_MIGRACAO); throw e2; }
  const conflito = (jaContrario as unknown as { outro: string }[] | null)?.[0];
  if (conflito) {
    const nome = outros.find((x) => x.id === conflito.outro)?.nome ?? 'Um dos processos';
    throw new ErroApi(409, `"${nome}" já está vinculado como processo ${relacao === 'anterior' ? 'posterior' : 'anterior'}. Remova esse vínculo antes de adicioná-lo como ${relacao}.`);
  }

  const { error } = await db.from(TABELA)
    .upsert(ids.map((outro) => ({ tenant_id: TENANT_PADRAO, ...linha(id, relacao, outro), criado_por_id: pessoaId })), { onConflict: 'anterior_id,posterior_id', ignoreDuplicates: true });
  if (error) { if (semTabela(error)) throw new ErroApi(503, FALTA_MIGRACAO); throw error; }
  return (await doProcesso(id))!;
}

/** Desfaz o vínculo com um processo anterior ou posterior. Os dois processos continuam como estão. */
export async function desvincular(id: string, relacao: Relacao, outro: string) {
  const l = linha(id, relacao, outro);
  const { error } = await supabase().from(TABELA).delete().eq('tenant_id', TENANT_PADRAO).eq('anterior_id', l.anterior_id).eq('posterior_id', l.posterior_id);
  if (error) { if (semTabela(error)) throw new ErroApi(503, FALTA_MIGRACAO); throw error; }
  return (await doProcesso(id))!;
}
