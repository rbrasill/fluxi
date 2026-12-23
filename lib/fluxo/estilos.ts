// Estilos copiados da biblioteca nova, "Biblioteca de Processos" (templates/drawio/biblioteca-estilos.xml, decisão 62):
// fundos claros com borda colorida de 1,5, fonte Poppins e quatro cores com sentido (verde começa, vermelho
// termina, amarelo decide, azul conecta), mais o cinza-azulado das caixas de apoio.
import type { TipoNoDesenho } from './schema';

export const FONTE = 'fontFamily=Poppins;fontSource=https%3A%2F%2Ffonts.googleapis.com%2Fcss%3Ffamily%3DPoppins;';
const VERDE = 'fillColor=#E7F6EE;strokeColor=#1EA65A;fontColor=#178A4A;';
const VERMELHO = 'fillColor=#FDEDED;strokeColor=#E5484D;fontColor=#D3383E;';
const AZUL = 'fillColor=#E6F6FE;strokeColor=#12A3EB;fontColor=#0B86C6;';
const AMARELO = 'fillColor=#FFF8E3;strokeColor=#F2BE22;';
const NEUTRO = 'fillColor=#FFFFFF;strokeColor=#A9BCD0;fontColor=#7B8CA4;';

const EVENTO =
  'points=[[0.145,0.145,0],[0.5,0,0],[0.855,0.145,0],[1,0.5,0],[0.855,0.855,0],[0.5,1,0],[0.145,0.855,0],[0,0.5,0]];shape=mxgraph.bpmn.event;html=1;perimeter=ellipsePerimeter;outlineConnect=0;aspect=fixed;strokeWidth=1.5;fontSize=11;align=center;labelBackgroundColor=none;' + FONTE;
// "Início" e "Fim" escritos dentro do círculo.
const NO_MEIO = 'verticalLabelPosition=middle;labelPosition=center;verticalAlign=middle;';
// Texto abaixo do evento, mais largo que o círculo.
const ABAIXO = 'verticalLabelPosition=bottom;verticalAlign=top;labelWidth=150;whiteSpace=wrap;';
// O losango não leva texto: a pergunta é um elemento à parte (ESTILO_PERGUNTA, decisão 258), para as quatro pontas
// ficarem livres para as setas.
const GATEWAY =
  'points=[[0.25,0.25,0],[0.5,0,0],[0.75,0.25,0],[1,0.5,0],[0.75,0.75,0],[0.5,1,0],[0.25,0.75,0],[0,0.5,0]];shape=mxgraph.bpmn.gateway2;html=1;perimeter=rhombusPerimeter;outlineConnect=0;aspect=fixed;strokeWidth=1.5;labelBackgroundColor=none;' +
  AMARELO + 'fontColor=#B88A00;fontSize=11;' + FONTE;
// O gateway exclusivo com o "X": só um caminho é seguido, entre várias alternativas.
export const ESTILO_GATEWAY_X = GATEWAY + 'outline=none;symbol=none;gwType=exclusive;';
// A legenda dos gateways menos conhecidos: um texto curto, pequeno e cinza ao lado do losango, no estilo das
// legendas da folha da biblioteca, para quem lê o fluxograma saber o que o símbolo quer dizer.
export const ESTILO_LEGENDA = 'text;html=1;whiteSpace=wrap;rounded=0;strokeColor=none;fillColor=none;fontColor=#7B8CA4;fontSize=10;spacing=0;' + FONTE;
export const LEGENDA_DO_GATEWAY = { alternativas: 'Apenas um caminho é seguido', evento: 'Vale o evento que ocorrer primeiro', paralelo: 'Todos os caminhos são seguidos simultaneamente', juncao: 'Continua quando todos os caminhos terminarem' };
// A pergunta do gateway: a "Condição do gateway" da biblioteca, um texto solto ao lado do losango.
export const ESTILO_PERGUNTA = 'text;html=1;whiteSpace=wrap;rounded=0;strokeColor=none;fillColor=none;fontColor=#1F1D5C;fontSize=12;fontStyle=1;spacing=0;' + FONTE;

