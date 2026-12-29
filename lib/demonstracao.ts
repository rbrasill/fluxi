'use client';
// Cliente da demonstração com a câmera (protótipo, só administradores).
import type { Anotacoes, Foto, Modo, Teste, TesteNaLista } from './demonstracao/tipos';
import { ErroCliente } from './fluxogramas';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}
const RAIZ = '/api/laboratorio/demonstracao';

/** A prova nos dois telefones: manda a oferta do navegador e recebe a resposta da ligação. */
export const abrirSessaoDaProva = (sdp: string) => api<{ sdp: string }>(`${RAIZ}/prova/sessao`, { method: 'POST', body: JSON.stringify({ sdp }) });

export const listarTestes = () => api<TesteNaLista[]>(RAIZ);
export const criarTeste = (d: { atividade: string; modo: Modo }) => api<Teste>(RAIZ, { method: 'POST', body: JSON.stringify(d) });
/** O teste inteiro e os endereços das fotos aprovadas. */
export const obterTeste = (id: string) => api<{ teste: Teste; fotos: { n: number; url: string }[] }>(`${RAIZ}/${id}`);
export const anotarTeste = (id: string, a: Anotacoes) => api<Teste>(`${RAIZ}/${id}`, { method: 'PATCH', body: JSON.stringify(a) });
export const excluirTeste = (id: string) => api<{ ok: true }>(`${RAIZ}/${id}`, { method: 'DELETE' });
/** `ligacoes`: quantas ligações este telefone conhece, para o servidor recusar se o teste mudou em outro lugar. */
export const abrirSessaoDoTeste = (id: string, sdp: string, ligacoes: number) => api<{ sdp: string; openai_ms: number; continuando: boolean }>(`${RAIZ}/${id}/sessao`, { method: 'POST', body: JSON.stringify({ sdp, ligacoes }) });
/** Guarda a conversa. `aoSair`: a página está fechando, e o pedido precisa sobreviver a ela. */
export const guardarConversaDoTeste = (id: string, d: Pick<Teste, 'turnos' | 'ligacoes' | 'contagens'>, aoSair = false) => {
  const corpo = JSON.stringify(d);
  return api<{ ok: true }>(`${RAIZ}/${id}/conversa`, { method: 'PUT', body: corpo, keepalive: aoSair && corpo.length < 60_000 });
};
export const registrarFotosDoTeste = (id: string, fotos: Foto[]) => api<{ n: number; url: string }[]>(`${RAIZ}/${id}/fotos`, { method: 'PUT', body: JSON.stringify({ fotos }) });
export const gerarRascunhoDoTeste = (id: string, soAsQueChegaram = false) => api<Teste>(`${RAIZ}/${id}/rascunho`, { method: 'POST', body: JSON.stringify({ so_as_que_chegaram: soAsQueChegaram }) });
/** Envia uma foto aprovada para o endereço que o servidor assinou. */
export async function enviarFoto(url: string, blob: Blob) {
  const r = await fetch(url, { method: 'PUT', body: blob, headers: { 'content-type': 'image/jpeg' } });
  if (!r.ok) throw new Error(`a foto não foi enviada (${r.status})`);
}
