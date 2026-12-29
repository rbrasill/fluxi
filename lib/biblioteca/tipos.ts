// O que a Biblioteca (decisão 323) recebe do servidor: só o que está publicado e a pessoa pode consultar.
// Só tipos: este arquivo não importa nada em tempo de execução.
import type { ArquivoPublico } from '@/lib/anexos';
import type { IconeDoProcesso } from '@/lib/icones';
import type { ConteudoPop } from '@/lib/pop/schema';
import type { EtapaPublica } from '@/lib/processo/etapas';
import type { ReferenciaPublica } from '@/lib/publico';

// --- Catálogo ---

export type Ref = { id: string; nome: string };
export type AreaDaBiblioteca = { id: string; nome: string; descricao: string; icone: IconeDoProcesso | null };
// `codigo` é o de hoje; `codigo_publicado`, o que ficou na versão publicada, só quando é outro (a busca aceita os dois).
export type ProcessoNoCatalogo = { id: string; codigo: string; codigo_publicado?: string | null; nome: string; area_id: string; publicado: boolean; resumo: string; versao: string | null; publicado_em: string | null; pops: number };
export type PopNoCatalogo = { id: string; codigo: string; codigo_publicado?: string | null; identificacao: string; nome: string; processo_id: string; area_id: string; resumo: string; versao: string; publicado_em: string };
export type Catalogo = { organizacoes: Ref[]; organizacao: Ref | null; areas: AreaDaBiblioteca[]; processos: ProcessoNoCatalogo[]; pops: PopNoCatalogo[] };
export type ItemDoCatalogo = ({ tipo: 'processo' } & ProcessoNoCatalogo) | ({ tipo: 'pop' } & PopNoCatalogo);

// --- Processo ---

export type Vizinho = Ref & { area: string };
export type ProcessoDaBiblioteca = {
  id: string; nome: string; codigo: string; publicado: boolean; organizacao: Ref; area: Ref;
  descricao: string; versao: string | null; publicado_em: string | null;
  etapas: EtapaPublica[]; tem_fluxograma: boolean; pops: PopNoCatalogo[];
  anteriores: Vizinho[]; posteriores: Vizinho[];
  referencias: Record<string, ReferenciaPublica>; pode_editar: boolean;
};

// --- POP ---

export type PopDaBiblioteca = {
  id: string; nome: string; codigo: string; identificacao: string; versao: string; publicado_em: string;
  organizacao: Ref; area: Ref; processo: Ref & { publicado: boolean };
  conteudo: ConteudoPop; imagens: Record<string, string>; arquivos: ArquivoPublico[];
  outros: PopNoCatalogo[]; referencias: Record<string, ReferenciaPublica>; pode_editar: boolean;
};

// --- Índice da busca ---

/** Um trecho buscável de um documento. `ancora` vazia: o topo dele. `executor`: o texto é quem executa a etapa ou atividade do rótulo. */
export type ParteDoIndice = { ancora: string; rotulo: string; texto: string; executor?: true };
/**
 * `documentos` usa a chave de `chaveDoDocumento` (lib/biblioteca/indice.ts). `assinatura` é a do catálogo de que o
 * servidor montou o índice (`assinaturaDoCatalogo`): a tela compara com a do catálogo dela.
 */
export type Indice = { organizacao: string | null; assinatura: string; documentos: Record<string, ParteDoIndice[]> };