export const ESTILO_NO: Record<TipoNoDesenho, { estilo: string; w: number; h: number }> = {
  inicio: { estilo: EVENTO + VERDE + NO_MEIO + 'outline=standard;symbol=general;', w: 60, h: 60 },
  inicio_mensagem: { estilo: EVENTO + VERDE + ABAIXO + 'outline=standard;symbol=message;', w: 60, h: 60 },
  inicio_condicional: { estilo: EVENTO + VERDE + ABAIXO + 'outline=standard;symbol=conditional;', w: 60, h: 60 },
  inicio_paralelo: { estilo: EVENTO + VERDE + ABAIXO + 'outline=standard;symbol=parallelMultiple;', w: 60, h: 60 },
  fim: { estilo: EVENTO + VERMELHO + NO_MEIO + 'outline=end;symbol=general;', w: 60, h: 60 },
  link_entrada: { estilo: EVENTO + AZUL + ABAIXO + 'outline=catching;symbol=link;', w: 60, h: 60 },
  link_saida: { estilo: EVENTO + AZUL + ABAIXO + 'outline=throwing;symbol=link;', w: 60, h: 60 },
  // A tarefa é a "Caixa de texto" da biblioteca, com menos margem para o texto caber em 160 × 60.
  tarefa: { estilo: 'rounded=1;absoluteArcSize=1;arcSize=12;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#A9BCD0;strokeWidth=1.5;fontColor=#52637A;fontSize=12;spacing=6;' + FONTE, w: 160, h: 60 },
  // O losango simples é a decisão de sim ou não. A escolha entre alternativas (Pix, boleto…) usa o do "X"
  // (ESTILO_GATEWAY_X), e a espera pelo primeiro evento, o do pentágono no círculo duplo (decisão 258).
  gateway_exclusivo: { estilo: GATEWAY + 'outline=none;symbol=none;', w: 60, h: 60 },
  gateway_paralelo: { estilo: GATEWAY + 'outline=none;symbol=none;gwType=parallel;', w: 60, h: 60 },
  gateway_inclusivo: { estilo: GATEWAY + 'outline=end;symbol=general;', w: 60, h: 60 },
  gateway_evento: { estilo: GATEWAY + 'outline=catching;symbol=multiple;', w: 60, h: 60 },
  // Eventos intermediários, só no fluxograma importado de outra ferramenta (decisão 222), no azul do que conecta.
  evento_tempo: { estilo: EVENTO + AZUL + ABAIXO + 'outline=catching;symbol=timer;', w: 60, h: 60 },
  evento_mensagem: { estilo: EVENTO + AZUL + ABAIXO + 'outline=catching;symbol=message;', w: 60, h: 60 },
  evento_mensagem_envio: { estilo: EVENTO + AZUL + ABAIXO + 'outline=throwing;symbol=message;', w: 60, h: 60 },
  evento_intermediario: { estilo: EVENTO + AZUL + ABAIXO + 'outline=catching;symbol=general;', w: 60, h: 60 },
};

// Texto do gatilho (início) ou do resultado (fim), embaixo do círculo que mostra "Início"/"Fim" ("Label de texto"),
// na cor do próprio evento.
export const ESTILO_TEXTO_EVENTO = 'text;html=1;whiteSpace=wrap;strokeColor=none;fillColor=none;align=center;verticalAlign=top;fontSize=11;' + FONTE;
export const COR_TEXTO_EVENTO: Partial<Record<TipoNoDesenho, string>> = { inicio: '#178A4A', fim: '#D3383E' };

// Raia de cantos arredondados, sem cabeçalho, com a etiqueta azul da área no canto, como na biblioteca.
export const ESTILO_RAIA =
  'swimlane;html=1;startSize=0;fontStyle=0;collapsible=0;horizontal=0;swimlaneLine=1;swimlaneFillColor=none;rounded=1;arcSize=12;absoluteArcSize=1;strokeWidth=1.5;strokeColor=#A9BCD0;whiteSpace=wrap;fontColor=#1F1D5C;fontSize=13;' + FONTE;
export const ESTILO_RAIA_NOME =
  'rounded=1;arcSize=50;whiteSpace=wrap;html=1;part=1;cloneable=1;fillColor=#12A3EB;strokeColor=none;fontColor=#FFFFFF;fontSize=13;fontStyle=1;' + FONTE;

// Seta principal (azul) e secundária (cinza), esta para os retornos: bolinha na saída, ponta cheia na chegada.
const SETA =
  'edgeStyle=orthogonalEdgeStyle;rounded=1;curved=0;html=1;strokeWidth=1.5;startArrow=oval;startFill=1;startSize=6;endArrow=block;endFill=1;endSize=5;jettySize=auto;orthogonalLoop=1;fontColor=#52637A;fontSize=11;labelBackgroundColor=#FFFFFF;' + FONTE;
