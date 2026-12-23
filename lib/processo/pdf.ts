// A descrição e as etapas do processo em PDF (decisão 299), com o desenho validado pelo Rafael: a textura no topo, os números
// grandes, a equipe em roxo com o ícone e as subetapas saindo da linha pontilhada. Mesmo motor do POP (pdfmake), com a
// fonte da plataforma.
//
// Duas particularidades do pdfmake:
//  - a altura do topo depende do tamanho da descrição, e só se sabe depois de montar a página. Por isso o documento é
//    montado duas vezes: a primeira só mede onde começam as etapas, a segunda desenha a textura com a altura certa;
//  - um bloco que não se separa entre páginas perde o que passa do fim da página. A etapa só fica inteira quando cabe
//    com folga, pela altura estimada; a que não cabe continua na página seguinte.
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

const TINTA = '#12263F', SUAVE = '#4A5A70', PRETO = '#111111', ROXO = '#6D3FE8', PONTO = '#BDB8CC', BRANCO = '#ffffff';
const A4 = { largura: 595.28, altura: 841.89 };
const MARGEM = 54, TOPO = 46, BAIXO = 58;
const LARGURA = A4.largura - 2 * MARGEM;
const EIXO = 11, GALHO = 33; // o centro do número, por onde desce a linha, e a coluna da seta da subetapa
const COLUNA = LARGURA - EIXO - GALHO;
const ALTURA_MAX_DO_TOPO = 430; // descrição maior que isso continua abaixo da textura, no fundo branco
const ALTURA_INTEIRA = A4.altura - TOPO - BAIXO - 130; // até aqui, a etapa não se divide entre páginas
const LETRAS_POR_LINHA = 80;

