// A descrição e as etapas do processo em PDF (decisões 299 e 300), com o desenho validado pelo Rafael: a textura no topo, o
// número num círculo branco, o título da etapa num cartão, quem executa e onde acontece em azul, cada um com o ícone (decisão 308), e a linha de pontos que desce de
// uma etapa à outra, de onde saem as atividades. Mesmo motor do POP (pdfmake), com a fonte da plataforma.
//
// O pdfmake não tem sombra, linha de pontos redondos nem curva. Por isso o texto é montado normalmente e o resto (sombras,
// cartões, círculos e a linha) é desenhado no fundo da página, nas posições medidas. O documento é montado mais de uma vez:
//  1. numa página sem fim, para medir a altura do topo e de cada etapa e atividade;
//  2. em A4, com as quebras de página já escolhidas, para saber onde cada parte ficou de verdade;
//  3. em A4 de novo, agora com o fundo desenhado nessas posições.
// As quebras são escolhidas aqui: a etapa curta não se separa da primeira atividade, e nenhuma parte fica dividida entre páginas.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pdfmake from 'pdfmake';
import { textoRicoPdf } from '@/lib/pop/pdf';
import { textoPuro } from '@/lib/pop/texto-rico';
import { ErroApi } from '@/lib/server/http';
import { equipeDaAtividade, ondeDaAtividade, type EtapaPublica } from './etapas';

export type DadosDoPdf = {
  nome: string; descricao: string; etapas: EtapaPublica[];
  onde: { organizacao: string | null; area: string | null };
};
type Bloco = Record<string, unknown>;
type Passo = { nome: string; equipe: string; texto: string; onde?: string };
type Posicao = { pg: number; y: number };
/** Uma etapa ou uma atividade, com a altura medida e, depois, o lugar em que ficou. */
type Parte = { etapa: number; sub: boolean; /** O número da atividade ("9.2"); vazio na etapa. */ numero: string; passo: Passo; altura: number; pg: number; y: number; cartao: number; fim: number; inteira: boolean };

const TINTA = '#12263F', SUAVE = '#4A5A70', TITULO = '#1F2B47', MARINHO = '#0A1172', AZUL = '#4468B0', BRANCO = '#ffffff';
const PONTO = '#C6C8DA', ARO = '#A9ADC9', SOMBRA = '#0A0D12', CONTORNO = '#F0F1F4';
// O cartão do título (decisão 309): o tom que o Rafael escolheu, com a textura do cabeçalho do meio para a direita. A imagem
// `titulo.png` tem esse mesmo tom no fundo, então não aparece emenda entre ela e o cartão. O cabeçalho (`topo.jpg`) é #F9F8F6.
const FUNDO_DO_TITULO = '#FAFAF7';
const A4 = { largura: 595.28, altura: 841.89 };
const MARGEM = 46, TOPO = 42, BAIXO = 44;
const FIM_UTIL = A4.altura - BAIXO;
const DIAMETRO = 32, RAIO = DIAMETRO / 2;
const EIXO = MARGEM + RAIO; // o centro do número, por onde desce a linha
const CARTAO = MARGEM + DIAMETRO + 12, LARGURA_DO_CARTAO = A4.largura - MARGEM - CARTAO, RESPIRO = 14, CANTO = 9;
const TEXTO = CARTAO + RESPIRO, RECUO = 14; // onde começa o texto da etapa e quanto a atividade entra
const ESPACO = { etapa: 18, sub: 9 }; // o espaço antes de cada parte
const ALTURA_MAX_DO_TOPO = 430; // descrição maior que isso continua abaixo da textura, no fundo branco
const ALTURA_COM_A_PRIMEIRA = (FIM_UTIL - TOPO) / 3; // até aqui, a etapa só fica na página se a primeira atividade couber junto
const PAGINA_SEM_FIM = 200000;

// A linha: pontos redondos, um a cada PASSO; o galho da atividade sai de um deles e termina num círculo vazio.
const PASSO = 5.2, RAIO_DO_PONTO = 1.25, CURVA = 11, RAIO_DO_ARO = 3.1, ALTURA_DO_GALHO = 8;