export const ESTILO_SETA = SETA + 'strokeColor=#12A3EB;';
export const ESTILO_SETA_SECUNDARIA = SETA + 'strokeColor=#A9BCD0;';
// Mensagem entre pools (só no fluxograma importado): tracejada, bolinha e ponta vazadas.
export const ESTILO_MENSAGEM =
  'edgeStyle=orthogonalEdgeStyle;rounded=1;curved=0;html=1;strokeWidth=1.5;dashed=1;dashPattern=8 4;startArrow=oval;startFill=0;startSize=6;endArrow=block;endFill=0;endSize=6;jettySize=auto;orthogonalLoop=1;strokeColor=#7B8CA4;fontColor=#52637A;fontSize=11;labelBackgroundColor=#FFFFFF;' + FONTE;

// "Caminho Sim/Não" e "Evento ocorrido" (as saídas do gateway baseado em evento); outras condições vão como texto.
const INDICADOR = 'rounded=1;absoluteArcSize=1;arcSize=8;whiteSpace=wrap;html=1;strokeWidth=1.5;fontSize=11;fontStyle=1;align=center;verticalAlign=middle;spacing=0;' + FONTE;
export const ESTILO_INDICADOR: Record<string, string> = { sim: INDICADOR + VERDE, não: INDICADOR + VERMELHO, nao: INDICADOR + VERMELHO };
export const ESTILO_EVENTO_OCORRIDO = [INDICADOR + AZUL, INDICADOR + AMARELO + 'fontColor=#B88A00;', INDICADOR + NEUTRO];
export const ESTILO_ROTULO =
  'text;html=1;whiteSpace=wrap;align=left;verticalAlign=middle;fontStyle=1;fontColor=#52637A;fontSize=11;labelBackgroundColor=#FFFFFF;spacing=0;' + FONTE;

// Anotações: a nota é a "Caixa de texto"; o alerta, a caixa amarela com o triângulo de atenção.
export const ESTILO_NOTA = 'rounded=1;absoluteArcSize=1;arcSize=12;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#A9BCD0;strokeWidth=1.5;fontColor=#52637A;fontSize=11;align=left;spacingLeft=8;spacingRight=6;' + FONTE;
export const ESTILO_ALERTA = 'rounded=1;absoluteArcSize=1;arcSize=8;whiteSpace=wrap;html=1;fillColor=#FFF8E3;strokeColor=#F2BE22;strokeWidth=1.5;fontColor=#7A5C00;fontSize=11;align=left;verticalAlign=middle;spacingLeft=30;spacingRight=6;spacing=0;' + FONTE;
export const ESTILO_ALERTA_ICONE =
  'shape=image;aspect=fixed;imageAspect=0;verticalLabelPosition=bottom;verticalAlign=top;part=1;connectable=0;image=data:image/svg+xml,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHBhdGggZD0iTTEyIDMuNSBMMjEuNSAyMCBIMi41IFoiIGZpbGw9IiNGRkYxQzIiIHN0cm9rZT0iI0UwQTgwMCIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTEyIDkuNSBWMTQiIHN0cm9rZT0iI0I4OEEwMCIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48Y2lyY2xlIGN4PSIxMiIgY3k9IjE3IiByPSIxLjIiIGZpbGw9IiNCODhBMDAiLz48L3N2Zz4=;';
export const ESTILO_LIGACAO_NOTA = 'endArrow=none;dashed=1;html=1;strokeColor=#A9BCD0;strokeWidth=1.5;';

