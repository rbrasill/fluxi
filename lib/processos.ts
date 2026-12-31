// Cliente da API de processos (a "pasta" de cada processo).
import { ErroCliente } from './fluxogramas';
import type { IconeDoProcesso } from './icones';
import type { EtapaDoProcesso, EtapaPublica, EtapasGuardadas, PropostaDeEtapas } from './processo/etapas';
import type { MapaPublico, ReferenciaPublica } from './publico';
import type { ReferenciaResolvida, ReferenciadoEm } from './referencias';
import type { PedidoDePublicacao, TipoDeVersao, VersaoPublicada } from './versao';

export type ProcessoResumo = {
  id: string; codigo: string; nome: string; descricao: string; area_id: string; area: { id: string; nome: string; organizacao: { id: string; nome: string } | null } | null;
  arquivado_em: string | null; criado_em: string; atualizado_em: string; publicado_em: string | null; link_publico_ativo: boolean; // página pública no ar (decisão 35)
  fora_da_biblioteca_em?: string | null; // publicado e removido da Biblioteca (decisão 332); ausente: o banco sem a migração 0052
  icone: IconeDoProcesso | null; // ícone escolhido para o processo (decisão 133)
  total: { fluxogramas: number; gravacoes: number; pops: number };
  /** Só na lista: a pessoa logada pode criar POPs neste processo (decisão 230). */
  pode_criar?: boolean;
};
/** Conexão entre processos (decisão 160): os processos que acontecem antes e depois de um processo. */
export type RelacaoEntreProcessos = 'anterior' | 'posterior';
export type ProcessoVinculado = { id: string; nome: string; icone: IconeDoProcesso | null; area: { nome: string; organizacao: { nome: string } | null } | null };
/** `sem_anterior`/`sem_posterior`: sinalizado "Não possui processo anterior/posterior" (decisão 161); `sinalizar`: a opção existe (migração 0036). */
export type ConexoesDoProcesso = { anteriores: ProcessoVinculado[]; posteriores: ProcessoVinculado[]; sem_anterior: boolean; sem_posterior: boolean; sinalizar: boolean };
export type Processo = Omit<ProcessoResumo, 'total'> & {
  link_publico: string; link_publico_ativo: boolean; // página pública /pr/<link> (decisão 35)
  publicado_em: string | null; alteracoes_nao_publicadas: boolean; // versão publicada (decisão 129)
  versoes: VersaoPublicada[]; // as versões publicadas, da mais nova para a mais antiga (decisão 139)
  referencias: Record<string, ReferenciaResolvida>; referenciado_em: ReferenciadoEm[];
  conexoes: ConexoesDoProcesso | null; // nulo: o banco ainda sem a tabela (migração 0035)
  etapas: EtapasGuardadas | null; etapas_disponivel: boolean; // as etapas em texto (decisão 299); falso: falta a migração 0049
  fluxograma: { id: string; codigo: string; nome: string; origem: string; miniatura: string | null; link_publico: string; tem_svg: boolean; atualizado_em: string; tipo?: 'as_is' | 'to_be'; biblioteca?: 'inc' | 'nenhuma' } | null; // o As Is: é o do processo publicado
  fluxograma_to_be?: { id: string; codigo: string; nome: string; origem: string; miniatura: string | null; link_publico: string; tem_svg: boolean; atualizado_em: string; tipo?: 'as_is' | 'to_be'; biblioteca?: 'inc' | 'nenhuma' } | null; // o processo desejado (decisão 207)
  gravacoes: { id: string; nome: string; status: string; duracao_ms: number | null; processamento: string; criado_em: string; pop_nome: string | null; total_marcacoes: number }[];
  pops: { id: string; nome: string; codigo: string; identificacao: string; versao: string; status: string; link_publico_ativo: boolean; fora_da_biblioteca_em?: string | null; arquivado_em: string | null; atualizado_em: string }[];
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}

/** Processos ativos; com `arquivados`, só os arquivados. */
export const listarProcessos = (arquivados = false) => api<ProcessoResumo[]>(`/api/processos${arquivados ? '?arquivados=1' : ''}`);
export const obterProcesso = (id: string) => api<Processo>(`/api/processos/${id}`);
export const criarProcesso = (dados: { nome: string; area_id: string; descricao?: string }) =>
  api<ProcessoResumo>('/api/processos', { method: 'POST', body: JSON.stringify(dados) });
export const atualizarProcesso = (id: string, dados: { nome?: string; area_id?: string; descricao?: string }) =>
  api<{ id: string }>(`/api/processos/${id}`, { method: 'PATCH', body: JSON.stringify(dados) });
/** Arquiva (some das listas com tudo o que tem; nada é apagado) e restaura. */
export const arquivarProcesso = (id: string) => api(`/api/processos/${id}/arquivar`, { method: 'POST' });
export const restaurarProcesso = (id: string) => api(`/api/processos/${id}/restaurar`, { method: 'POST' });
/** Copia o processo para uma área (decisão 36), com a descrição, o fluxograma e cópias dos POPs ativos. */
export const copiarProcesso = (id: string, dados: { area_id: string; nome?: string }) =>
  api<{ id: string; pops: number; fluxograma: boolean }>(`/api/processos/${id}/copiar`, { method: 'POST', body: JSON.stringify(dados) });
/** Escolhe o ícone do processo (decisão 133); com `nome` nulo, tira o ícone. */
export const definirIconeDoProcesso = (id: string, nome: string | null, cor: number | null) =>
  api<{ icone: IconeDoProcesso | null }>(`/api/processos/${id}/icone`, { method: 'PUT', body: JSON.stringify({ nome, cor }) });