// A sombra do cartão e do círculo é a "shadow-medium" (0 4px 6px -1px e 0 2px 4px -2px, a 10%). Como o PDF não tem sombra,
// cada uma das duas é feita de 25 formas quase transparentes, empilhadas: os tamanhos seguem a curva do desfoque, e a
// transparência é a menor que todo leitor de PDF mostra (assim a sombra não muda de um programa para outro).
const DESFOQUE = [
  { desce: 3, encolhe: 0.75, passos: [4.621, 3.498, 2.883, 2.431, 2.06, 1.737, 1.448, 1.18, 0.928, 0.687, 0.454, 0.226] },
  { desce: 1.5, encolhe: 1.5, passos: [3.081, 2.332, 1.922, 1.62, 1.373, 1.158, 0.965, 0.787, 0.619, 0.458, 0.303, 0.151] },
];
const CAMADAS = DESFOQUE.flatMap(({ desce, encolhe, passos }) => [...passos, 0, ...passos.map((v) => -v)].map((v) => ({ sobra: v - encolhe, desce })));
const OPACIDADE_DA_CAMADA = 1.01 / 255;

let pronto: Promise<{ logo: string; topo: string; titulo: string }> | null = null;
function preparar() {
  pronto ??= (async () => {
    const raiz = path.join(process.cwd(), 'templates');
    const fontes = ['Regular', 'SemiBold', 'Bold', 'Italic'].map((x) => `PlusJakartaSans-${x}.ttf`);
    const roboto = ['Roboto-Regular.ttf', 'Roboto-Bold.ttf', 'Roboto-Italic.ttf', 'Roboto-BoldItalic.ttf'];
    await Promise.all([
      ...fontes.map(async (a) => pdfmake.virtualfs.writeFileSync(a, await readFile(path.join(raiz, 'processo/fontes', a)))),
      ...roboto.map(async (a) => pdfmake.virtualfs.writeFileSync(a, await readFile(path.join(raiz, 'pop/fontes', a)))),
    ]);
    // Não há arquivo de negrito itálico: esse texto sai em negrito.
    pdfmake.addFonts({
      Jakarta: { normal: fontes[0], bold: fontes[2], italics: fontes[3], bolditalics: fontes[2] },
      JakartaMedia: { normal: fontes[1], bold: fontes[2], italics: fontes[3], bolditalics: fontes[2] },
      Roboto: { normal: roboto[0], bold: roboto[1], italics: roboto[2], bolditalics: roboto[3] },
    });
    pdfmake.setLocalAccessPolicy(() => false);
    pdfmake.setUrlAccessPolicy(() => false);
    const [logo, topo, titulo] = await Promise.all([readFile(path.join(raiz, 'pop/imagens/logo.png')), readFile(path.join(raiz, 'processo/imagens/topo.jpg')), readFile(path.join(raiz, 'processo/imagens/titulo.png'))]);
    return { logo: `data:image/png;base64,${logo.toString('base64')}`, topo: `data:image/jpeg;base64,${topo.toString('base64')}`, titulo: `data:image/png;base64,${titulo.toString('base64')}` };
  })().catch((e) => { pronto = null; throw e; }); // uma leitura que falhou não fica guardada
  return pronto;
}