let pronto: Promise<{ logo: string; topo: string }> | null = null;
function preparar() {
  pronto ??= (async () => {
    const raiz = path.join(process.cwd(), 'templates');
    const fontes = ['Regular', 'SemiBold', 'Bold', 'ExtraBold', 'Italic'].map((x) => `PlusJakartaSans-${x}.ttf`);
    const roboto = ['Roboto-Regular.ttf', 'Roboto-Bold.ttf', 'Roboto-Italic.ttf', 'Roboto-BoldItalic.ttf'];
    await Promise.all([
      ...fontes.map(async (a) => pdfmake.virtualfs.writeFileSync(a, await readFile(path.join(raiz, 'processo/fontes', a)))),
      ...roboto.map(async (a) => pdfmake.virtualfs.writeFileSync(a, await readFile(path.join(raiz, 'pop/fontes', a)))),
    ]);
    pdfmake.addFonts({
      Jakarta: { normal: fontes[0], bold: fontes[2], italics: fontes[4], bolditalics: fontes[2] },
      JakartaForte: { normal: fontes[1], bold: fontes[3], italics: fontes[4], bolditalics: fontes[3] },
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

const PESSOA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${ROXO}" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>`;
const SETA = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24" viewBox="0 0 32 24"><path d="M0 1 V3 Q0 13 9 13 H22" fill="none" stroke="${PONTO}" stroke-width="1.8" stroke-dasharray="2 2.6"/><path d="M22 8.4 L29.5 13 L22 17.6 Z" fill="${PONTO}"/></svg>`;

const titulo = (t: string, tamanho: number, baixo: number): Bloco => ({ text: comGlifos(t), font: 'JakartaForte', bold: true, fontSize: tamanho, color: PRETO, lineHeight: 1.12, margin: [0, 0, 0, baixo] });
const equipe = (q: string, baixo: number): Bloco[] => (q ? [{ columns: [{ svg: PESSOA, width: 11, margin: [0, 0.6, 0, 0] }, { text: comGlifos(q), font: 'JakartaForte', fontSize: 10, color: ROXO, width: '*' }], columnGap: 5, margin: [0, 0, 0, baixo] }] : []);
const corpo = (t: string): Bloco => ({ text: comGlifos(t), fontSize: 10, lineHeight: 1.38, color: TINTA });

const linhasDe = (t: string, letras = LETRAS_POR_LINHA) => Math.ceil(t.length / letras) || 0;
const alturaDe = (p: { nome: string; equipe: string; texto: string }) => linhasDe(p.nome, 50) * 19 + linhasDe(p.equipe, 70) * 14 + linhasDe(p.texto) * 17.5 + 26;

/** Uma etapa: o número, a linha que desce até a próxima e as subetapas, que saem dela. */
function etapa(e: EtapaPublica, i: number, total: number): Bloco {
  const ultima = i === total - 1;
  const linhas: Bloco[][] = [
    [{ colSpan: 2, text: String(i + 1), font: 'JakartaForte', bold: true, fontSize: 27, color: PRETO, lineHeight: 1, margin: [0, -5, 0, 0] }, { text: '' }, { stack: [titulo(e.nome, 14.5, 3), ...equipe(e.equipe, 0)] }],
    [{ text: '' }, { text: '' }, corpo(e.texto)],
    ...e.subetapas.map((s): Bloco[] => [{ text: '' }, { svg: SETA, width: 32 }, { margin: [5, 5.5, 0, 0], stack: [titulo(s.nome, 12, 3), ...equipe(s.equipe, 4), corpo(s.texto)] }]),
  ];
  const fim = linhas.length - 1;
  const altura = [e, ...e.subetapas].reduce((h, p) => h + alturaDe(p), 0);
  return {
    unbreakable: altura <= ALTURA_INTEIRA,
    margin: [0, 5, 0, 0],
    table: { widths: [EIXO, GALHO, COLUNA], dontBreakRows: true, body: linhas },
    layout: {
      hLineWidth: () => 0, vLineWidth: (k: number) => (k === 1 ? 1.8 : 0),
      // A linha não passa ao lado do número nem depois da última subetapa do processo.
      vLineColor: (_k: number, _no: unknown, linha: number) => (linha === 0 || (ultima && linha === fim) ? BRANCO : PONTO),
      vLineStyle: () => ({ dash: { length: 2, space: 2.6 } }),
      paddingLeft: () => 0, paddingRight: () => 0, paddingTop: (r: number) => (r === 1 ? 3 : 0),
      paddingBottom: (r: number) => (r === 0 ? 2 : r === fim ? 13 : 9),
    },
  };
}

type No = { id?: string; startPosition?: { top: number; pageNumber: number } };

export async function gerarPdfDoProcesso(d: DadosDoPdf): Promise<Buffer> {
  if (!d.etapas.length) throw new ErroApi(409, 'Este processo ainda não tem etapas para baixar.');
  const imagens = await preparar();
  const nome = semEmoji(d.nome).replace(/\s+/g, ' ').trim() || d.nome;
  const temDescricao = !!textoPuro(d.descricao).trim();
  const descricao = (margem: number[]): Bloco[] => (temDescricao ? [{ stack: ajustarGlifos(textoRicoPdf(d.descricao)), fontSize: 11.5, lineHeight: 1.45, color: TINTA, margin: margem }] : []);

  const montar = (alturaDoTopo: number, descricaoNoTopo: boolean, medir?: (id: string, no: No) => void) => ({
    pageSize: 'A4',
    pageMargins: [MARGEM, TOPO, MARGEM, BAIXO],
    info: { title: `Etapas do processo: ${nome}` },
    defaultStyle: { font: 'Jakarta', fontSize: 10, color: TINTA },
    images: imagens,
    background: (pagina: number) => (pagina === 1 ? { image: 'topo', cover: { width: A4.largura, height: alturaDoTopo, align: 'center', valign: 'center' } } : null),
    footer: (pagina: number, total: number): Bloco => ({
      margin: [MARGEM, 20, MARGEM, 0],
      columns: [{ text: comGlifos(`${nome} · Etapas do processo`), fontSize: 8, color: SUAVE }, { text: `${pagina} de ${total}`, alignment: 'right', fontSize: 8, color: SUAVE, width: 60 }],
    }),
    pageBreakBefore: (no: No) => { if (no.id && medir) medir(no.id, no); return false; },
    content: [
      { columns: [{ image: 'logo', width: 84 }, { width: '*', text: comGlifos([d.onde.organizacao, d.onde.area].filter(Boolean).join('\n')), alignment: 'right', fontSize: 9, color: SUAVE, lineHeight: 1.35, margin: [0, 10, 0, 0] }], margin: [0, -12, 0, 0] },
      { text: 'PROCESSO', font: 'JakartaForte', bold: true, fontSize: 8.5, characterSpacing: 1.3, color: ROXO, margin: [0, 24, 0, 5] },
      { text: comGlifos(nome), font: 'JakartaForte', bold: true, fontSize: nome.length > 60 ? 22 : nome.length > 32 ? 26 : 32, color: TINTA, lineHeight: 1.05, margin: [0, 0, 0, 10] },
      ...(descricaoNoTopo ? descricao([0, 0, 40, 0]) : []),
      { id: 'fim-do-topo', text: ' ', fontSize: 1, margin: [0, 0, 0, 0] },
      ...(descricaoNoTopo ? [] : descricao([0, 26, 0, 0])),
      { text: 'Etapas do processo', font: 'JakartaForte', bold: true, fontSize: 18, color: TINTA, margin: [0, descricaoNoTopo ? 40 : 22, 0, 14], headlineLevel: 1 },
      ...d.etapas.map((e, i) => etapa(e, i, d.etapas.length)),
    ],
  });

  // A primeira montagem só mede: onde o topo termina, com a descrição dentro dele e, se ela for grande demais, sem ela.
  const medida = async (comDescricao: boolean) => {
    let fim = { top: 0, pageNumber: 1 };
    await pdfmake.createPdf(montar(1, comDescricao, (id, no) => { if (id === 'fim-do-topo' && no.startPosition) fim = no.startPosition; })).getBuffer();
    return fim;
  };
  let noTopo = true, fim = await medida(true);
  if (fim.pageNumber > 1 || fim.top > ALTURA_MAX_DO_TOPO) { noTopo = false; fim = await medida(false); }
  return pdfmake.createPdf(montar(fim.top + 16, noTopo)).getBuffer();
}

export const nomeDoPdf = (processo: string) => `Etapas do processo - ${semEmoji(processo).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Processo'}.pdf`;