/**
 * Publica o processo como uma versão nova (decisões 129 e 139): a página pública passa a mostrar esta versão. A
 * primeira publicação é a 1.0.0; nas seguintes vão o tamanho da alteração e o que mudou.
 */
export const publicarProcesso = (id: string, pedido: PedidoDePublicacao = {}) =>
  api<{ publicado_em: string; versao: string; versoes: VersaoPublicada[] }>(`/api/processos/${id}/publicar`, { method: 'POST', body: JSON.stringify(pedido) });
/** Uma versão publicada do processo, como saiu naquele dia (só leitura), e a imagem do fluxograma dela. */
export type VersaoPublicadaDoProcesso = {
  nome: string; codigo: string; descricao: string; etapas: EtapaPublica[]; versao: string; publicado_em: string;
  onde: { organizacao: string | null; area: string | null; processo: string | null };
  fluxograma: { nome: string; tem_svg: boolean } | null;
  referencias: Record<string, ReferenciaPublica>;
  desta_versao: { tipo: TipoDeVersao; o_que_mudou: string; publicado_por: string; versao_atual: string; processo_nome: string };
};
/** A prévia do processo antes de publicar (decisões 149 e 150): o que está na página do processo hoje. */
export type PreviaDoProcesso = {
  nome: string; codigo: string; descricao: string; etapas: EtapaPublica[];
  onde: { organizacao: string | null; area: string | null; processo: string | null };
  fluxograma: { id: string; nome: string; tem_svg: boolean } | null;
  pops: { nome: string; identificacao: string | null; codigo: string; versao: string; link_publico: string; publicado_em: string | null }[];
  referencias: Record<string, ReferenciaPublica>;
  mapa: MapaPublico | null; // o Mapa de conexões como sairia publicado (decisão 160)
  previa: { pendente: boolean; versao_publicada: string | null; alterado_em: string };
};
export const obterPreviaDoProcesso = (id: string) => api<PreviaDoProcesso>(`/api/processos/${id}/previa`);
export const obterVersaoDoProcesso = (id: string, versao: string) => api<VersaoPublicadaDoProcesso>(`/api/processos/${id}/versoes/${encodeURIComponent(versao)}`);
export const urlSvgDaVersaoDoProcesso = (id: string, versao: string) => `/api/processos/${id}/versoes/${encodeURIComponent(versao)}/svg`;
/** Liga (online) ou desliga (offline) a página pública do processo (só depois de publicado). */
export const definirLinkPublicoProcesso = (id: string, ativo: boolean) =>
  api<{ link_publico_ativo: boolean }>(`/api/processos/${id}/link-publico`, { method: 'PUT', body: JSON.stringify({ ativo }) });
/** Remove da Biblioteca ou põe de volta (decisão 332); a versão publicada e a página pública não mudam. */
export const definirProcessoNaBiblioteca = (id: string, dentro: boolean) =>
  api<{ fora_da_biblioteca_em: string | null }>(`/api/processos/${id}/biblioteca`, { method: 'PUT', body: JSON.stringify({ dentro }) });
/** Vincula processos como anteriores ou posteriores (decisão 160); devolve as conexões como ficaram. */
export const vincularProcessos = (id: string, relacao: RelacaoEntreProcessos, processos: string[]) =>
  api<ConexoesDoProcesso>(`/api/processos/${id}/conexoes`, { method: 'POST', body: JSON.stringify({ relacao, processos }) });
export const sinalizarSemProcesso = (id: string, relacao: RelacaoEntreProcessos, sem: boolean) =>
  api<ConexoesDoProcesso>(`/api/processos/${id}/conexoes`, { method: 'PATCH', body: JSON.stringify({ relacao, sem }) });
export const processosSinalizados = (id: string) => api<{ sem_anterior: string[]; sem_posterior: string[] }>(`/api/processos/${id}/conexoes`);
export const desvincularProcesso = (id: string, relacao: RelacaoEntreProcessos, processo: string) =>
  api<ConexoesDoProcesso>(`/api/processos/${id}/conexoes?relacao=${relacao}&processo=${processo}`, { method: 'DELETE' });
/** As etapas do processo (decisão 299): a proposta da Maia, que nada grava, e a gravação. `antes` é a versão que a tela tinha. */
/** `regras_restritas`: as regras de acesso restrito que a pessoa escolheu incluir nesta geração (decisão 320). */
export const gerarEtapas = (id: string, fontes: { entrevistas: string[]; regras: boolean; regras_restritas?: string[]; fluxograma: boolean; pops: boolean }) =>
  api<PropostaDeEtapas>(`/api/processos/${id}/etapas/gerar`, { method: 'POST', body: JSON.stringify(fontes) });
export const salvarEtapas = (id: string, p: { etapas: EtapaDoProcesso[]; antes: string | null; com_nomes?: boolean }) =>
  api<EtapasGuardadas>(`/api/processos/${id}/etapas`, { method: 'PUT', body: JSON.stringify(p) });
export const urlPdfDasEtapas = (id: string) => `/api/processos/${id}/etapas/pdf`;
/** Só processo arquivado: apaga com os POPs, gravações e fluxograma dele. */
export const excluirProcesso = (id: string) => api(`/api/processos/${id}`, { method: 'DELETE' });

/** Move um item para um processo (ou tira de todos, com null). */
export const moverParaProcesso = (tipo: 'fluxogramas' | 'gravacoes' | 'pops', id: string, processo_id: string | null) =>
  api(`/api/${tipo}/${id}`, { method: 'PATCH', body: JSON.stringify({ processo_id }) });
