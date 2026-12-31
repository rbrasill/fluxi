import 'server-only';
import { esquecerAcessos } from './acesso';
import { ErroApi } from './http';
import { comIconeDaArea, semIconeDaArea } from './icone-da-area';
import { montarIcone } from './icones';
import { garantir as garantirOrganizacao } from './organizacoes';
import { comForaDaBiblioteca, type ForaDaBiblioteca } from './fora-da-biblioteca';
import { ativos } from './processos';
import { TENANT_PADRAO, supabase } from './supabase';
import type { IconeDoProcesso } from '@/lib/icones';

const CAMPOS = 'id, nome, descricao, organizacao_id, criado_em, atualizado_em, organizacao:organizacoes(id, nome)';
type Linha = {
  id: string; nome: string; descricao: string; organizacao_id: string; criado_em: string; atualizado_em: string; organizacao: { id: string; nome: string } | null;
  icone?: IconeDoProcesso | null; // ausente no banco sem a migração 0051
};
type ProcessoNaArea = ForaDaBiblioteca & {
  id: string; codigo: string; nome: string; descricao: string; icone: IconeDoProcesso | null; arquivado_em: string | null; atualizado_em: string; publicado_em: string | null; link_publico_ativo: boolean;
};

export async function listar() {
  const linhas = await comIconeDaArea(async (icone) => {
    const { data, error } = await supabase().from('areas').select(`${CAMPOS}${icone}, processos(arquivado_em)`).eq('tenant_id', TENANT_PADRAO).order('nome');
    if (error) throw error;
    return data as unknown as (Linha & { processos: { arquivado_em: string | null }[] })[];
  });
  return linhas.map(({ processos, ...a }) => ({ ...a, total_processos: ativos(processos) }));
}

export async function garantir(id: string) {
  const { data, error } = await supabase().from('areas').select('id, nome').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Área não encontrada');
  return data;
}

const duplicada = (e: { code?: string }) => {
  if (e.code === '23505') throw new ErroApi(409, 'Já existe uma área com esse nome nesta organização.');
  throw e;
};

export async function criar(d: { nome: string; organizacao_id: string; descricao?: string }) {
  await garantirOrganizacao(d.organizacao_id);
  const { data, error } = await supabase().from('areas')
    .insert({ tenant_id: TENANT_PADRAO, organizacao_id: d.organizacao_id, nome: d.nome, descricao: d.descricao ?? '' }).select(CAMPOS).single();
  if (error) duplicada(error);
  esquecerAcessos();
  return data!;
}

/** A área com os processos dela. */
export async function obter(id: string) {
  const db = supabase();
  const [a, p] = await Promise.all([
    comIconeDaArea(async (icone) => {
      const { data, error } = await db.from('areas').select(`${CAMPOS}${icone}`).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
      if (error) throw error;
      return data as unknown as Linha | null;
    }),
    comForaDaBiblioteca(async (fora) => {
      const { data, error } = await db.from('processos').select(`id, codigo, nome, descricao, icone, arquivado_em, atualizado_em, publicado_em, link_publico_ativo${fora}, fluxogramas(count), gravacoes(count), pops(arquivado_em)`)
        .eq('tenant_id', TENANT_PADRAO).eq('area_id', id).order('nome');
      if (error) throw error;
      return data as unknown as (ProcessoNaArea & { fluxogramas: unknown; gravacoes: unknown; pops: unknown })[];
    }),
  ]);
  if (!a) throw new ErroApi(404, 'Área não encontrada');
  const n = (x: unknown) => (x as { count: number }[])[0]?.count ?? 0;
  return {
    ...a,
    processos: p.map(({ fluxogramas, gravacoes, pops, ...x }) => ({ ...x, total: { fluxogramas: n(fluxogramas), gravacoes: n(gravacoes), pops: ativos(pops) } })),
  };
}

export async function atualizar(id: string, dados: { nome?: string; descricao?: string }) {
  const { data, error } = await supabase().from('areas').update({ ...dados, atualizado_em: new Date().toISOString() })
    .eq('tenant_id', TENANT_PADRAO).eq('id', id).select('id').maybeSingle();
  if (error) duplicada(error);
  if (!data) throw new ErroApi(404, 'Área não encontrada');
  return data;
}

/**
 * Ícone da área (decisão 330), como o do processo e sem cor: o navegador manda só o nome, e o desenho guardado é o do
 * catálogo do servidor. Com `nome` nulo, a área volta ao ícone padrão. É só aparência: não mexe na data de atualização.
 */
export async function definirIcone(id: string, nome: string | null) {
  const icone = nome ? montarIcone(nome, null) : null;
  const { data, error } = await supabase().from('areas').update({ icone }).eq('tenant_id', TENANT_PADRAO).eq('id', id).select('id').maybeSingle();
  if (semIconeDaArea(error)) throw new ErroApi(503, 'A escolha do ícone da área ainda não está disponível: falta aplicar a migração 0051 no banco.', 'falta_migracao');
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Área não encontrada');
  return { icone };
}

/** Só exclui área vazia: os processos (até os arquivados) precisam ser movidos ou excluídos antes. */
export async function excluir(id: string) {
  const { count, error: e1 } = await supabase().from('processos').select('id', { count: 'exact', head: true }).eq('tenant_id', TENANT_PADRAO).eq('area_id', id);
  if (e1) throw e1;
  if (count) throw new ErroApi(409, `Esta área tem ${count} processo(s), contando os arquivados. Mova-os para outra área ou exclua-os antes.`);
  const { error } = await supabase().from('areas').delete().eq('tenant_id', TENANT_PADRAO).eq('id', id);
  if (error) throw error;
  return { ok: true };
}
