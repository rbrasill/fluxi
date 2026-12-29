'use client';
// Cliente da demonstração com a câmera (protótipo, só administradores).
import { ErroCliente } from './fluxogramas';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}

/** A prova nos dois telefones: manda a oferta do navegador e recebe a resposta da ligação. */
export const abrirSessaoDaProva = (sdp: string) => api<{ sdp: string }>('/api/laboratorio/demonstracao/prova/sessao', { method: 'POST', body: JSON.stringify({ sdp }) });
