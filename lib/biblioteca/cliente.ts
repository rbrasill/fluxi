// Cliente das rotas da Biblioteca (/api/biblioteca*), usado pelas telas em app/biblioteca.
import type { Abertura } from '@/lib/anexos';
import { ErroCliente } from '@/lib/fluxogramas';
import type { Catalogo, PopDaBiblioteca, ProcessoDaBiblioteca } from './tipos';

const BASE = '/api/biblioteca';

async function api<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status);
  return j as T;
}

const caminho = (tipo: 'processo' | 'pop', id: string) => `${BASE}/${tipo === 'pop' ? 'pops' : 'processos'}/${encodeURIComponent(id)}`;

export function obterCatalogo(p: { org?: string | null; area?: string | null } = {}): Promise<Catalogo> {
  const q = new URLSearchParams();
  if (p.org) q.set('org', p.org);
  if (p.area) q.set('area', p.area);
  return api<Catalogo>(q.size ? `${BASE}?${q}` : BASE);
}
export const obterProcesso = (id: string) => api<ProcessoDaBiblioteca>(caminho('processo', id));
export const obterPop = (id: string) => api<PopDaBiblioteca>(caminho('pop', id));
export const abrirArquivoDoPop = (popId: string, arquivoId: string) => api<Abertura>(`${caminho('pop', popId)}/arquivos/${encodeURIComponent(arquivoId)}`);
export const urlDoSvg = (id: string) => `${caminho('processo', id)}/svg`;
export const urlDoPdf = (tipo: 'processo' | 'pop', id: string) => `${caminho(tipo, id)}/pdf`;
