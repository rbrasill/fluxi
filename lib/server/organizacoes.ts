import 'server-only';
import { esquecerAcessos } from './acesso';
import { ErroApi } from './http';
import { comIconeDaArea } from './icone-da-area';
import { TENANT_PADRAO, supabase } from './supabase';
import type { IconeDoProcesso } from '@/lib/icones';

const CAMPOS = 'id, nome, criado_em, atualizado_em';

export async function listar() {
  const { data, error } = await supabase().from('organizacoes').select(`${CAMPOS}, areas(count)`).eq('tenant_id', TENANT_PADRAO).order('nome');
  if (error) throw error;
  return data.map(({ areas, ...o }) => ({ ...o, total_areas: (areas as { count: number }[])[0]?.count ?? 0 }));
}

export async function garantir(id: string) {
  const { data, error } = await supabase().from('organizacoes').select('id, nome').eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErroApi(404, 'Organização não encontrada');
  return data;
}

const duplicada = (e: { code?: string }) => {
  if (e.code === '23505') throw new ErroApi(409, 'Já existe uma organização com esse nome.');
  throw e;
};

// Sem as tabelas de acesso (antes da 0039) ou com o papel recusado (antes da 0050), a organização nasce sem padrão.
// Só pelo código: a mensagem de "coluna não existe" é parecida, e esse erro precisa aparecer no registro.
const semAcessoPadrao = (e: { code?: string }) => e.code === '42P01' || e.code === 'PGRST205' || e.code === '23514';

/** A organização nova nasce com o acesso padrão Leitor da biblioteca (decisão 328). Uma falha aqui não a desfaz. */
async function darAcessoPadrao(organizacaoId: string) {
  const db = supabase();
  const grupo = await db.from('grupos').select('id').eq('tenant_id', TENANT_PADRAO).eq('padrao', true).maybeSingle();
  const erro = grupo.error ?? (grupo.data && (await db.from('acessos').insert({
    tenant_id: TENANT_PADRAO, recurso_tipo: 'organizacao', recurso_id: organizacaoId, grupo_id: grupo.data.id, papel: 'leitor_biblioteca',
  })).error);
  if (!erro) esquecerAcessos();
  else if (!semAcessoPadrao(erro)) console.error('Organização criada sem o acesso padrão:', erro.code, erro.message);
}

export async function criar(d: { nome: string }) {
  const { data, error } = await supabase().from('organizacoes').insert({ tenant_id: TENANT_PADRAO, nome: d.nome }).select(CAMPOS).single();
  if (error) duplicada(error);
  await darAcessoPadrao(data!.id as string);
  return data!;
}

/** A organização com as áreas dela. */
export async function obter(id: string) {
  const db = supabase();
  const [o, a] = await Promise.all([
    db.from('organizacoes').select(CAMPOS).eq('tenant_id', TENANT_PADRAO).eq('id', id).maybeSingle(),
    comIconeDaArea(async (icone) => {
      const { data, error } = await db.from('areas').select(`id, nome, descricao${icone}, processos(count)`).eq('tenant_id', TENANT_PADRAO).eq('organizacao_id', id).order('nome');
      if (error) throw error;
      return data as unknown as { id: string; nome: string; descricao: string; icone?: IconeDoProcesso | null; processos: { count: number }[] }[];
    }),
  ]);
  if (o.error) throw o.error;
  if (!o.data) throw new ErroApi(404, 'Organização não encontrada');
  return {
    ...o.data,
    areas: a.map(({ processos, ...x }) => ({ ...x, total_processos: processos[0]?.count ?? 0 })),
  };
}

export async function atualizar(id: string, dados: { nome?: string }) {
  const { data, error } = await supabase().from('organizacoes').update({ ...dados, atualizado_em: new Date().toISOString() })
    .eq('tenant_id', TENANT_PADRAO).eq('id', id).select('id').maybeSingle();
  if (error) duplicada(error);
  if (!data) throw new ErroApi(404, 'Organização não encontrada');
  return data;
}

/** Só exclui organização sem áreas. */
export async function excluir(id: string) {
  const { count, error: e1 } = await supabase().from('areas').select('id', { count: 'exact', head: true }).eq('tenant_id', TENANT_PADRAO).eq('organizacao_id', id);
  if (e1) throw e1;
  if (count) throw new ErroApi(409, `Esta organização tem ${count} área(s). Exclua ou mova as áreas antes.`);
  const { error } = await supabase().from('organizacoes').delete().eq('tenant_id', TENANT_PADRAO).eq('id', id);
  if (error) throw error;
  return { ok: true };
}
