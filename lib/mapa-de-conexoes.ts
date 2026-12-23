// O Mapa de conexões (decisão 160) fora do React: as curvas que ligam os processos no mapa da tela e a imagem do mapa,
// desenhada à parte num canvas em alta resolução (3×), com o título, o processo e a data. Serve à página do processo,
// à página pública e à visualização ampliada. Só no navegador.
import { coresDoProcesso, TRACO_DOS_ICONES, type IconeDoProcesso } from '@/lib/icones';

/** As cores do quadro de um processo (as da pasta): a página pública recebe as cores prontas, sem o id do processo. */
export type CoresDoQuadro = { fundo: string; miolo: string; tinta: string };
/** Um processo no mapa, como a imagem precisa dele. */
export type NoDoMapa = { nome: string; area: string | null; cores: CoresDoQuadro; icone: IconeDoProcesso | null };
/** `semAnterior`/`semPosterior`: o processo sinalizou que não tem processo daquele lado (decisão 161). */
export type DadosDoMapa = { processo: NoDoMapa; local: string; anteriores: NoDoMapa[]; posteriores: NoDoMapa[]; semAnterior?: boolean; semPosterior?: boolean };

/** Um processo do app (com id) no formato do mapa. */
export const noDoMapa = (x: { id: string; nome: string; icone: IconeDoProcesso | null; area?: { nome: string } | null }): NoDoMapa =>
  ({ nome: x.nome, area: x.area?.nome ?? null, cores: coresDoProcesso(x.id, x.icone), icone: x.icone });

/**
 * As curvas do mapa da tela, recalculadas a cada mudança de tamanho. Lado a lado: uma curva de cada processo até o
 * processo atual, com um ponto na saída e a seta na chegada, no sentido da sequência. Empilhado (tela estreita): uma
 * curva só, do bloco até o processo atual. A curva do processo sob o mouse fica em destaque. As medidas são divididas
 * pela escala, para o mapa funcionar também dentro de um zoom.
 */
export function curvasDoMapa(grade: HTMLElement, realce = '') {
  const base = grade.getBoundingClientRect();
  const escala = grade.offsetWidth ? base.width / grade.offsetWidth : 1;
  const central = grade.querySelector('.mapa-central');
  if (!central) return '';
  const r = (e: Element) => {
    const x = e.getBoundingClientRect();
    const l = (x.left - base.left) / escala, t = (x.top - base.top) / escala, w = x.width / escala, h = x.height / escala;
    return { l, r: l + w, t, b: t + h, x: l + w / 2, y: t + h / 2 };
  };
  const c = r(central);
  const f = (n: number) => n.toFixed(1);
  const curva = (x1: number, y1: number, x2: number, y2: number, cls: string, vertical = false) => {
    const k = vertical ? (y2 - y1) * .55 : (x2 - x1) * .55;
    const d = vertical ? `M${f(x1)} ${f(y1)}C${f(x1)} ${f(y1 + k)},${f(x2)} ${f(y2 - k)},${f(x2)} ${f(y2)}` : `M${f(x1)} ${f(y1)}C${f(x1 + k)} ${f(y1)},${f(x2 - k)} ${f(y2)},${f(x2)} ${f(y2)}`;
    return `<path class="${cls}" marker-end="url(#mapa-ponta)" d="${d}"/><circle class="${cls}" cx="${f(x1)}" cy="${f(y1)}" r="3.5"/>`;
  };
  let d = '';
  for (const antes of [true, false]) {
    const ramo = grade.querySelector(antes ? '.mapa-ramo.anterior' : '.mapa-ramo.posterior');
    const nos = ramo ? [...ramo.querySelectorAll<HTMLElement>('.mapa-no, .mapa-vazio')] : [];
    if (!ramo || !nos.length) continue;
    const R = r(ramo);
    if (antes ? R.r <= c.l : R.l >= c.r) {
      for (const n of nos) {
        const N = r(n);
        const cls = n.classList.contains('mapa-vazio') ? 'tracejada' : realce && n.dataset.id === realce ? 'ativa' : '';
        d += antes ? curva(N.r, N.y, c.l - 2, c.y, cls) : curva(c.r, c.y, N.l - 3, N.y, cls);
      }
    } else {
      // Empilhado: a curva liga o bloco inteiro (do rótulo ao último processo) ao processo atual.
      d += antes ? curva(R.x, R.b + 4, c.x, c.t - 2, '', true) : curva(c.x, c.b, R.x, R.t - 7, '', true);
    }
  }
  return d;
}

