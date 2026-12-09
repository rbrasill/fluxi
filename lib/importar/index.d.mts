export declare const LIMITES: { bytes: number; descompactado: number; diagramas: number; elementos: number };
export type Importado = {
  /** O arquivo .drawio (mxfile), uma página por diagrama. */
  xml: string;
  paginas: number;
  formas: number;
  setas: number;
  /** O nome do desenho no arquivo de origem ('' quando não há). */
  nome: string;
  /** O que não veio igual ao original, em português, para mostrar ao usuário. */
  avisos: string[];
  /** De onde o arquivo veio, para mostrar ao usuário: a ferramenta e o tipo ("Microsoft Visio (.vsdx)"). */
  origem: string;
  ferramenta: 'bizagi' | 'bpmn' | 'xpdl' | 'visio';
};
/** Converte um .bpm do Bizagi, um .bpmn (BPMN 2.0), um .xpdl ou um arquivo do Visio (.vsdx, .vsd, .vdx). Lança Error com mensagem para o usuário. */
export type Opcoes = {
  /** O organizador automático (gerarXml): desenha o BPMN que chega sem desenho. Sem ele, esse arquivo é recusado. */
  organizar?: (fluxo: import('../fluxo/schema').FluxoDesenho) => string;
  /** Entrega o arquivo do Visio (endereço data:) ao importador do draw.io e devolve o .drawio. Sem ele, o Visio é recusado. */
  desenharVisio?: (dados: string) => Promise<string>;
};
export declare function importar(bytes: ArrayBuffer | Uint8Array, nomeDoArquivo?: string, opcoes?: Opcoes): Promise<Importado>;
