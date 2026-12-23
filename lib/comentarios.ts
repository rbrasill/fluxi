// Cliente dos comentários de ajuste nos passos do POP (decisão 210).
import { ErroCliente } from './fluxogramas';

export type ComentarioDoPasso = {
  id: string; passo_id: string; texto: string; autor: string | null; criado_em: string; editado_em: string | null;
  /** Quem cria o POP marcou que entendeu: o comentário deixa de aparecer no passo. */
  ciente_em: string | null; ciente_por: string | null;
  /** Quem está olhando escreveu este comentário. */
  meu: boolean;
};
/** `disponivel: false`: o recurso ainda não está ligado no banco (migração 0045). */
export type ComentariosDoPop = { disponivel: boolean; pode_comentar: boolean; pode_dar_ciencia: boolean; comentarios: ComentarioDoPasso[] };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}

export const listarComentarios = (popId: string) => api<ComentariosDoPop>(`/api/pops/${popId}/comentarios`);
/** Comenta o passo que está na posição dada (ou o que tem a identidade `passo_id`, se ele já tem uma). */
export const comentarPasso = (popId: string, p: { etapa: number; passo: number; passo_id?: string; texto: string }) =>
  api<ComentarioDoPasso>(`/api/pops/${popId}/comentarios`, { method: 'POST', body: JSON.stringify(p) });
export const editarComentario = (popId: string, id: string, texto: string) =>
  api<ComentarioDoPasso>(`/api/pops/${popId}/comentarios/${id}`, { method: 'PATCH', body: JSON.stringify({ texto }) });
/** Quem cria o POP marca que entendeu o pedido. */
export const marcarEntendido = (popId: string, id: string) =>
  api<ComentarioDoPasso>(`/api/pops/${popId}/comentarios/${id}`, { method: 'PATCH', body: JSON.stringify({ ciente: true }) });