const ESCALA = 3;
const COR = {
  fundo: '#FFFFFF', painel: '#FAFBFC', grade: '#EEF1F4', borda: '#E6E8EC', texto: '#2B3D55', texto2: '#5A6372', rotulo: '#6B7280',
  no: '#9EDDF8', ceu: '#3CB4E9', atual: '#FFF6EA', // o fundo do processo atual (pedido do Rafael)
  escuro: '#075985', linha: '#7CCBEF', vazio: '#D8DCE3',
};
const MARGEM = 56, COLUNA = 330, CENTRO = 300, VAO = 130, NO_PAD = 14, ICONE = 28, ENTRE_NOS = 14;

type Caixa = { x: number; y: number; w: number; h: number };
type No = { item: NoDoMapa; nome: string[]; area: string; h: number };

function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number, maxLinhas: number) {
  const palavras = texto.split(/\s+/).filter(Boolean);
  const linhas: string[] = [];
  let atual = '';
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (ctx.measureText(teste).width <= largura || !atual) atual = teste;
    else { linhas.push(atual); atual = p; }
  }
  if (atual) linhas.push(atual);
  if (linhas.length > maxLinhas) {
    const corte = linhas.slice(0, maxLinhas);
    let ultima = corte[maxLinhas - 1];
    while (ultima && ctx.measureText(`${ultima}…`).width > largura) ultima = ultima.slice(0, -1);
    corte[maxLinhas - 1] = `${ultima.trimEnd()}…`;
    return corte;
  }
  return linhas.map((l) => {
    if (ctx.measureText(l).width <= largura) return l;
    let x = l;
    while (x && ctx.measureText(`${x}…`).width > largura) x = x.slice(0, -1);
    return `${x}…`;
  });
}

function retangulo(ctx: CanvasRenderingContext2D, c: Caixa, raio: number) {
  ctx.beginPath();
  ctx.roundRect(c.x, c.y, c.w, c.h, raio);
}

