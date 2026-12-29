// Cliente da API de POPs.
import type { Arquivo } from './anexos';
import { ErroCliente } from './fluxogramas';
import type { ReferenciaResolvida, ReferenciadoEm } from './referencias';
import type { Anotacoes } from './marcacao/anotacoes';
import { enviarArquivo, type StatusGravacao, type TelaDaGravacao } from './gravacoes';
import type { ConteudoPop } from './pop/schema';
import type { TipoDeAlteracao, TipoDeVersao, VersaoDoPop } from './pop/versao';
import type { PopPublico } from './publico';

export type OndePop = { id: string; nome: string; arquivado_em?: string | null; fora_da_biblioteca_em?: string | null; area: { id: string; nome: string; organizacao: { id: string; nome: string } | null } | null } | null;
export type StatusPop = 'rascunho' | 'publicado';
export type PopResumo = {
  id: string; nome: string; codigo: string; identificacao: string; status: StatusPop; autor: string;
  versao: string; // a versão publicada atual (X.Y.Z); vazia enquanto o POP não é publicado (decisão 138)
  processo: OndePop;
  processo_id: string | null; arquivado_em: string | null; criado_em: string; atualizado_em: string;
  link_publico: string; publicado_em: string | null; // página pública: /p/<link_publico>
  link_publico_ativo: boolean; // chave online/offline da página pública (decisão 34)
  fora_da_biblioteca_em?: string | null; // publicado e removido da Biblioteca (decisão 332); ausente: o banco sem a migração 0052
  /** Só na lista: o que a pessoa logada pode fazer neste POP (decisão 230). */
  pode?: { editar: boolean; mover: boolean; organizar: boolean };
};
/** Gravação de tela do POP (resumo para o editor). */
export type GravacaoDoPop = { id: string; nome: string; status: StatusGravacao; duracao_ms: number | null; processamento: string; criado_em: string; total_marcacoes: number; telas_novas: number };
export type TelaDoPop = { gravacao_id: string | null; pop_id: string | null; imagem_url: string | null; largura: number | null; altura: number | null; anotacoes: Anotacoes | null };
export type Pop = PopResumo & {
  conteudo: ConteudoPop; imagens: Record<string, string>; telas: Record<string, TelaDoPop>; gravacoes: GravacaoDoPop[];
  /** Os arquivos anexados (decisão 141). Em que etapas estão fica em `conteudo.procedimentos[].arquivos`. */
  arquivos: Arquivo[];
  /** As versões publicadas, da mais nova para a mais antiga (decisão 138). */
  versoes: VersaoDoPop[];
  /** Publicado, mas o que está no editor ainda não é o que está na página pública. */
  alteracoes_nao_publicadas: boolean;
  /** Referências do texto, resolvidas (por "tipo:id"), e quem referencia este POP (decisão 35). */
  referencias: Record<string, ReferenciaResolvida>;
  referenciado_em: ReferenciadoEm[];
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(j.erro || `Erro ${r.status}`, r.status, j.codigo);
  return j as T;
}

/** POPs ativos; com `arquivados`, só os arquivados (por si ou pelo processo). */
export const listarPops = (arquivados = false) => api<PopResumo[]>(`/api/pops${arquivados ? '?arquivados=1' : ''}`);
// `arquivos` chegou com a decisão 141: uma resposta sem a lista (servidor ainda na versão anterior, durante uma publicação do app) vale como "nenhum".
export const obterPop = (id: string) => api<Pop>(`/api/pops/${id}`).then((p) => ({ ...p, arquivos: p.arquivos ?? [] }));
export const criarPop = (dados: { nome?: string; processo_id?: string }) =>
  api<{ id: string }>('/api/pops', { method: 'POST', body: JSON.stringify(dados) });
export const salvarPop = (id: string, dados: Partial<Pick<Pop, 'nome' | 'identificacao' | 'conteudo' | 'processo_id'>>) =>
  api<{ id: string }>(`/api/pops/${id}`, { method: 'PATCH', body: JSON.stringify(dados) });
/**
 * Publica o POP como uma versão nova: a página pública passa a mostrar esta versão (decisões 32 e 138). A primeira
 * publicação é a 1.0.0; nas seguintes vão o tamanho da alteração e o que mudou.
 */
export const publicarPop = (id: string, pedido: { tipo?: TipoDeAlteracao; o_que_mudou?: string } = {}) =>
  api<{ publicado_em: string; link_publico: string; versao: string; versoes: VersaoDoPop[] }>(`/api/pops/${id}/publicar`, { method: 'POST', body: JSON.stringify(pedido) });
