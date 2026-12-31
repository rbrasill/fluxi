// Cliente da API de fluxogramas (usado pelas páginas).
import type { Fluxo } from './fluxo/schema';

export type FluxogramaResumo = {
  id: string;
  codigo: string;
  nome: string;
  origem: 'manual' | 'ia' | 'modelo';
  miniatura?: string | null;
  processo_id?: string | null;
  link_publico?: string; // página pública só do fluxograma: /f/<link_publico>
  tem_svg?: boolean; // já tem o SVG exportado pelo editor (o que a página pública mostra)
  tipo?: TipoDeFluxograma; // As Is (o padrão) ou To Be (decisão 207)
  biblioteca?: BibliotecaDeFormas; // a do INCFlow (o padrão) ou nenhuma (decisão 223)
  criado_em: string;
  atualizado_em: string;
};

/** As Is: o processo atual, o que é publicado. To Be: o processo desejado, a proposta (decisão 207). */
export type TipoDeFluxograma = 'as_is' | 'to_be';
export const TIPOS_DE_FLUXOGRAMA: Record<TipoDeFluxograma, { sigla: string; nome: string; rotulo: string }> = {
  as_is: { sigla: 'As Is', nome: 'Processo Atual', rotulo: 'As Is (Processo Atual)' },
  to_be: { sigla: 'To Be', nome: 'Processo Desejado', rotulo: 'To Be (Processo Desejado)' },
};
/** A biblioteca de formas do fluxograma (decisão 223): a do INCFlow ou nenhuma (as formas padrão do draw.io). */
export type BibliotecaDeFormas = 'inc' | 'nenhuma';
/** `schema`: a estrutura que a IA devolveu (só nos fluxogramas gerados por IA). */
export type Fluxograma = FluxogramaResumo & { xml: string; schema?: Fluxo | null; publicado?: boolean }; // publicado: é o da versão publicada do processo (decisão 209)

export class ErroCliente extends Error {
  constructor(message: string, public status: number, public codigo?: string) {
    super(message);
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}

export const listar = () => api<FluxogramaResumo[]>('/api/fluxogramas');
export const obter = (id: string) => api<Fluxograma>(`/api/fluxogramas/${id}`);
export const criar = (nome: string, xml = '', origem: 'manual' = 'manual', processo_id?: string, tipo?: TipoDeFluxograma, biblioteca?: BibliotecaDeFormas) =>
  api<FluxogramaResumo>('/api/fluxogramas', { method: 'POST', body: JSON.stringify({ nome, xml, origem, processo_id, tipo, biblioteca }) });
/** O To Be nasce como cópia do As Is do processo (decisão 207). */
export const criarToBeDoAsIs = (processo_id: string, nome: string) =>
  api<FluxogramaResumo>('/api/fluxogramas', { method: 'POST', body: JSON.stringify({ nome, processo_id, tipo: 'to_be', copiar_as_is: true }) });
/** O To Be vira o As Is: o desenho desejado passa a ser o atual e o To Be deixa de existir (decisão 207). */
export const tornarAsIs = (processo_id: string) => api<{ id: string }>(`/api/processos/${processo_id}/fluxograma/tornar-as-is`, { method: 'POST' });
export const salvar = (id: string, dados: { nome?: string; xml?: string; miniatura?: string; svg?: string; biblioteca?: BibliotecaDeFormas }, keepalive = false) =>
  api<{ id: string }>(`/api/fluxogramas/${id}`, { method: 'PATCH', body: JSON.stringify(dados), keepalive });
export const excluir = (id: string) => api<{ ok: true }>(`/api/fluxogramas/${id}`, { method: 'DELETE' });

// IA
/** `substituir`: o processo já tem fluxograma e o desenho atual é trocado pelo gerado. */
/** Gera o fluxograma com IA: de um texto (descrição ou transcrição) ou de conversas com a Maia do processo (decisão 63). */
/** `regras`: com as conversas, a Maia também lê as regras confirmadas do processo (decisão 319). `regras_restritas`: as de acesso restrito que a pessoa escolheu (decisão 320). */
export const gerarComIa = (p: ({ texto: string; origem: 'descricao' | 'transcricao' } | { entrevistas: string[]; origem: 'entrevista'; regras?: boolean; regras_restritas?: string[] }) & { nome?: string; processo_id?: string; substituir?: boolean; tipo?: TipoDeFluxograma; biblioteca?: BibliotecaDeFormas }) =>
  api<FluxogramaResumo & { decisoes_incompletas?: string[] }>('/api/ia/fluxograma', { method: 'POST', body: JSON.stringify(p) });

const LIMITE_AUDIO_BYTES = 50 * 1024 * 1024; // limite por arquivo do armazenamento
const ESPERA_MAXIMA_MS = 30 * 60 * 1000;
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

/** Envia com progresso (fetch não informa o andamento do envio). */
function enviarComProgresso(url: string, arquivo: File, aoProgresso: (pct: number) => void) {
  return new Promise<void>((ok, falha) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('content-type', arquivo.type || 'application/octet-stream');
    x.upload.onprogress = (e) => e.lengthComputable && aoProgresso(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status < 300 ? ok() : falha(new ErroCliente(x.status === 413 ? 'O arquivo passa do limite de 50 MB.' : 'Falha ao enviar o áudio.', x.status)));
    x.onerror = () => falha(new ErroCliente('Falha ao enviar o áudio. Verifique a conexão.', 0));
    x.send(arquivo);
  });
}