/** O desenho do ícone do processo (os nós do Lucide) como imagem, para pôr no canvas. */
function imagemDoIcone(icone: IconeDoProcesso, cor: string): Promise<HTMLImageElement | null> {
  const atributo = (k: string, v: string) => `${k}="${v.replace(/[^\w .,#%-]/g, '')}"`;
  const corpo = icone.nos
    .filter(([marca]) => ['path', 'circle', 'ellipse', 'line', 'polygon', 'polyline', 'rect'].includes(marca))
    .map(([marca, a]) => `<${marca} ${Object.entries(a).map(([k, v]) => atributo(k, v)).join(' ')}/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="${cor}" stroke-width="${TRACO_DOS_ICONES}" stroke-linecap="round" stroke-linejoin="round">${corpo}</svg>`;
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

async function quadro(ctx: CanvasRenderingContext2D, n: NoDoMapa, x: number, y: number, lado: number) {
  const c = n.cores, icone = n.icone;
  ctx.fillStyle = c.fundo;
  retangulo(ctx, { x, y, w: lado, h: lado }, lado * .29);
  ctx.fill();
  const img = icone ? await imagemDoIcone(icone, c.tinta) : null;
  if (img) {
    const i = lado * .6;
    ctx.drawImage(img, x + (lado - i) / 2, y + (lado - i) / 2, i, i);
  } else {
    const m = lado * .32;
    ctx.fillStyle = c.miolo;
    retangulo(ctx, { x: x + (lado - m) / 2, y: y + (lado - m) / 2, w: m, h: m }, 2);
    ctx.fill();
  }
}

function seta(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, tracejada = false) {
  const k = (x2 - x1) * .55;
  ctx.save();
  ctx.strokeStyle = tracejada ? '#C3E7F8' : COR.linha;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  if (tracejada) ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.bezierCurveTo(x1 + k, y1, x2 - k - 8, y2, x2 - 8, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Ponto de saída e a ponta da seta.
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = tracejada ? '#C3E7F8' : COR.ceu;
  ctx.beginPath(); ctx.arc(x1, y1, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = tracejada ? '#C3E7F8' : COR.ceu;
  ctx.beginPath();
  ctx.moveTo(x2, y2); ctx.lineTo(x2 - 10, y2 - 5.5); ctx.quadraticCurveTo(x2 - 7.5, y2, x2 - 10, y2 + 5.5); ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const dataDeHoje = () => new Date().toLocaleDateString('pt-BR');
const nomeDoArquivo = (nome: string) => `mapa-de-conexoes-${nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'processo'}.png`;

/** O PNG do mapa, em alta resolução. */
export async function imagemDoMapa({ processo, local, anteriores, posteriores, semAnterior, semPosterior }: DadosDoMapa): Promise<Blob> {
  await document.fonts?.ready;
  const familia = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  const fonte = (peso: number, tamanho: number) => `${peso} ${tamanho}px ${familia}`;
  const medidor = document.createElement('canvas').getContext('2d')!;

  // 1. As medidas: cada processo ocupa a altura do nome (até 3 linhas) mais a área.
  const larguraTexto = COLUNA - NO_PAD * 2 - ICONE - 12;
  const medir = (item: NoDoMapa): No => {
    medidor.font = fonte(600, 15);
    const nome = quebrar(medidor, item.nome, larguraTexto, 3);
    medidor.font = fonte(500, 12.5);
    const area = quebrar(medidor, item.area ?? '', larguraTexto, 1)[0] ?? '';
    return { item, nome, area, h: Math.max(ICONE, nome.length * 20 + (area ? 18 : 0)) + NO_PAD * 2 };
  };
  const ant = anteriores.map(medir);
  const pos = posteriores.map(medir);
  const VAZIO = 48, ROTULO = 30;
  const alturaDaColuna = (l: No[]) => ROTULO + (l.length ? l.reduce((s, n) => s + n.h, 0) + ENTRE_NOS * (l.length - 1) : VAZIO);
  medidor.font = fonte(700, 19);
  const nomeCentral = quebrar(medidor, processo.nome, CENTRO - 48, 3);
  const alturaCentral = 24 + 16 + 12 + 44 + 12 + nomeCentral.length * 25 + 10 + 18 + 24;
  const alturaDoMapa = Math.max(alturaDaColuna(ant), alturaDaColuna(pos), alturaCentral) + 64;

  const larguraDoMapa = COLUNA * 2 + CENTRO + VAO * 2 + 64;
  const W = larguraDoMapa + MARGEM * 2;
  const TOPO = 118, RODAPE = 64;
  const H = TOPO + alturaDoMapa + RODAPE;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * ESCALA);
  canvas.height = Math.round(H * ESCALA);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(ESCALA, ESCALA);
  ctx.textBaseline = 'alphabetic';

  // 2. Fundo, título e o painel quadriculado.
  ctx.fillStyle = COR.fundo;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = COR.texto;
  ctx.font = fonte(700, 26);
  ctx.fillText('Mapa de conexões', MARGEM, MARGEM + 22);
  ctx.fillStyle = COR.texto2;
  ctx.font = fonte(500, 15);
  ctx.fillText([processo.nome, local].filter(Boolean).join('  ·  '), MARGEM, MARGEM + 50);

  const painel = { x: MARGEM, y: TOPO, w: larguraDoMapa, h: alturaDoMapa };
  ctx.save();
  retangulo(ctx, painel, 18);
  ctx.fillStyle = COR.painel;
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = COR.grade;
  ctx.lineWidth = 1;
  for (let x = painel.x; x < painel.x + painel.w; x += 28) { ctx.beginPath(); ctx.moveTo(x + .5, painel.y); ctx.lineTo(x + .5, painel.y + painel.h); ctx.stroke(); }
  for (let y = painel.y; y < painel.y + painel.h; y += 28) { ctx.beginPath(); ctx.moveTo(painel.x, y + .5); ctx.lineTo(painel.x + painel.w, y + .5); ctx.stroke(); }
  ctx.restore();
  retangulo(ctx, painel, 18);
  ctx.strokeStyle = COR.borda;
  ctx.stroke();

  // 3. As posições: as três partes centradas na altura do painel.
  const xAnt = painel.x + 32, xCen = xAnt + COLUNA + VAO, xPos = xCen + CENTRO + VAO;
  const meio = painel.y + painel.h / 2;
  const central: Caixa = { x: xCen, y: meio - alturaCentral / 2, w: CENTRO, h: alturaCentral };

  const desenharColuna = async (l: No[], x: number, titulo: string, vazio: string, antes: boolean, sem = false) => {
    let y = meio - alturaDaColuna(l) / 2;
    ctx.fillStyle = COR.rotulo;
    ctx.font = fonte(700, 11.5);
    if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0.7px';
    ctx.fillText(`${titulo.toUpperCase()}${l.length ? `  ·  ${l.length}` : ''}`, x, y + 12);
    if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
    y += ROTULO;
    if (!l.length && sem) {
      // Sinalizado "Não possui" (decisão 161): o começo ou o fim da sequência, sem seta.
      const c = { x, y, w: COLUNA, h: VAZIO };
      retangulo(ctx, c, 12);
      ctx.fillStyle = '#F6F7F9'; ctx.fill();
      ctx.strokeStyle = COR.borda; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = COR.texto; ctx.font = fonte(600, 13.5); ctx.textAlign = 'center';
      ctx.fillText(vazio.replace('Nenhum', 'Não possui'), x + COLUNA / 2, y + VAZIO / 2 + 5);
      ctx.textAlign = 'left';
      return;
    }
    if (!l.length) {
      const c = { x, y, w: COLUNA, h: VAZIO };
      ctx.setLineDash([5, 5]);
      retangulo(ctx, c, 12);
      ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fill();
      ctx.strokeStyle = COR.vazio; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = COR.texto2; ctx.font = fonte(500, 13); ctx.textAlign = 'center';
      ctx.fillText(vazio, x + COLUNA / 2, y + VAZIO / 2 + 4.5);
      ctx.textAlign = 'left';
      if (antes) seta(ctx, x + COLUNA, y + VAZIO / 2, central.x, meio, true);
      else seta(ctx, central.x + CENTRO, meio, x, y + VAZIO / 2, true);
      return;
    }
    for (const n of l) {
      const c = { x, y, w: COLUNA, h: n.h };
      // As setas vão por cima dos cartões, para o ponto de saída aparecer inteiro.
      setas.push(antes ? () => seta(ctx, x + COLUNA, c.y + n.h / 2, central.x, meio) : () => seta(ctx, central.x + CENTRO, meio, x, c.y + n.h / 2));
      retangulo(ctx, c, 12);
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.strokeStyle = COR.no; ctx.lineWidth = 1.5; ctx.stroke();
      const blocoTexto = n.nome.length * 20 + (n.area ? 18 : 0);
      await quadro(ctx, n.item, x + NO_PAD, y + (n.h - ICONE) / 2, ICONE);
      let ty = y + (n.h - blocoTexto) / 2 + 15;
      ctx.fillStyle = COR.texto; ctx.font = fonte(600, 15);
      for (const linha of n.nome) { ctx.fillText(linha, x + NO_PAD + ICONE + 12, ty); ty += 20; }
      if (n.area) { ctx.fillStyle = COR.texto2; ctx.font = fonte(500, 12.5); ctx.fillText(n.area, x + NO_PAD + ICONE + 12, ty - 1); }
      y += n.h + ENTRE_NOS;
    }
  };
  const setas: (() => void)[] = [];
  await desenharColuna(ant, xAnt, 'Processos anteriores', semAnterior ? 'Não possui processo anterior' : 'Nenhum processo anterior vinculado', true, semAnterior);
  await desenharColuna(pos, xPos, 'Processos posteriores', semPosterior ? 'Não possui processo posterior' : 'Nenhum processo posterior vinculado', false, semPosterior);
  for (const s of setas) s();

  retangulo(ctx, central, 16);
  ctx.fillStyle = COR.atual; ctx.fill();
  ctx.strokeStyle = COR.ceu; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center';
  let cy = central.y + 24 + 12;
  ctx.fillStyle = COR.escuro; ctx.font = fonte(700, 11.5);
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0.7px';
  ctx.fillText('PROCESSO ATUAL', central.x + CENTRO / 2, cy);
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  cy += 16;
  await quadro(ctx, processo, central.x + (CENTRO - 44) / 2, cy, 44);
  cy += 44 + 12 + 19;
  ctx.fillStyle = COR.texto; ctx.font = fonte(700, 19);
  for (const linha of nomeCentral) { ctx.fillText(linha, central.x + CENTRO / 2, cy); cy += 25; }
  cy += 6;
  const p = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
  ctx.fillStyle = COR.texto2; ctx.font = fonte(500, 13);
  ctx.fillText(`${semAnterior ? 'Sem anterior' : p(ant.length, 'anterior', 'anteriores')} · ${semPosterior ? 'sem posterior' : p(pos.length, 'posterior', 'posteriores')}`, central.x + CENTRO / 2, cy);
  ctx.textAlign = 'left';

  // 4. Rodapé.
  ctx.fillStyle = COR.rotulo; ctx.font = fonte(500, 12.5);
  ctx.fillText(`Gerado no INCFlow em ${dataDeHoje()}`, MARGEM, painel.y + painel.h + 34);

  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('Não foi possível gerar a imagem.');
  return blob;
}

/** Baixa o PNG do mapa (gerado agora ou já pronto, como o da visualização ampliada). */
export async function baixarMapa(dados: DadosDoMapa, pronto?: Blob) {
  const blob = pronto ?? await imagemDoMapa(dados);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeDoArquivo(dados.processo.nome);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