/** Uma versão publicada do POP, como saiu naquele dia (só leitura), e o PDF dela. */
export type VersaoPublicadaDoPop = PopPublico & { desta_versao: { tipo: TipoDeVersao; o_que_mudou: string; publicado_por: string; versao_atual: string; pop_nome: string } };
export const obterVersaoDoPop = (id: string, versao: string) => api<VersaoPublicadaDoPop>(`/api/pops/${id}/versoes/${encodeURIComponent(versao)}`);
/** A prévia do POP antes de publicar (decisões 149 e 150): o que está no editor, no formato da página pública. */
export type PreviaDoPop = PopPublico & { previa: { pendente: boolean; versao_publicada: string | null; alterado_em: string } };
export const obterPreviaDoPop = (id: string) => api<PreviaDoPop>(`/api/pops/${id}/previa`);
export const urlPdfDaVersao = (id: string, versao: string) => `/api/pops/${id}/versoes/${encodeURIComponent(versao)}/pdf`;
/** Volta para rascunho: a página pública deixa de mostrar o POP. */
/** Liga (online) ou desliga (offline) a página pública do POP. */
export const definirLinkPublico = (id: string, ativo: boolean) =>
  api<{ link_publico_ativo: boolean }>(`/api/pops/${id}/link-publico`, { method: 'PUT', body: JSON.stringify({ ativo }) });
/** Remove da Biblioteca ou põe de volta (decisão 332); a versão publicada e a página pública não mudam. */
export const definirPopNaBiblioteca = (id: string, dentro: boolean) =>
  api<{ fora_da_biblioteca_em: string | null }>(`/api/pops/${id}/biblioteca`, { method: 'PUT', body: JSON.stringify({ dentro }) });
/** Endereço da página pública do POP. */
export const urlPublica = (link: string) => `${location.origin}/p/${link}`;
/** Arquiva (some das listas, sem apagar) e restaura. */
export const arquivarPop = (id: string) => api(`/api/pops/${id}/arquivar`, { method: 'POST' });
export const restaurarPop = (id: string) => api(`/api/pops/${id}/restaurar`, { method: 'POST' });
/** Só POP arquivado: apaga com as gravações dele. */
export const excluirPop = (id: string) => api(`/api/pops/${id}`, { method: 'DELETE' });
/** Arquivado por si ou pelo processo: não aparece nas listas nem pode ser editado. */
/** Removido da Biblioteca por si ou pelo processo (decisão 332). */
export const popForaDaBiblioteca = (p: { fora_da_biblioteca_em?: string | null; processo: OndePop }) => !!p.fora_da_biblioteca_em || !!p.processo?.fora_da_biblioteca_em;
export const popArquivado = (p: { arquivado_em: string | null; processo: OndePop }) => !!p.arquivado_em || !!p.processo?.arquivado_em;
/** Move o POP para outro processo (decisão 36): campo "Área" e gravações acompanham; o código do POP não muda (decisão 271). */
export const moverPop = (id: string, processo_id: string) =>
  api<{ processo_id: string }>(`/api/pops/${id}/mover`, { method: 'POST', body: JSON.stringify({ processo_id }) });
/** Copia o POP para um processo: a cópia nasce como rascunho, com os textos, prints e referências. */
export const copiarPop = (id: string, dados: { processo_id: string; nome?: string }) =>
  api<{ id: string }>(`/api/pops/${id}/copiar`, { method: 'POST', body: JSON.stringify(dados) });
/** Sugestão da IA (GPT-6 Luna, com a Groq de reserva) para o texto de um passo ou do objetivo; só aplica se a pessoa escolher. */
/** `acessos`: login, senha e outros dados de acesso que a Maia achou no texto (decisão 270), com o valor exato; com eles,
 *  `texto` já vem com os valores trocados por asteriscos, e `gravado` diz se a troca já ficou gravada no POP. */
export type SugestaoIa = { texto: string; mudancas: string[]; igual: boolean; modelo: string; acessos?: { tipo: string; trecho: string }[]; gravado?: boolean };
export type PedidoMelhoria = {
  campo: 'passo' | 'objetivo' | 'descricao' | 'atividades'; texto: string;
  pop?: string; procedimento?: string; numero?: number; anterior?: string; seguinte?: string; // POP
  processo?: string; area?: string; organizacao?: string; // descrição do processo
  processo_id?: string; // em que processo o texto está: só para o painel de custos da Maia
  pop_id?: string; etapa?: number; // onde o texto está no POP (etapa a partir de 0): para gravar a troca dos dados de acesso (decisão 270)
};
export const melhorarTextoComIa = (dados: PedidoMelhoria) =>
  api<SugestaoIa>('/api/ia/melhorar-texto', { method: 'POST', body: JSON.stringify(dados) });
