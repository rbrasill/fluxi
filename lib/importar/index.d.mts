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
};
/** Converte um .bpm do Bizagi, um .bpmn (BPMN 2.0 com desenho) ou um .xpdl. Lança Error com mensagem para o usuário. */
export declare function importar(bytes: ArrayBuffer | Uint8Array, nomeDoArquivo?: string): Promise<Importado>;
