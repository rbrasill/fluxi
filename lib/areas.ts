// Cliente da API de áreas (primeiro nível: Área → Processos → itens do processo).
import { ErroCliente } from './fluxogramas';
import type { IconeDoProcesso } from './icones';

export type AreaResumo = {
  id: string; nome: string; descricao: string; organizacao_id: string; organizacao: { id: string; nome: string } | null;
  criado_em: string; atualizado_em: string; total_processos: number;
  /** O ícone escolhido (decisão 330). Nulo: o padrão. Ausente: o banco ainda sem a migração 0051, e não dá para escolher. */
  icone?: IconeDoProcesso | null;
  /** Só na lista: a pessoa logada pode organizar esta área (criar, mover e copiar processos para ela). */
  pode_organizar?: boolean;
};
export type Area = Omit<AreaResumo, 'total_processos'> & {
  processos: { id: string; codigo: string; nome: string; descricao: string; icone: IconeDoProcesso | null; arquivado_em: string | null; atualizado_em: string; publicado_em: string | null; link_publico_ativo: boolean; fora_da_biblioteca_em?: string | null; total: { fluxogramas: number; gravacoes: number; pops: number } }[];
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}

export const listarAreas = () => api<AreaResumo[]>('/api/areas');
export const obterArea = (id: string) => api<Area>(`/api/areas/${id}`);
export const criarArea = (dados: { nome: string; organizacao_id: string; descricao?: string }) => api<AreaResumo>('/api/areas', { method: 'POST', body: JSON.stringify(dados) });
export const atualizarArea = (id: string, dados: { nome?: string; descricao?: string }) => api(`/api/areas/${id}`, { method: 'PATCH', body: JSON.stringify(dados) });
/** Escolhe o ícone da área pelo nome; nulo volta ao ícone padrão. */
export const definirIconeDaArea = (id: string, nome: string | null) =>
  api<{ icone: IconeDoProcesso | null }>(`/api/areas/${id}/icone`, { method: 'PUT', body: JSON.stringify({ nome }) });
export const excluirArea = (id: string) => api(`/api/areas/${id}`, { method: 'DELETE' });

/** Áreas agrupadas por organização (na ordem em que aparecem), para seletores com <optgroup>. */
export function porOrganizacao(areas: AreaResumo[]): [string, AreaResumo[]][] {
  const m = new Map<string, AreaResumo[]>();
  for (const a of areas) {
    const org = a.organizacao?.nome ?? 'Sem organização';
    m.set(org, [...(m.get(org) ?? []), a]);
  }
  return [...m];
}
