// A descrição e as etapas do processo em PDF (decisões 299 e 300), com o desenho validado pelo Rafael: a textura no topo, o
// número num círculo branco, o título da etapa num cartão, a equipe em azul com o ícone e a linha de pontos que desce de
// uma etapa à outra, de onde saem as subetapas. Mesmo motor do POP (pdfmake), com a fonte da plataforma.
//
// O pdfmake não tem sombra, linha de pontos redondos nem curva. Por isso o texto é montado normalmente e o resto (sombras,
// cartões, círculos e a linha) é desenhado no fundo da página, nas posições medidas. O documento é montado mais de uma vez:
//  1. numa página sem fim, para medir a altura do topo e de cada etapa e subetapa;
//  2. em A4, com as quebras de página já escolhidas, para saber onde cada parte ficou de verdade;
//  3. em A4 de novo, agora com o fundo desenhado nessas posições.
// As quebras são escolhidas aqui: uma etapa curta não se separa das subetapas, e nenhuma parte fica dividida entre páginas.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pdfmake from 'pdfmake';
import { textoRicoPdf } from '@/lib/pop/pdf';
import { textoPuro } from '@/lib/pop/texto-rico';
import { ErroApi } from '@/lib/server/http';
import type { EtapaPublica } from './etapas';

export type DadosDoPdf = {
  nome: string; descricao: string; etapas: EtapaPublica[];
  onde: { organizacao: string | null; area: string | null };
};
type Bloco = Record<string, unknown>;
type Passo = { nome: string; equipe: string; texto: string };
type Posicao = { pg: number; y: number };
/** Uma etapa ou uma subetapa, com a altura medida e, depois, o lugar em que ficou. */
type Parte = { etapa: number; sub: boolean; passo: Passo; altura: number; pg: number; y: number; cartao: number; fim: number; inteira: boolean };

const TINTA = '#12263F', SUAVE = '#4A5A70', TITULO = '#1F2B47', MARINHO = '#0A1172', AZUL = '#4468B0', BRANCO = '#ffffff';
const PONTO = '#C6C8DA', ARO = '#A9ADC9', SOMBRA = '#0A0D12', CONTORNO = '#F0F1F4';
const A4 = { largura: 595.28, altura: 841.89 };
const MARGEM = 46, TOPO = 42, BAIXO = 44;
const FIM_UTIL = A4.altura - BAIXO;
const DIAMETRO = 32, RAIO = DIAMETRO / 2;
const EIXO = MARGEM + RAIO; // o centro do número, por onde desce a linha
const CARTAO = MARGEM + DIAMETRO + 12, LARGURA_DO_CARTAO = A4.largura - MARGEM - CARTAO, RESPIRO = 14, CANTO = 9;
const TEXTO = CARTAO + RESPIRO, RECUO = 14; // onde começa o texto da etapa e quanto a subetapa entra
const ESPACO = { etapa: 18, sub: 9 }; // o espaço antes de cada parte
const ALTURA_MAX_DO_TOPO = 430; // descrição maior que isso continua abaixo da textura, no fundo branco
const ALTURA_JUNTA = (FIM_UTIL - TOPO) / 2; // até aqui, a etapa vai inteira com as subetapas para a página seguinte
const PAGINA_SEM_FIM = 200000;

// A linha: pontos redondos, um a cada PASSO; o galho da subetapa sai de um deles e termina num círculo vazio.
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

let pronto: Promise<{ logo: string; topo: string }> | null = null;
function preparar() {
  pronto ??= (async () => {
    const raiz = path.join(process.cwd(), 'templates');
    const fontes = ['Regular', 'SemiBold', 'Bold', 'Italic'].map((x) => `PlusJakartaSans-${x}.ttf`);
    const roboto = ['Roboto-Regular.ttf', 'Roboto-Bold.ttf', 'Roboto-Italic.ttf', 'Roboto-BoldItalic.ttf'];
    await Promise.all([
      ...fontes.map(async (a) => pdfmake.virtualfs.writeFileSync(a, await readFile(path.join(raiz, 'processo/fontes', a)))),
      ...roboto.map(async (a) => pdfmake.virtualfs.writeFileSync(a, await readFile(path.join(raiz, 'pop/fontes', a)))),
    ]);
    pdfmake.addFonts({
      Jakarta: { normal: fontes[0], bold: fontes[2], italics: fontes[3], bolditalics: fontes[2] },
      JakartaMedia: { normal: fontes[1], bold: fontes[2], italics: fontes[3], bolditalics: fontes[2] },
      Roboto: { normal: roboto[0], bold: roboto[1], italics: roboto[2], bolditalics: roboto[3] },
    });
    pdfmake.setLocalAccessPolicy(() => false);
    pdfmake.setUrlAccessPolicy(() => false);
    const [logo, topo] = await Promise.all([readFile(path.join(raiz, 'pop/imagens/logo.png')), readFile(path.join(raiz, 'processo/imagens/topo.jpg'))]);
    return { logo: `data:image/png;base64,${logo.toString('base64')}`, topo: `data:image/jpeg;base64,${topo.toString('base64')}` };
  })();
  pronto.catch(() => { pronto = null; }); // uma leitura que falhou não fica guardada
  return pronto;
}

