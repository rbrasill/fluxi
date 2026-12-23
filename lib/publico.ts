// Cliente das páginas públicas (decisão 32): a versão publicada do POP e o fluxograma do processo.
import type { IconeDoProcesso } from './icones';
import type { ArquivoPublico } from './anexos';
import { ErroCliente } from './fluxogramas';
import type { EtapaPublica } from './processo/etapas';
import type { ConteudoPop, Historico } from './pop/schema';
import type { ReferenciaResolvida, Relacao } from './referencias';

type Onde = { organizacao: string | null; area: string | null; processo: string | null };

export type PopPublico = {
  nome: string; codigo: string; identificacao: string; versao: string; autor: string; criado_em: string; publicado_em: string;
  historico: Historico[]; conteudo: ConteudoPop;
  imagens: Record<string, string>; // link temporário de cada print (por imagem_caminho)
  /** Os arquivos da versão que existem e não expiraram (decisão 141). As etapas de cada um ficam em `conteudo.procedimentos[].arquivos`. */
  arquivos?: ArquivoPublico[];
  onde: Onde;
  processo_link: string | null; // página pública do processo, se estiver no ar
  fluxograma: { link_publico: string; nome: string; tem_svg: boolean } | null;
  referencias: Record<string, ReferenciaPublica>;
  referenciado_em: ReferenciadoPublico[];
};
export type ReferenciaPublica = Omit<ReferenciaResolvida, 'url_app'>;
export type ReferenciadoPublico = ReferenciaPublica & { relacoes: Relacao[] };
/** Um processo no Mapa de conexões da página pública (decisão 160): com link só se a página dele também está no ar. */
export type NoDoMapaPublico = { nome: string; area: string | null; organizacao: string | null; icone: IconeDoProcesso | null; cores: { fundo: string; miolo: string; tinta: string }; link_publico: string | null };
/** O Mapa de conexões da versão publicada; `cores` e `icone` são os do próprio processo. */
export type MapaPublico = { anteriores: NoDoMapaPublico[]; posteriores: NoDoMapaPublico[]; sem_anterior: boolean; sem_posterior: boolean; cores: { fundo: string; miolo: string; tinta: string }; icone: IconeDoProcesso | null };
export type ProcessoPublico = {
  nome: string; codigo: string; descricao: string; onde: Onde;
  etapas: EtapaPublica[]; // as etapas em texto (decisão 299); vazia: a versão publicada não tem
  publicado_em: string; // a versão publicada do processo (decisão 129)
  versao: string | null; // X.Y.Z (decisão 139); nula no que foi publicado antes do versionamento
  fluxograma: { link_publico: string; nome: string; tem_svg: boolean } | null;
  pops: { nome: string; identificacao: string | null; codigo: string; versao: string; link_publico: string; publicado_em: string | null }[];
  referencias: Record<string, ReferenciaPublica>;
  referenciado_em: ReferenciadoPublico[];
  mapa: MapaPublico | null; // nulo: a versão publicada não tem conexões
};
export type FluxogramaPublico = { nome: string; codigo: string; tem_svg: boolean; atualizado_em: string; onde: Onde };

async function api<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status);
  return j as T;
}

export const obterPopPublico = (link: string) => api<PopPublico>(`/api/publico/pops/${encodeURIComponent(link)}`);
export const obterFluxogramaPublico = (link: string) => api<FluxogramaPublico>(`/api/publico/fluxogramas/${encodeURIComponent(link)}`);
export const obterProcessoPublico = (link: string) => api<ProcessoPublico>(`/api/publico/processos/${encodeURIComponent(link)}`);
/** Título e endereço do documento de origem (?de=), para o "Voltar para…". */
export const obterTituloPublico = (de: string) => api<{ titulo: string; url: string }>(`/api/publico/titulo?de=${encodeURIComponent(de)}`);
export const urlSvg = (link: string) => `/api/publico/fluxogramas/${encodeURIComponent(link)}/svg`;
export const urlDocumentoPublico = (link: string, formato: 'pdf') => `/api/publico/pops/${encodeURIComponent(link)}/${formato}`;

export const urlPdfDoProcesso = (link: string) => `/api/publico/processos/${encodeURIComponent(link)}/pdf`;

export const dataBr = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
