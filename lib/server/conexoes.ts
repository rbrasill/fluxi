import 'server-only';
import { coresDoProcesso, type IconeDoProcesso } from '@/lib/icones';
import { ErroApi } from './http';
import { TENANT_PADRAO, supabase } from './supabase';

// Conexão entre processos (decisão 160, migração 0035): quais processos acontecem antes e quais acontecem depois de
// cada um. Uma linha (anterior, posterior) serve aos dois lados: o vínculo feito num processo aparece no outro.
// No app, o mapa vale na hora. Na página pública, entra com a publicação do processo, como o resto: a versão publicada
// guarda os processos ligados naquele dia, e mudar as conexões conta como alteração a publicar.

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

// ——— Página pública ———

/** Um processo ligado, como fica guardado na versão publicada (o nome e o lugar daquele dia). */
export type ConexaoPublicada = { id: string; nome: string; area: string | null; organizacao: string | null };
export type ConexoesPublicadas = { anteriores: ConexaoPublicada[]; posteriores: ConexaoPublicada[] };
/** Um processo ligado na página pública: sem o id; com o link só se a página dele também está no ar. */
export type NoPublico = { nome: string; area: string | null; organizacao: string | null; icone: IconeDoProcesso | null; cores: { fundo: string; miolo: string; tinta: string }; link_publico: string | null };
export type MapaPublico = { anteriores: NoPublico[]; posteriores: NoPublico[] };

const vazio = (c: { anteriores: unknown[]; posteriores: unknown[] } | null | undefined) => !c || (!c.anteriores.length && !c.posteriores.length);

/** O que entra na impressão digital da publicação (ver processos.hashDoProcesso): os ids, em ordem. Nulo sem conexões. */
export const paraHash = (c: Conexoes | ConexoesPublicadas | null | undefined) =>
  vazio(c) ? null : { a: c!.anteriores.map((x) => x.id).sort(), p: c!.posteriores.map((x) => x.id).sort() };

/** As conexões de hoje no formato que a versão publicada guarda. */
export const paraPublicacao = (c: Conexoes | null): ConexoesPublicadas | null => vazio(c) ? null : {
  anteriores: c!.anteriores.map((x) => ({ id: x.id, nome: x.nome, area: x.area?.nome ?? null, organizacao: x.area?.organizacao?.nome ?? null })),
  posteriores: c!.posteriores.map((x) => ({ id: x.id, nome: x.nome, area: x.area?.nome ?? null, organizacao: x.area?.organizacao?.nome ?? null })),
};

/**
 * O mapa para a página pública (e para a prévia). O processo ligado que foi arquivado depois sai do mapa. O que tem a
 * página pública no ar vira link para ela, com o nome publicado; o que não tem aparece só com o nome guardado. O ícone e
 * a cor são os de hoje (aparência, não conteúdo).
 */
export async function mapaPublico(c: ConexoesPublicadas | null | undefined): Promise<MapaPublico | null> {
  if (vazio(c)) return null;
  const ids = [...new Set([...c!.anteriores, ...c!.posteriores].map((x) => x.id))];
  const { data, error } = await supabase().from('processos')
    .select('id, icone, arquivado_em, link_publico, link_publico_ativo, publicado_em, nome_publicado:publicacao->>nome')
    .eq('tenant_id', TENANT_PADRAO).in('id', ids);
  if (error) throw error;
  type Linha = { id: string; icone: IconeDoProcesso | null; arquivado_em: string | null; link_publico: string; link_publico_ativo: boolean; publicado_em: string | null; nome_publicado: string | null };
  const porId = new Map(((data ?? []) as unknown as Linha[]).map((x) => [x.id, x]));
  const no = (x: ConexaoPublicada): NoPublico | null => {
    const v = porId.get(x.id);
    if (!v || v.arquivado_em) return null;
    const noAr = !!v.publicado_em && v.link_publico_ativo;
    return { nome: noAr && v.nome_publicado ? v.nome_publicado : x.nome, area: x.area, organizacao: x.organizacao, icone: v.icone, cores: coresDoProcesso(x.id, v.icone), link_publico: noAr ? v.link_publico : null };
  };
  const lista = (l: ConexaoPublicada[]) => l.map(no).filter((x): x is NoPublico => !!x).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const mapa = { anteriores: lista(c!.anteriores), posteriores: lista(c!.posteriores) };
  return vazio(mapa) ? null : mapa;
}