// A fonte da plataforma não tem todos os símbolos: o que falta sai em Roboto, e o emoji (que nenhuma das duas tem) some.
const EMOJI = /(?![\d#*©®™])\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]*|[\u{1F1E6}-\u{1F1FF}\uFE0F\u200D\u20E3]/gu;
const FORA_DA_FONTE = /[^\s\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\u2122\u2212]+/gu;
const semEmoji = (t: string) => t.replace(/[→➔➜]/g, '>').replace(EMOJI, '');
function comGlifos(t: string): string | Bloco[] {
  const limpo = semEmoji(t);
  const partes: Bloco[] = [];
  let fim = 0;
  for (const m of limpo.matchAll(FORA_DA_FONTE)) {
    if (m.index > fim) partes.push({ text: limpo.slice(fim, m.index) });
    partes.push({ text: m[0], font: 'Roboto' });
    fim = m.index + m[0].length;
  }
  if (!partes.length) return limpo;
  if (fim < limpo.length) partes.push({ text: limpo.slice(fim) });
  return partes;
}
/** O mesmo em todo texto de um bloco já montado (a descrição, que tem formatação, listas e tabelas; as referências saem sem link). */
function ajustarGlifos<T>(no: T): T {
  if (Array.isArray(no)) return no.map(ajustarGlifos) as T;
  if (!no || typeof no !== 'object') return no;
  return Object.fromEntries(Object.entries(no).map(([k, v]) => [k, k === 'text' && typeof v === 'string' ? comGlifos(v) : typeof v === 'object' ? ajustarGlifos(v) : v])) as T;
}

const PESSOA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${AZUL}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7.5" r="4.3"/><path d="M4 21.5v-1.2c0-3.6 3-5.8 8-5.8s8 2.2 8 5.8v1.2z"/></svg>`;

const forte = (t: string, tamanho: number, margem: number[]): Bloco => ({ text: comGlifos(t), font: 'Jakarta', bold: true, fontSize: tamanho, color: TITULO, lineHeight: 1.12, margin: margem });
const equipe = (q: string, baixo: number): Bloco[] => (q ? [{ columns: [{ svg: PESSOA, width: 12 }, { text: comGlifos(q), font: 'JakartaMedia', fontSize: 10.5, color: AZUL, width: '*', margin: [0, -0.4, 0, 0] }], columnGap: 6, margin: [0, 0, 0, baixo] }] : []);
const corpo = (t: string): Bloco[] => (t ? [{ text: comGlifos(t), fontSize: 10, lineHeight: 1.34, color: TINTA }] : []);
/** Um ponto invisível no texto, para saber em que altura (e em que página) ele ficou. */
const marca = (id: string): Bloco => ({ id, text: ' ', fontSize: 0.1, lineHeight: 0.01 });

/** O texto de uma parte. As marcas: `a` no começo, `b` no fim do cartão do título (só na etapa) e `c` no fim. */
function conteudo({ sub, passo }: Parte, k: number): Bloco {
  if (sub) return { margin: [TEXTO + RECUO - MARGEM, 0, 0, 0], stack: [marca(`a${k}`), forte(passo.nome, 12.5, [0, 0, 0, 3]), ...equipe(passo.equipe, passo.texto ? 3.5 : 0), ...corpo(passo.texto), marca(`c${k}`)] };
  const abaixo = [...equipe(passo.equipe, passo.texto ? 4 : 0), ...corpo(passo.texto)];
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
 * Escolhe antes de quais partes a página vira, a partir de onde o título "Etapas do processo" ficou. A etapa curta leva as
 * subetapas junto; a longa leva pelo menos a primeira. O título não fica sozinho no fim da página.
 */
function paginar(partes: Parte[], titulo: Posicao, alturaDoTitulo: number) {
  const junto = (k: number) => {
    const p = partes[k];
    if (p.sub) return p.altura;
    const subs: Parte[] = [];
    for (let n = k + 1; n < partes.length && partes[n].sub; n++) subs.push(partes[n]);
    const grupo = subs.reduce((h, x) => h + ESPACO.sub + x.altura, p.altura);
    if (grupo <= ALTURA_JUNTA) return grupo;
    const comAPrimeira = p.altura + (subs[0] ? ESPACO.sub + subs[0].altura : 0);
    return comAPrimeira <= FIM_UTIL - TOPO ? comAPrimeira : p.altura;
  };
  const quebras = new Set<number>();
  const tituloNaOutraPagina = titulo.y > TOPO + 1 && titulo.y + alturaDoTitulo + junto(0) > FIM_UTIL;
  let y = (tituloNaOutraPagina ? TOPO : titulo.y) + alturaDoTitulo;
  partes.forEach((p, k) => {
    if (!k) { y += p.altura; return; }
    y += ESPACO[p.sub ? 'sub' : 'etapa'];
    if (y + junto(k) > FIM_UTIL) { quebras.add(k); y = TOPO; }
    y += p.altura;
  });
  return { quebras, tituloNaOutraPagina };
}

// ── O desenho do fundo ──
const centro = (p: Parte) => p.y + p.cartao / 2; // o meio do cartão do título, onde fica o número
const alturaDoGalho = (p: Parte) => p.y + ALTURA_DO_GALHO;
const ponto = (x: number, y: number): Bloco => ({ type: 'ellipse', x, y, r1: RAIO_DO_PONTO, r2: RAIO_DO_PONTO, color: PONTO });
const sombra = (forma: (sobra: number, desce: number) => Bloco): Bloco[] => CAMADAS.map(({ sobra, desce }) => ({ ...forma(sobra, desce), color: SOMBRA, fillOpacity: OPACIDADE_DA_CAMADA }));

function cartao(p: Parte): Bloco[] {
  return [
    ...sombra((s, d) => ({ type: 'rect', x: CARTAO - s, y: p.y - s + d, w: LARGURA_DO_CARTAO + s * 2, h: p.cartao + s * 2, r: Math.max(0, CANTO + s) })),
    { type: 'rect', x: CARTAO, y: p.y, w: LARGURA_DO_CARTAO, h: p.cartao, r: CANTO, color: BRANCO, lineColor: CONTORNO, lineWidth: 0.5 },
  ];
}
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
/** O caminho da linha até a subetapa: uma curva suave e um círculo vazio ao lado do nome. `fecha`: a linha termina aqui. */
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
  const temDescricao = !!textoPuro(d.descricao).trim();
  const descricao = (margem: number[]): Bloco[] => (temDescricao ? [{ stack: ajustarGlifos(textoRicoPdf(d.descricao)), fontSize: 11.5, lineHeight: 1.4, color: TINTA, margin: margem }] : []);
  const nova = (etapa: number, sub: boolean, passo: Passo): Parte => ({ etapa, sub, passo, altura: 0, pg: 1, y: 0, cartao: 0, fim: 0, inteira: true });
  const partes = d.etapas.flatMap((e, i) => [nova(i, false, e), ...e.subetapas.map((s) => nova(i, true, s))]);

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
  ];

  // 1. As alturas, numa página sem fim: com a descrição no topo e, se ela for grande demais para a textura, abaixo dele.
  const semFim = (noTopo: boolean) => medir(base({ pageSize: { width: A4.largura, height: PAGINA_SEM_FIM }, content: corpoDoDocumento(noTopo, new Set(), false) }));
  let noTopo = true, alturas = await semFim(true);
  if (alturas.get('topo')!.y > ALTURA_MAX_DO_TOPO) { noTopo = false; alturas = await semFim(false); }
  const y = (id: string) => alturas.get(id)!.y;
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
      ...partes.filter((p) => p.pg === pagina && !p.sub).map(numero),
    ],
    footer: (pagina: number, total: number): Bloco => ({
      margin: [MARGEM, 16, MARGEM, 0],
      columns: [{ text: comGlifos(`${nome} · Etapas do processo`), fontSize: 8, color: SUAVE }, { text: `${pagina} de ${total}`, alignment: 'right', fontSize: 8, color: SUAVE, width: 60 }],
    }),
    content: corpoDoDocumento(noTopo, quebras, tituloNaOutraPagina),
  })).getBuffer();
}

export const nomeDoPdf = (processo: string) => `Etapas do processo - ${semEmoji(processo).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Processo'}.pdf`;