/** Ordem dos passos de uma etapa sugerida pela IA (decisão 237): números de 1 a n na ordem nova; só aplica se a pessoa escolher. */
/** `acessos`: dados de acesso escritos nos passos (decisão 270), com o número do passo na ordem original e o valor exato. */
export type SugestaoOrdem = { ordem: number[]; motivos: string[]; igual: boolean; modelo: string; acessos?: { passo: number; tipo: string; trecho: string }[]; gravado?: boolean };
export const revisarOrdemComIa = (dados: { pop?: string; etapa?: string; passos: { texto: string; print: boolean }[]; processo_id?: string; pop_id?: string; etapa_indice?: number }) =>
  api<SugestaoOrdem>('/api/ia/ordem-da-etapa', { method: 'POST', body: JSON.stringify(dados) });
export const urlPdf = (id: string) => `/api/pops/${id}/pdf`;

/** "Organização · Área · Processo" de um POP (ou aviso de que está sem processo). */
export function ondeEsta(p: { processo: OndePop }) {
  const pr = p.processo;
  if (!pr) return 'Sem processo';
  return [pr.area?.organizacao?.nome, pr.area?.nome, pr.nome].filter(Boolean).join(' · ');
}

export const dataCurta = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// --- Prints anexados direto no POP ---

/** Envia o print ao Storage e registra como tela do POP. Devolve a tela, pronta para entrar num passo. */
export async function anexarPrint(popId: string, png: Blob, largura: number, altura: number) {
  const caminho = await enviarArquivo({ pop_id: popId }, 'imagem', png, 'png');
  const { id } = await api<{ id: string }>(`/api/pops/${popId}/telas`, { method: 'POST', body: JSON.stringify({ imagem_caminho: caminho, largura, altura }) });
  return { id, imagem_caminho: caminho, largura, altura, url: URL.createObjectURL(png) };
}
export const excluirTelaDoPop = (popId: string, telaId: string) => api(`/api/pops/${popId}/telas/${telaId}`, { method: 'DELETE' });
/** Telas marcadas em todas as gravações do POP, para escolher o print de um passo. */
export const listarTelasDasGravacoes = (popId: string) => api<TelaDaGravacao[]>(`/api/pops/${popId}/telas/das-gravacoes`);
/** Leva para o POP as telas de uma gravação que ainda não estão nele. */
export const adicionarTelasDaGravacao = (popId: string, gravacaoId: string) =>
  api<{ adicionadas: number }>(`/api/pops/${popId}/telas/da-gravacao`, { method: 'POST', body: JSON.stringify({ gravacao_id: gravacaoId }) });

/** Responsável pela criação do POP (decisão 175). `disponivel: false`: o recurso ainda não está ligado no banco. */
export type ResponsavelDoPop = { disponivel: boolean; responsavel: { id: string; nome: string } | null; atribuido_por: string | null; atribuido_em: string | null;
  /** POP publicado: quem criou e quando a criação foi concluída (a primeira publicação). */
  criacao: { por: string | null; em: string } | null;
  /** Quem abriu o POP no INCFlow. Sem responsável escolhido, é quem cria o POP (decisão 183). */
  criador?: { id: string; nome: string } | null;
  /** Quem valida o POP (decisão 177, opcional). `null`: o recurso ainda não está ligado no banco. */
  validacao: { validador: { id: string; nome: string } | null; atribuido_por: string | null; atribuido_em: string | null; validado_em: string | null; validado_versao: string | null;
    /** Quem está olhando pode validar agora: é a pessoa escolhida ou, sem ninguém escolhido, o papel dela permite (decisão 180). */
    pode_validar?: boolean } | null };
export const obterResponsavel = (id: string) => api<ResponsavelDoPop>(`/api/pops/${id}/responsavel`);
/** Escolhe o responsável (gestores e administradores); `null` tira a escolha. */
export const definirResponsavel = (id: string, pessoa: string | null) => api<ResponsavelDoPop>(`/api/pops/${id}/responsavel`, { method: 'PUT', body: JSON.stringify({ pessoa }) });
/** Escolhe quem valida o POP (gestores e administradores); `null` tira a escolha. */
export const definirValidador = (id: string, pessoa: string | null) => api<ResponsavelDoPop>(`/api/pops/${id}/validador`, { method: 'PUT', body: JSON.stringify({ pessoa }) });
/** A pessoa escolhida registra a validação do POP publicado. */
export const validarPop = (id: string) => api<ResponsavelDoPop>(`/api/pops/${id}/validador`, { method: 'POST' });
