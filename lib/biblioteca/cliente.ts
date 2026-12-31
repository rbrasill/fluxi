// Cliente das rotas da Biblioteca (/api/biblioteca*), usado pelas telas em app/biblioteca.
import type { Abertura } from '@/lib/anexos';
import { ErroCliente } from '@/lib/fluxogramas';
import type { Catalogo, Indice, PopDaBiblioteca, ProcessoDaBiblioteca } from './tipos';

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
export function obterIndice(org: string | null): Promise<Indice> {
  const q = new URLSearchParams();
  if (org) q.set('org', org);
  return api<Indice>(q.size ? `${BASE}/indice?${q}` : `${BASE}/indice`);
}
export const obterProcesso = (id: string) => api<ProcessoDaBiblioteca>(caminho('processo', id));
export const obterPop = (id: string) => api<PopDaBiblioteca>(caminho('pop', id));
export const abrirArquivoDoPop = (popId: string, arquivoId: string) => api<Abertura>(`${caminho('pop', popId)}/arquivos/${encodeURIComponent(arquivoId)}`);
export const urlDoSvg = (id: string) => `${caminho('processo', id)}/svg`;
export const urlDoPdf = (tipo: 'processo' | 'pop', id: string) => `${caminho(tipo, id)}/pdf`;

/** O nome do arquivo que o servidor mandou (`filename*=UTF-8''…`). */
const nomeDoArquivo = (cabecalho: string | null) => {
  const nome = cabecalho?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  try { return nome ? decodeURIComponent(nome) : 'documento.pdf'; } catch { return 'documento.pdf'; }
};

/** Baixa um PDF da Biblioteca. Quando a rede ou o servidor falham, tenta mais uma vez antes de desistir. */
export async function baixarPdf(url: string): Promise<{ arquivo: Blob; nome: string }> {
  for (let vez = 1; ; vez++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new ErroCliente((await r.json().catch(() => ({}))).erro || `Erro ${r.status}`, r.status);
      return { arquivo: await r.blob(), nome: nomeDoArquivo(r.headers.get('content-disposition')) };
    } catch (e) {
      const passageira = !(e instanceof ErroCliente) || e.status >= 500;
      if (!passageira || vez === 2) throw e;
      await new Promise((ok) => setTimeout(ok, 1500));
    }
  }
}