export async function transcreverAudio(arquivo: File, aoMudar: (etapa: string) => void, processoId?: string): Promise<string> {
  if (arquivo.size > LIMITE_AUDIO_BYTES) {
    const mb = (arquivo.size / 1024 / 1024).toFixed(0);
    throw new ErroCliente(`O arquivo tem ${mb} MB e o limite é 50 MB. Converta para MP3 ou M4A (bem menores que WAV) ou envie um trecho menor.`, 413);
  }
  aoMudar('Enviando áudio…');
  const up = await api<{ caminho: string; url: string }>('/api/transcricoes/upload', { method: 'POST', body: JSON.stringify({ nome: arquivo.name }) });
  await enviarComProgresso(up.url, arquivo, (pct) => aoMudar(`Enviando áudio… ${pct}%`));
  aoMudar('Transcrevendo…');
  const { id } = await api<{ id: string }>('/api/transcricoes', { method: 'POST', body: JSON.stringify({ caminho: up.caminho }) });
  const inicio = Date.now();
  let falhasSeguidas = 0;
  for (;;) {
    await new Promise((ok) => setTimeout(ok, 4000));
    const decorrido = Date.now() - inicio;
    if (decorrido > ESPERA_MAXIMA_MS) throw new ErroCliente('A transcrição está demorando mais que o normal. Tente de novo em alguns minutos.', 504);
    let t: { status: 'processando' | 'pronta' | 'erro'; texto?: string; erro?: string };
    try {
      t = await api(`/api/transcricoes/${id}${processoId ? `?processo=${processoId}` : ''}`);
      falhasSeguidas = 0;
    } catch (e) {
      // Oscilação de rede não derruba a espera; só desiste depois de várias falhas seguidas.
      if (++falhasSeguidas >= 5) throw e;
      continue;
    }
    if (t.status === 'pronta') {
      if (!t.texto?.trim()) throw new ErroCliente('Não foi encontrada fala no áudio. Confira se o arquivo tem a narração do processo.', 422);
      return t.texto;
    }
    if (t.status === 'erro') throw new ErroCliente(`Erro na transcrição: ${t.erro}`, 502);
    aoMudar(`Transcrevendo… ${mmss(decorrido)}${decorrido > 90_000 ? ' · áudios longos levam alguns minutos' : ''}`);
  }
}

/** As etapas incluídas à mão nas conversas que o fluxograma do processo ainda não tem (decisão 279). */
export type EtapasFora = { fora: number; etapas: string[] };
export const etapasForaDoFluxograma = (processo_id: string) => api<EtapasFora>(`/api/processos/${processo_id}/fluxograma/etapas-novas`);
/** A pessoa diz que o fluxograma já tem essas etapas: o aviso some. */
export const marcarFluxogramaAtualizado = (processo_id: string) => api<EtapasFora>(`/api/processos/${processo_id}/fluxograma/etapas-novas`, { method: 'POST' });