// A fonte da plataforma não tem todos os símbolos: o que falta sai em Roboto, e o que nenhuma das duas tem (o emoji, por
// exemplo) some, porque sairia como um quadrado. As listas abaixo são o que cada fonte tem de verdade, lidas dos arquivos
// em `templates/` com o fontkit (o que existe nos quatro estilos de cada uma). Se uma fonte for trocada, refaça as listas.
const NA_JAKARTA = '\\u0020-\\u007e\\u00a0-\\u00ac\\u00ae-\\u00ff\\u0102\\u0131\\u0152\\u0153\\u02c6\\u02da\\u02dc\\u2013\\u2014\\u2018-\\u201a\\u201c-\\u201e\\u2022\\u2026\\u2032\\u2033\\u2039\\u203a\\u2044\\u20ac\\u2122\\u2191\\u2193\\u2212\\u2215';
const SO_NO_ROBOTO = '\\u0100\\u0101\\u0103-\\u0130\\u0132-\\u0151\\u0154-\\u017f\\u018f\\u0192\\u01a0\\u01a1\\u01af\\u01b0\\u01f0\\u01fa-\\u01ff\\u0218-\\u021b\\u0237\\u0259\\u02bc\\u02c7\\u02c9\\u02d8\\u02d9\\u02db\\u02dd\\u02f3\\u0384-\\u038a\\u038c\\u038e-\\u03a1\\u03a3-\\u03ce\\u03d1\\u03d2\\u03d6\\u0400-\\u0486\\u0488-\\u0513\\u1e00\\u1e01\\u1e3e\\u1e3f\\u1e80-\\u1e85\\u1e9e\\u1ea0-\\u1ef9\\u1f4d\\u2010\\u2011\\u2015\\u2017\\u201b\\u2020\\u2021\\u2025\\u2027\\u2030\\u203c\\u2070\\u2074-\\u208e\\u20a3\\u20a4\\u20a6-\\u20ab\\u20b1\\u20b9\\u20ba\\u20bc\\u20bd\\u2105\\u2113\\u2116\\u2126\\u212e\\u215b-\\u215e\\u2202\\u2206\\u220f\\u2211\\u221a\\u221e\\u222b\\u2248\\u2260\\u2264\\u2265\\u25a0\\u25ca\\u25cb\\u25cf\\ufb01-\\ufb04';
const FORA_DA_JAKARTA = new RegExp(`[^\\s${NA_JAKARTA}]+`, 'gu');
const FORA_DAS_DUAS = new RegExp(`[^\\s${NA_JAKARTA}${SO_NO_ROBOTO}]`, 'gu');
const EMOJI = /(?![\d#*©®™])\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]*|[\u{1F1E6}-\u{1F1FF}\uFE0F\u200D\u20E3]/gu;
/**
 * O texto pronto para o PDF: setas viram ">" e "<", o que vem de texto colado (espaços diferentes, hífen invisível) vira
 * texto comum, e o emoji e qualquer outro sinal que nenhuma das duas fontes tem saem, sem deixar dois espaços no lugar.
 */
const semEmoji = (t: string) => t.normalize('NFC')
  .replace(/[→➔➜⇒⟶⇨►▶]/g, '>').replace(/[←⇐◄◀]/g, '<')
  .replace(EMOJI, '')
  .replace(/[\u00ad\u200b-\u200f\u2060\ufeff\ufe0e\ufe0f]/g, '')
  .replace(/[\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
  .replace(/[\u2028\u2029]/g, '\n')
  .replace(FORA_DAS_DUAS, '')
  .replace(/ {2,}/g, ' ');
function comGlifos(t: string): string | Bloco[] {
  const limpo = semEmoji(t);
  const partes: Bloco[] = [];
  let fim = 0;
  for (const m of limpo.matchAll(FORA_DA_JAKARTA)) {
    if (m.index > fim) partes.push({ text: limpo.slice(fim, m.index) });
    partes.push({ text: m[0], font: 'Roboto' }); // o que sobrou fora da fonte da plataforma, o Roboto tem
    fim = m.index + m[0].length;
  }
  if (!partes.length) return limpo;
  if (fim < limpo.length) partes.push({ text: limpo.slice(fim) });
  return partes;
}
/**
 * O mesmo em todo texto de um bloco já montado (a descrição, que tem formatação, listas e tabelas; as referências saem
 * sem link). Dois cuidados com o que vem do texto rico do POP:
 *  - um trecho formatado (negrito, cor) dentro de um parágrafo: os pedaços em outra fonte viram trechos vizinhos, cada um
 *    com a formatação do trecho, porque o pdfmake não repassa a formatação para uma lista dentro de outra;
 *  - tabela: a linha pode continuar na página seguinte (uma linha mais alta que a página sumiria inteira) e, com muitas
 *    colunas, a letra diminui para a tabela caber na largura.
 */
function ajustarGlifos<T>(no: T): T {
  if (Array.isArray(no)) return no.map(ajustarGlifos) as T;
  if (!no || typeof no !== 'object') return no;
  const trechos = (t: unknown): unknown[] => {
    const g = typeof t === 'string' ? comGlifos(t) : t && typeof t === 'object' && typeof (t as Bloco).text === 'string' ? comGlifos((t as Bloco).text as string) : null;
    if (g === null) return [ajustarGlifos(t)];
    if (typeof t === 'string') return Array.isArray(g) ? g : [g];
    return Array.isArray(g) ? g.map((parte) => ({ ...(t as Bloco), ...parte })) : [{ ...(t as Bloco), text: g }];
  };
  const novo = Object.fromEntries(Object.entries(no).map(([k, v]) => {
    if (k === 'text' && typeof v === 'string') return [k, comGlifos(v)];
    if (k === 'text' && Array.isArray(v)) return [k, v.flatMap(trechos)];
    if (k === 'table' && v && typeof v === 'object') return [k, { ...ajustarGlifos(v as Bloco), dontBreakRows: false }];
    return [k, typeof v === 'object' ? ajustarGlifos(v) : v];
  })) as Bloco;
  const colunas = ((novo.table as { widths?: unknown[] } | undefined)?.widths ?? []).length;
  if (colunas > 4) Object.assign(novo, { fontSize: Math.max(6.5, 46 / colunas), ...(colunas > 7 ? { wordBreak: 'break-all' } : {}) });
  return novo as T;
}

const PESSOA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${AZUL}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7.5" r="4.3"/><path d="M4 21.5v-1.2c0-3.6 3-5.8 8-5.8s8 2.2 8 5.8v1.2z"/></svg>`;

const forte = (t: string, tamanho: number, margem: number[]): Bloco => ({ text: comGlifos(t), font: 'Jakarta', bold: true, fontSize: tamanho, color: TITULO, lineHeight: 1.12, margin: margem });
const LOCAL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${AZUL}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/></svg>`;
const emAzul = (svg: string, t: string, largura: 'auto' | '*'): Bloco[] => [{ svg, width: 12 }, { text: comGlifos(t), font: 'JakartaMedia', fontSize: 10.5, color: AZUL, width: largura, margin: [0, -0.4, 0, 0] }];
/**
 * Quem executa e onde acontece (decisão 308), cada um com o ícone. Ficam na mesma linha; quando os dois juntos são
 * compridos demais para isso, um vai embaixo do outro, para nenhum ficar espremido numa coluna estreita.
 */
function quem(q: string, o: string | undefined, baixo: number): Bloco[] {
  if (!q && !o) return [];
  if (q && o && q.length + o.length > 64) return [{ columns: emAzul(PESSOA, q, '*'), columnGap: 6, margin: [0, 0, 0, 2] }, { columns: emAzul(LOCAL, o, '*'), columnGap: 6, margin: [0, 0, 0, baixo] }];
  // Entre os dois vai uma coluna vazia: o respiro não pode ser margem do ícone, que passaria por cima do texto ao lado.
  return [{ columns: [...(q ? emAzul(PESSOA, q, o ? 'auto' : '*') : []), ...(q && o ? [{ text: '', width: 6 }] : []), ...(o ? emAzul(LOCAL, o, '*') : [])], columnGap: 6, margin: [0, 0, 0, baixo] }];
}
const corpo = (t: string): Bloco[] => (t ? [{ text: comGlifos(t), fontSize: 10, lineHeight: 1.34, color: TINTA }] : []);
/** Um ponto invisível no texto, para saber em que altura (e em que página) ele ficou. */
const marca = (id: string): Bloco => ({ id, text: ' ', fontSize: 0.1, lineHeight: 0.01 });

/** O texto de uma parte. As marcas: `a` no começo, `b` no fim do cartão do título (só na etapa) e `c` no fim. */
function conteudo({ sub, passo, numero }: Parte, k: number): Bloco {
  if (sub) return { margin: [TEXTO + RECUO - MARGEM, 0, 0, 0], stack: [marca(`a${k}`), { columns: [{ ...forte(numero, 12.5, [0, 0, 0, 0]), color: AZUL, width: 'auto' }, { ...forte(passo.nome, 12.5, [0, 0, 0, 0]), width: '*' }], columnGap: 6, margin: [0, 0, 0, 3] }, ...quem(passo.equipe, passo.onde, passo.texto ? 3.5 : 0), ...corpo(passo.texto), marca(`c${k}`)] };
  const abaixo = [...quem(passo.equipe, passo.onde, passo.texto ? 4 : 0), ...corpo(passo.texto)];
  return { margin: [TEXTO - MARGEM, 0, 0, 0], stack: [marca(`a${k}`), forte(passo.nome, 14.5, [0, 6.5, RESPIRO, 6.5]), marca(`b${k}`), ...(abaixo.length ? [{ stack: abaixo, margin: [0, 8, 0, 0] }] : []), marca(`c${k}`)] };
}

type No = { id?: string; startPosition?: { top: number; pageNumber: number } };
/** Monta o documento só para saber onde cada marca ficou. */
async function medir(documento: Bloco): Promise<Map<string, Posicao>> {
  const onde = new Map<string, Posicao>();
  await pdfmake.createPdf({ ...documento, pageBreakBefore: (no: No) => { if (no.id && no.startPosition) onde.set(no.id, { pg: no.startPosition.pageNumber, y: no.startPosition.top }); return false; } }).getBuffer();
  return onde;
}

/**
 * Escolhe antes de quais partes a página vira, a partir de onde o título "Etapas do processo" ficou. A etapa leva a primeira
 * atividade junto, a não ser que as duas sejam longas; as outras atividades seguem na página seguinte quando não cabem.
 * Assim a página não fica com um vazio grande. O título não fica sozinho no fim da página, nem a marca de fim no começo
 * de outra: a última parte vai junto com ela.
 */
function paginar(partes: Parte[], titulo: Posicao, alturaDoTitulo: number) {
  // A marca de fim vem logo depois da última parte e fica na mesma página que ela (decisão 311).
  const fim = (k: number) => (k === partes.length - 1 ? ALTURA_DA_MARCA_DO_FIM : 0);
  const junto = (k: number) => {
    const p = partes[k];
    if (p.sub) return p.altura + fim(k);
    const primeira = partes[k + 1]?.sub ? partes[k + 1] : null;
    if (!primeira) return p.altura + fim(k);
    const comAPrimeira = p.altura + ESPACO.sub + primeira.altura;
    // A etapa curta leva a primeira atividade junto e, se essa atividade for a última parte, a marca de fim também.
    return comAPrimeira <= ALTURA_COM_A_PRIMEIRA ? comAPrimeira + fim(k + 1) : p.altura;
  };
  const quebras = new Set<number>();
  // Cada marca ocupa uma fração de ponto que a conta não vê: a folga de 1 pt evita que a parte que "cabe exatamente" se divida.
  const limite = FIM_UTIL - 1;
  const tituloNaOutraPagina = titulo.y > TOPO + 1 && titulo.y + alturaDoTitulo + junto(0) > limite;
  let y = (tituloNaOutraPagina ? TOPO : titulo.y) + alturaDoTitulo;
  partes.forEach((p, k) => {
    if (!k) { y += p.altura; return; }
    y += ESPACO[p.sub ? 'sub' : 'etapa'];
    if (y + junto(k) > limite) { quebras.add(k); y = TOPO; }
    y += p.altura;
  });
  return { quebras, tituloNaOutraPagina };
}

// ── A marca de fim (decisão 311) ──
// Depois da última etapa: uma linha fina de cada lado e, no meio, um losango de cantos arredondados com "FIM". As cores são
// as que o Rafael escolheu. O losango é um quadrado girado, desenhado em SVG; o texto vai por cima, no meio dele.
const FIM = { fundo: '#DCF3EC', texto: '#1A7460', linha: '#C5C9D5', lado: 27, canto: 3.2, vao: 16, altura: 44, antes: 22 };
/** Quanto a marca ocupa depois da última parte: entra na conta das quebras, para ela nunca ficar sozinha numa página. */
const ALTURA_DA_MARCA_DO_FIM = FIM.antes + FIM.altura;
function marcaDoFim(): Bloco {
  const largura = A4.largura - MARGEM * 2, cx = largura / 2, cy = FIM.altura / 2, meia = (FIM.lado * Math.SQRT2) / 2;
  const linha = (de: number, ate: number) => `<line x1="${de}" y1="${cy}" x2="${ate}" y2="${cy}" stroke="${FIM.linha}" stroke-width="0.6" stroke-linecap="round"/>`;
  const losango = `<rect x="${cx - FIM.lado / 2}" y="${cy - FIM.lado / 2}" width="${FIM.lado}" height="${FIM.lado}" rx="${FIM.canto}" transform="rotate(45 ${cx} ${cy})" fill="${FIM.fundo}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largura} ${FIM.altura}" width="${largura}" height="${FIM.altura}">${linha(0, cx - meia - FIM.vao)}${linha(cx + meia + FIM.vao, largura)}${losango}</svg>`;
  return { unbreakable: true, margin: [0, FIM.antes, 0, 0], stack: [
    { svg, width: largura },
    // O texto sobe até o meio do desenho; a margem à esquerda compensa o espaço que sobra depois da última letra.
    { text: 'FIM', alignment: 'center', font: 'Jakarta', bold: true, fontSize: 7.4, characterSpacing: 0.5, color: FIM.texto, lineHeight: 1, margin: [0.5, 0, 0, 0], relativePosition: { x: 0, y: -(FIM.altura / 2 + 4.8) } },
  ] };
}

// ── O desenho do fundo ──
const centro = (p: Parte) => p.y + p.cartao / 2; // o meio do cartão do título, onde fica o número
const alturaDoGalho = (p: Parte) => p.y + ALTURA_DO_GALHO;
const ponto = (x: number, y: number): Bloco => ({ type: 'ellipse', x, y, r1: RAIO_DO_PONTO, r2: RAIO_DO_PONTO, color: PONTO });
const sombra = (forma: (sobra: number, desce: number) => Bloco): Bloco[] => CAMADAS.map(({ sobra, desce }) => ({ ...forma(sobra, desce), color: SOMBRA, fillOpacity: OPACIDADE_DA_CAMADA }));

function cartao(p: Parte): Bloco[] {
  return [
    ...sombra((s, d) => ({ type: 'rect', x: CARTAO - s, y: p.y - s + d, w: LARGURA_DO_CARTAO + s * 2, h: p.cartao + s * 2, r: Math.max(0, CANTO + s) })),
    { type: 'rect', x: CARTAO, y: p.y, w: LARGURA_DO_CARTAO, h: p.cartao, r: CANTO, color: FUNDO_DO_TITULO, lineColor: CONTORNO, lineWidth: 0.5 },
  ];
}
// A textura ocupa a parte direita do cartão e fica um pouco para dentro da borda: o PDF não recorta a imagem pelo canto
// arredondado, e com essa folga ela não passa dele. A altura do cartão varia com o título; a imagem é cortada, não esticada.
const LARGURA_DA_TEXTURA = 285, FOLGA_DA_TEXTURA = CANTO * 0.3;
const textura = (p: Parte): Bloco => ({
  image: 'titulo', cover: { width: LARGURA_DA_TEXTURA, height: p.cartao - FOLGA_DA_TEXTURA * 2, align: 'right', valign: 'center' },
  absolutePosition: { x: CARTAO + LARGURA_DO_CARTAO - FOLGA_DA_TEXTURA - LARGURA_DA_TEXTURA, y: p.y + FOLGA_DA_TEXTURA },
});
function circulo(p: Parte): Bloco[] {
  return [
    ...sombra((s, d) => ({ type: 'ellipse', x: EIXO, y: centro(p) + d, r1: RAIO + s, r2: RAIO + s })),
    { type: 'ellipse', x: EIXO, y: centro(p), r1: RAIO, r2: RAIO, color: BRANCO, lineColor: CONTORNO, lineWidth: 0.5 },
  ];
}
/** A linha que desce. Passa pelos pontos de onde saem os galhos, com o mesmo espaço entre um ponto e outro. */
function reta(de: number, ate: number, galhos: number[]): Bloco[] {
  if (ate < de) return [];
  const folga = PASSO * 0.6;
  const paradas = [de, ...galhos.filter((v) => v > de + folga && v < ate - folga), ate];
  const pontos = [ponto(EIXO, de)];
  for (let k = 1; k < paradas.length; k++) {
    const n = Math.max(1, Math.round((paradas[k] - paradas[k - 1]) / PASSO));
    for (let q = 1; q <= n; q++) pontos.push(ponto(EIXO, paradas[k - 1] + ((paradas[k] - paradas[k - 1]) * q) / n));
  }
  return pontos;
}
const setaParaBaixo = (y: number): Bloco => ({ type: 'polyline', closePath: true, color: PONTO, points: [{ x: EIXO - 4.6, y: y - 6.5 }, { x: EIXO + 4.6, y: y - 6.5 }, { x: EIXO, y }] });
/** O caminho da linha até a atividade: uma curva suave e um círculo vazio ao lado do nome. `fecha`: a linha termina aqui. */
function galho(p: Parte, fecha: boolean): Bloco[] {
  const y = alturaDoGalho(p), aro = TEXTO + RECUO - 8 - RAIO_DO_ARO, fim = aro - RAIO_DO_ARO - 4.2;
  const c = fecha ? [[0, -CURVA], [0, -CURVA * 0.45], [CURVA * 0.45, 0], [CURVA, 0]] : [[0, -CURVA], [6.5, -CURVA * 0.5], [CURVA * 0.9, 0], [CURVA * 1.7, 0]];
  const caminho: [number, number][] = [];
  for (let k = 0; k <= 200; k++) {
    const t = k / 200, u = 1 - t;
    const em = (n: number) => u * u * u * c[0][n] + 3 * u * u * t * c[1][n] + 3 * u * t * t * c[2][n] + t * t * t * c[3][n];
    caminho.push([EIXO + em(0), y + em(1)]);
  }
  caminho.push([fim, y]);
  // Os pontos ficam à mesma distância um do outro ao longo do caminho, na curva e na parte reta.
  let total = 0;
  const andado = caminho.map((v, k) => (k ? (total += Math.hypot(v[0] - caminho[k - 1][0], v[1] - caminho[k - 1][1])) : 0));
  const n = Math.round(total / PASSO), pontos: Bloco[] = [];
  for (let q = 1; q <= n; q++) {
    const d = (total * q) / n, k = Math.max(1, andado.findIndex((a) => a >= d - 1e-6)), f = (d - andado[k - 1]) / (andado[k] - andado[k - 1] || 1);
    pontos.push(ponto(caminho[k - 1][0] + (caminho[k][0] - caminho[k - 1][0]) * f, caminho[k - 1][1] + (caminho[k][1] - caminho[k - 1][1]) * f));
  }
  return [...pontos, { type: 'ellipse', x: aro, y, r1: RAIO_DO_ARO, r2: RAIO_DO_ARO, lineColor: ARO, lineWidth: 1.2 }];
}
/** Tudo o que é desenhado atrás do texto numa página. */
function fundo(partes: Parte[], pagina: number): Bloco[] {
  const nesta = partes.filter((p) => p.pg === pagina);
  if (!nesta.length) return [];
  const etapas = nesta.filter((p) => !p.sub);
  const continua = partes.some((p) => p.pg > pagina);
  // Cada trecho da linha: de onde sai, até onde vai (null: não há outra etapa nesta página) e de qual etapa é.
  const trechos: [number, number | null, number][] = [];
  if (nesta[0].sub) trechos.push([TOPO - 14, etapas[0] ? centro(etapas[0]) - RAIO - 5 : null, nesta[0].etapa]);
  etapas.forEach((p, k) => trechos.push([centro(p) + RAIO + 8, etapas[k + 1] ? centro(etapas[k + 1]) - RAIO - 5 : null, p.etapa]));
  const desenho: Bloco[] = [];
  for (const [de, ate, etapa] of trechos) {
    const subs = nesta.filter((p) => p.sub && p.etapa === etapa);
    const saidas = subs.map((p) => alturaDoGalho(p) - CURVA);
    let fecha = false;
    if (ate !== null) desenho.push(...reta(de, ate - 10, saidas), setaParaBaixo(ate));
    else if (continua) { const ultima = nesta[nesta.length - 1]; desenho.push(...reta(de, ultima.inteira ? Math.min(ultima.fim + 16, FIM_UTIL + 6) : FIM_UTIL + 6, saidas)); }
    else if (subs.length) { fecha = true; desenho.push(...reta(de, saidas[saidas.length - 1], saidas)); }
    subs.forEach((p, k) => desenho.push(...galho(p, fecha && k === subs.length - 1)));
  }
  etapas.forEach((p) => desenho.push(...cartao(p), ...circulo(p)));
  return desenho;
}
const numero = (p: Parte): Bloco => ({ absolutePosition: { x: EIXO - RAIO, y: centro(p) - 10.3 }, columns: [{ width: DIAMETRO, text: String(p.etapa + 1), alignment: 'center', font: 'Jakarta', bold: true, fontSize: 15.5, color: MARINHO, lineHeight: 1 }] });

export async function gerarPdfDoProcesso(d: DadosDoPdf): Promise<Buffer> {
  if (!d.etapas.length) throw new ErroApi(409, 'Este processo ainda não tem etapas para baixar.');
  const imagens = await preparar();
  const nome = semEmoji(d.nome).replace(/\s+/g, ' ').trim() || d.nome;
  const noRodape = nome.length > 80 ? `${nome.slice(0, 79).trimEnd()}…` : nome; // o rodapé tem duas linhas: o resto do nome seria cortado
  const temDescricao = !!textoPuro(d.descricao).trim();
  const descricao = (margem: number[]): Bloco[] => (temDescricao ? [{ stack: ajustarGlifos(textoRicoPdf(d.descricao)), fontSize: 11.5, lineHeight: 1.4, color: TINTA, margin: margem }] : []);
  const nova = (etapa: number, passo: Passo, numero = ''): Parte => ({ etapa, sub: !!numero, numero, passo, altura: 0, pg: 1, y: 0, cartao: 0, fim: 0, inteira: true });
  // Na atividade, quem executa e onde acontece só aparecem quando não são os da etapa (decisões 307 e 308).
  const partes = d.etapas.flatMap((e, i) => [nova(i, e), ...e.subetapas.map((s, k) => nova(i, { ...s, equipe: equipeDaAtividade(e, s), onde: ondeDaAtividade(e, s) }, `${i + 1}.${k + 1}`))]);

  // Cada montagem recebe blocos novos: o pdfmake guarda anotações nos que já usou.
  const base = (extra: Bloco): Bloco => ({ pageSize: 'A4', pageMargins: [MARGEM, TOPO, MARGEM, BAIXO], info: { title: `Etapas do processo: ${nome}` }, defaultStyle: { font: 'Jakarta', fontSize: 10, color: TINTA }, images: imagens, ...extra });
  const cabecalho = (descricaoNoTopo: boolean): Bloco[] => [
    { columns: [{ image: 'logo', width: 84 }, { width: '*', text: comGlifos([d.onde.organizacao, d.onde.area].filter(Boolean).join('\n')), alignment: 'right', fontSize: 9, color: SUAVE, lineHeight: 1.35, margin: [0, 10, 0, 0] }], margin: [0, -10, 0, 0] },
    { text: 'PROCESSO', font: 'Jakarta', bold: true, fontSize: 8.5, characterSpacing: 1.3, color: AZUL, margin: [0, 20, 0, 4] },
    { text: comGlifos(nome), font: 'Jakarta', bold: true, fontSize: nome.length > 60 ? 22 : nome.length > 32 ? 26 : 32, color: TITULO, lineHeight: 1.05, margin: [0, 0, 0, 10] },
    ...(descricaoNoTopo ? descricao([0, 0, 40, 0]) : []),
    marca('topo'),
    ...(descricaoNoTopo ? [] : descricao([0, 26, 0, 0])),
    marca('titulo'),
  ];
  const corpoDoDocumento = (descricaoNoTopo: boolean, quebras: Set<number>, tituloNaOutraPagina: boolean): Bloco[] => [
    ...cabecalho(descricaoNoTopo),
    { text: 'Etapas do processo', font: 'Jakarta', bold: true, fontSize: 18, color: TITULO, margin: [0, descricaoNoTopo ? 32 : 22, 0, 14], ...(tituloNaOutraPagina ? { pageBreak: 'before' } : {}) },
    ...partes.map((p, k): Bloco => ({ stack: [conteudo(p, k)], margin: [0, k && !quebras.has(k) ? ESPACO[p.sub ? 'sub' : 'etapa'] : 0, 0, 0], ...(quebras.has(k) ? { pageBreak: 'before' } : {}) })),
    ...(partes.length ? [marcaDoFim()] : []),
  ];

  // 1. As alturas, numa página sem fim: com a descrição no topo e, se ela for grande demais para a textura, abaixo dele.
  const semFim = (noTopo: boolean) => medir(base({ pageSize: { width: A4.largura, height: PAGINA_SEM_FIM }, content: corpoDoDocumento(noTopo, new Set(), false) }));
  let noTopo = true, alturas = await semFim(true);
  if (alturas.get('topo')!.y > ALTURA_MAX_DO_TOPO) { noTopo = false; alturas = await semFim(false); }
  // Num documento enorme, até a página sem fim acaba: a altura conta as páginas anteriores.
  const y = (id: string) => { const m = alturas.get(id)!; return (m.pg - 1) * (PAGINA_SEM_FIM - TOPO - BAIXO) + m.y; };
  partes.forEach((p, k) => { p.altura = y(`c${k}`) - y(`a${k}`); });
  const alturaDoTopo = y('topo') + 16;

  // 2. As quebras de página. Com a descrição abaixo do topo, ela pode ocupar mais de uma página: mede-se onde ela termina.
  const titulo = noTopo ? alturas.get('titulo')! : (await medir(base({ content: cabecalho(false) }))).get('titulo')!;
  const { quebras, tituloNaOutraPagina } = paginar(partes, titulo, y('a0') - y('titulo'));
  const lugares = await medir(base({ content: corpoDoDocumento(noTopo, quebras, tituloNaOutraPagina) }));
  partes.forEach((p, k) => {
    const a = lugares.get(`a${k}`)!, b = lugares.get(`b${k}`), c = lugares.get(`c${k}`)!;
    Object.assign(p, { pg: a.pg, y: a.y, cartao: b && b.pg === a.pg ? b.y - a.y : 0, fim: c.y, inteira: c.pg === a.pg });
  });

  // 3. O documento, com o fundo desenhado nos lugares medidos.
  return pdfmake.createPdf(base({
    background: (pagina: number): Bloco[] => [
      ...(pagina === 1 ? [{ image: 'topo', cover: { width: A4.largura, height: alturaDoTopo, align: 'center', valign: 'center' } }] : []),
      { canvas: fundo(partes, pagina), absolutePosition: { x: 0, y: 0 } },
      ...partes.filter((p) => p.pg === pagina && !p.sub && p.cartao > FOLGA_DA_TEXTURA * 2 + 4).map(textura),
      ...partes.filter((p) => p.pg === pagina && !p.sub).map(numero),
    ],
    footer: (pagina: number, total: number): Bloco => ({
      margin: [MARGEM, 16, MARGEM, 0],
      columns: [{ text: comGlifos(`${noRodape} · Etapas do processo`), fontSize: 8, color: SUAVE }, { text: `${pagina} de ${total}`, alignment: 'right', fontSize: 8, color: SUAVE, width: 60 }],
    }),
    content: corpoDoDocumento(noTopo, quebras, tituloNaOutraPagina),
  })).getBuffer();
}

export const nomeDoPdf = (processo: string) => `Etapas do processo - ${semEmoji(processo).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Processo'}.pdf`;