// ── Os dois visuais do desenho automático (decisão 223) ────────────────────────────────────────────────────────
// O organizador desenha com a biblioteca do INCFlow (tudo acima) ou, quando a pessoa escolhe não usá-la, com as
// formas BPMN padrão do draw.io: preto no branco, sem as cores e a fonte do INCFlow, para a organização aplicar a
// identidade dela no editor. A posição de tudo é a mesma nos dois.
export type Visual = {
  ESTILO_NO: typeof ESTILO_NO;
  /** A palavra escrita dentro do círculo (só no INCFlow: "Início" e "Fim"); o texto do evento vai embaixo. */
  CIRCULO: Partial<Record<TipoNoDesenho, string>>;
  ESTILO_TEXTO_EVENTO: string;
  COR_TEXTO_EVENTO: Partial<Record<TipoNoDesenho, string>>;
  COR_TEXTO_PADRAO: string;
  ESTILO_RAIA: string;
  ESTILO_RAIA_NOME: string;
  ESTILO_SETA: string;
  ESTILO_SETA_SECUNDARIA: string;
  ESTILO_MENSAGEM: string;
  ESTILO_INDICADOR: Record<string, string>;
  ESTILO_EVENTO_OCORRIDO: string[];
  ESTILO_ROTULO: string;
  /** O losango com o "X", da escolha entre alternativas (o simples, de sim ou não, é o `gateway_exclusivo` de ESTILO_NO). */
  ESTILO_GATEWAY_X: string;
  ESTILO_PERGUNTA: string;
  ESTILO_LEGENDA: string;
  ESTILO_NOTA: string;
  ESTILO_ALERTA: string;
  ESTILO_ALERTA_ICONE: string;
  ESTILO_LIGACAO_NOTA: string;
};

const PB = 'fillColor=#FFFFFF;strokeColor=#000000;fontColor=#000000;';
const EVENTO_PB =
  'points=[[0.145,0.145,0],[0.5,0,0],[0.855,0.145,0],[1,0.5,0],[0.855,0.855,0],[0.5,1,0],[0.145,0.855,0],[0,0.5,0]];shape=mxgraph.bpmn.event;html=1;perimeter=ellipsePerimeter;outlineConnect=0;aspect=fixed;fontSize=11;align=center;labelBackgroundColor=none;' + PB + ABAIXO;
const GATEWAY_PB =
  'points=[[0.25,0.25,0],[0.5,0,0],[0.75,0.25,0],[1,0.5,0],[0.75,0.75,0],[0.5,1,0],[0.25,0.75,0],[0,0.5,0]];shape=mxgraph.bpmn.gateway2;html=1;perimeter=rhombusPerimeter;outlineConnect=0;aspect=fixed;labelBackgroundColor=none;' +
  PB + 'fontSize=11;';
const SETA_PB = 'edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;endArrow=blockThin;endFill=1;jettySize=auto;orthogonalLoop=1;strokeColor=#000000;fontColor=#000000;fontSize=11;labelBackgroundColor=#FFFFFF;';
const TEXTO_PB = 'text;html=1;whiteSpace=wrap;align=center;verticalAlign=middle;fontColor=#000000;fontSize=11;labelBackgroundColor=#FFFFFF;spacing=0;';
const CAIXA_PB = 'rounded=0;whiteSpace=wrap;html=1;fontSize=11;align=left;spacingLeft=8;spacingRight=6;' + PB;

const VISUAL_INC: Visual = {
  ESTILO_NO, CIRCULO: { inicio: 'Início', fim: 'Fim' }, ESTILO_TEXTO_EVENTO, COR_TEXTO_EVENTO, COR_TEXTO_PADRAO: '#52637A', ESTILO_RAIA, ESTILO_RAIA_NOME,
  ESTILO_SETA, ESTILO_SETA_SECUNDARIA, ESTILO_MENSAGEM, ESTILO_INDICADOR, ESTILO_EVENTO_OCORRIDO, ESTILO_ROTULO, ESTILO_GATEWAY_X, ESTILO_PERGUNTA, ESTILO_LEGENDA, ESTILO_NOTA, ESTILO_ALERTA, ESTILO_ALERTA_ICONE, ESTILO_LIGACAO_NOTA,
};
const VISUAL_PADRAO: Visual = {
  ESTILO_NO: {
    inicio: { estilo: EVENTO_PB + 'outline=standard;symbol=general;', w: 60, h: 60 },
    inicio_mensagem: { estilo: EVENTO_PB + 'outline=standard;symbol=message;', w: 60, h: 60 },
    inicio_condicional: { estilo: EVENTO_PB + 'outline=standard;symbol=conditional;', w: 60, h: 60 },
    inicio_paralelo: { estilo: EVENTO_PB + 'outline=standard;symbol=parallelMultiple;', w: 60, h: 60 },
    fim: { estilo: EVENTO_PB + 'outline=end;symbol=general;', w: 60, h: 60 },
    link_entrada: { estilo: EVENTO_PB + 'outline=catching;symbol=link;', w: 60, h: 60 },
    link_saida: { estilo: EVENTO_PB + 'outline=throwing;symbol=link;', w: 60, h: 60 },
    tarefa: { estilo: 'rounded=1;absoluteArcSize=1;arcSize=12;whiteSpace=wrap;html=1;fontSize=12;spacing=6;' + PB, w: 160, h: 60 },
    gateway_exclusivo: { estilo: GATEWAY_PB + 'outline=none;symbol=none;gwType=exclusive;', w: 60, h: 60 },
    gateway_paralelo: { estilo: GATEWAY_PB + 'outline=none;symbol=none;gwType=parallel;', w: 60, h: 60 },
    gateway_inclusivo: { estilo: GATEWAY_PB + 'outline=end;symbol=general;', w: 60, h: 60 },
    gateway_evento: { estilo: GATEWAY_PB + 'outline=catching;symbol=multiple;', w: 60, h: 60 },
    evento_tempo: { estilo: EVENTO_PB + 'outline=catching;symbol=timer;', w: 60, h: 60 },
    evento_mensagem: { estilo: EVENTO_PB + 'outline=catching;symbol=message;', w: 60, h: 60 },
    evento_mensagem_envio: { estilo: EVENTO_PB + 'outline=throwing;symbol=message;', w: 60, h: 60 },
    evento_intermediario: { estilo: EVENTO_PB + 'outline=catching;symbol=general;', w: 60, h: 60 },
  },
  CIRCULO: {},
  ESTILO_TEXTO_EVENTO: 'text;html=1;whiteSpace=wrap;strokeColor=none;fillColor=none;align=center;verticalAlign=top;fontSize=11;',
  COR_TEXTO_EVENTO: {},
  COR_TEXTO_PADRAO: '#000000',
  ESTILO_RAIA: 'swimlane;html=1;startSize=0;fontStyle=0;collapsible=0;horizontal=0;swimlaneLine=1;swimlaneFillColor=none;rounded=0;strokeColor=#000000;whiteSpace=wrap;fontColor=#000000;fontSize=13;',
  ESTILO_RAIA_NOME: 'text;html=1;whiteSpace=wrap;part=1;cloneable=1;fillColor=none;strokeColor=none;fontColor=#000000;fontSize=13;fontStyle=1;align=left;verticalAlign=middle;',
  ESTILO_SETA: SETA_PB,
  ESTILO_SETA_SECUNDARIA: SETA_PB,
  ESTILO_MENSAGEM: 'edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;dashed=1;dashPattern=8 4;startArrow=oval;startFill=0;startSize=6;endArrow=blockThin;endFill=0;endSize=6;jettySize=auto;orthogonalLoop=1;strokeColor=#000000;fontColor=#000000;fontSize=11;labelBackgroundColor=#FFFFFF;',
  ESTILO_INDICADOR: { sim: TEXTO_PB, não: TEXTO_PB, nao: TEXTO_PB },
  ESTILO_EVENTO_OCORRIDO: [TEXTO_PB],
  ESTILO_ROTULO: TEXTO_PB.replace('align=center', 'align=left'),
  // Nas formas padrão do draw.io, o gateway exclusivo leva sempre o "X" (como antes).
  ESTILO_GATEWAY_X: GATEWAY_PB + 'outline=none;symbol=none;gwType=exclusive;',
  ESTILO_PERGUNTA: 'text;html=1;whiteSpace=wrap;rounded=0;strokeColor=none;fillColor=none;fontColor=#000000;fontSize=12;spacing=0;',
  ESTILO_LEGENDA: 'text;html=1;whiteSpace=wrap;rounded=0;strokeColor=none;fillColor=none;fontColor=#808080;fontSize=10;spacing=0;',
  ESTILO_NOTA: CAIXA_PB,
  ESTILO_ALERTA: CAIXA_PB.replace('spacingLeft=8', 'spacingLeft=30') + 'verticalAlign=middle;',
  ESTILO_ALERTA_ICONE,
  ESTILO_LIGACAO_NOTA: 'endArrow=none;dashed=1;dashPattern=1 4;html=1;strokeColor=#000000;',
};
export const VISUAIS: Record<'inc' | 'nenhuma', Visual> = { inc: VISUAL_INC, nenhuma: VISUAL_PADRAO };
