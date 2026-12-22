// Converte o FluxoSchema (saída da IA, ou a estrutura de um fluxograma importado sem desenho, decisão 222) em XML do draw.io, com os elementos da Biblioteca de Processos (decisão 62).
// Layout em camadas com raias horizontais, para o diagrama sair organizado:
// 1. as setas de volta (laços) são separadas, e o resto vira um fluxo da esquerda para a direita;
// 2. coluna = maior distância desde o início, então toda seta de ida aponta para a direita;
// 3. cada nó ocupa uma trilha (linha) da sua raia: o caminho principal segue reto e os desvios descem;
// 4. as setas passam pelos corredores entre colunas e entre trilhas, nunca por cima de uma caixa.
import { ESTILO_INDICADOR as INDICADORES, LEGENDA_DO_GATEWAY, VISUAIS } from './estilos';
import type { Fluxo, FluxoDesenho } from './schema';

const NO_W = 160;
const CORREDOR = 50; // espaço entre colunas; cresce quando a condição escrita na seta é longa
const TRILHA_H = 140; // pergunta acima do gateway, nó e texto abaixo do evento
const NO_Y = 75; // centro do nó a partir do topo da trilha
const RAIA_TOPO = 60; // etiqueta com o nome da área (a 14 do topo, com 30 de altura)
const RAIA_BASE = 20;
const ESQ = 20;
const RAIA_W_MIN = 800;
const DESLOC_V = [0, -10, 10, -20, 20]; // setas que dividem um corredor ficam lado a lado
const DESLOC_H = [0, 6, -6, 12, -12];

type Seta = { de: string; para: string; rotulo?: string; mensagem?: boolean; volta: boolean; i: number };
type Lado = 'direita' | 'baixo' | 'cima' | 'esquerda';
type Pt = [number, number];
/** Um trecho reto de uma seta: horizontal (y = fixo, x de a até b) ou vertical (x = fixo, y de a até b). */
type Trecho = { h: boolean; fixo: number; a: number; b: number };
/** O caminho de uma seta: de que ponta sai, em que ponta chega, a linha inteira e o custo próprio dela. */
type Rota = { saida: Lado; entrada: Lado; linha: Pt[]; trechos: Trecho[]; proprio: number };
type Caixa = { x1: number; y1: number; x2: number; y2: number; dono?: string };
type Anotacao = NonNullable<Fluxo['anotacoes']>[number];


// O rótulo de uma saída: "Sim"/"Não" viram o indicador de caminho; as saídas do gateway baseado em evento,
// a caixa de "Evento ocorrido"; qualquer outra condição, texto.
type TipoRotulo = 'indicador' | 'evento' | 'texto';
const ehIndicador = (rotulo: string) => !!INDICADORES[rotulo.toLowerCase()];
const larguraRotulo = (rotulo: string, tipo: TipoRotulo) =>
  tipo === 'indicador' ? Math.max(56, rotulo.length * 8 + 16) : tipo === 'evento' ? Math.min(170, Math.max(80, Math.ceil(rotulo.length * 6.5) + 18)) : Math.min(150, rotulo.length * 7 + 8);

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Os textos vão em células com html=1: escapados também como HTML, para "<b>" num nome (de arquivo importado,
// por exemplo) aparecer como texto e nunca virar marcação.
const textoDaCelula = (s: string) => esc(esc(s));

function agrupar<T>(itens: T[], chave: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of itens) m.set(chave(x), [...(m.get(chave(x)) ?? []), x]);
  return m;
}

/**
 * `opcoes.biblioteca`: com a do INCFlow (o padrão), o desenho sai no padrão INC; com `nenhuma`, nas formas BPMN
 * padrão do draw.io, sem as cores e a fonte do INCFlow (decisão 223). As posições são as mesmas.
 */
export function gerarXml(fluxo: FluxoDesenho, opcoes: { biblioteca?: 'inc' | 'nenhuma' } = {}): string {
  // No INCFlow, início e fim mostram a palavra no círculo, como na biblioteca; o texto vai embaixo.
  const {
    ESTILO_NO, CIRCULO, ESTILO_TEXTO_EVENTO, COR_TEXTO_EVENTO, COR_TEXTO_PADRAO, ESTILO_RAIA, ESTILO_RAIA_NOME, ESTILO_SETA, ESTILO_SETA_SECUNDARIA, ESTILO_MENSAGEM,
    ESTILO_INDICADOR, ESTILO_EVENTO_OCORRIDO, ESTILO_ROTULO, ESTILO_GATEWAY_X, ESTILO_PERGUNTA, ESTILO_LEGENDA, ESTILO_NOTA, ESTILO_ALERTA, ESTILO_ALERTA_ICONE, ESTILO_LIGACAO_NOTA,
  } = VISUAIS[opcoes.biblioteca ?? 'inc'];
  const raias = fluxo.raias.length ? fluxo.raias : [{ id: 'r1', area: 'Processo' }];
  const iRaia = new Map(raias.map((r, i) => [r.id, i]));
  const no = new Map<string, FluxoDesenho['nos'][number]>();
  for (const n of fluxo.nos) if (!no.has(n.id)) no.set(n.id, n);
  const nos = [...no.values()];
  const raiaDe = (id: string) => iRaia.get(no.get(id)!.raia) ?? 0;
  // Eventos mostram o texto embaixo do círculo; início e fim só quando ele diz mais que "Início"/"Fim".
  const textoAbaixo = (id: string) => {
    const n = no.get(id)!, texto = n.texto.trim().toLowerCase();
    if (n.tipo === 'tarefa' || n.tipo.startsWith('gateway')) return false;
    return !!texto && texto !== CIRCULO[n.tipo]?.toLowerCase();
  };
  const setas: Seta[] = fluxo.conexoes
    .filter((c) => no.has(c.de) && no.has(c.para) && c.de !== c.para)
    .map((c, i) => ({ ...c, volta: false, i }));
  const saidas = agrupar(setas, (s) => s.de);
  const entradas = agrupar(setas, (s) => s.para);
  const anotacoes = agrupar((fluxo.anotacoes ?? []).filter((a) => no.has(a.no)), (a) => a.no);
  const ida = (id: string, m: Map<string, Seta[]>) => (m.get(id) ?? []).filter((s) => !s.volta);
  const tipoRotulo = (s: Seta): TipoRotulo => (ehIndicador(s.rotulo!.trim()) ? 'indicador' : no.get(s.de)!.tipo === 'gateway_evento' ? 'evento' : 'texto');

  // 1. Laços: busca em profundidade a partir dos inícios; seta para um nó que ainda está na pilha é de volta.
  const estado = new Map<string, 'pilha' | 'feito'>();
  const visitar = (id: string) => {
    estado.set(id, 'pilha');
    for (const s of saidas.get(id) ?? []) {
      const e = estado.get(s.para);
      if (e === 'pilha') s.volta = true;
      else if (!e) visitar(s.para);
    }
    estado.set(id, 'feito');
  };
  const inicios = nos.filter((n) => n.tipo.startsWith('inicio') || !entradas.has(n.id));
  for (const n of [...inicios, ...nos]) if (!estado.has(n.id)) visitar(n.id);

  // 2. Colunas: maior distância desde o início, em ordem topológica (sem as setas de volta).
  const col = new Map(nos.map((n) => [n.id, 0]));
  const falta = new Map(nos.map((n) => [n.id, ida(n.id, entradas).length]));
  const ordem = nos.filter((n) => falta.get(n.id) === 0).map((n) => n.id);
  for (let k = 0; k < ordem.length; k++) {
    for (const s of ida(ordem[k], saidas)) {
      col.set(s.para, Math.max(col.get(s.para)!, col.get(ordem[k])! + 1));
      falta.set(s.para, falta.get(s.para)! - 1);
      if (falta.get(s.para) === 0) ordem.push(s.para);
    }
  }
  // Nó sem entrada (ex.: link vindo de outro processo) fica logo antes de quem ele alimenta.
  for (const n of nos) {
    const prox = ida(n.id, saidas);
    if (!ida(n.id, entradas).length && prox.length) col.set(n.id, Math.max(0, Math.min(...prox.map((s) => col.get(s.para)!)) - 1));
  }
  const maxCol = Math.max(0, ...col.values());

  // 3. Trilhas: cada nó vai para a primeira trilha livre a partir da trilha do antecessor na mesma raia.
  // A anotação reserva a célula logo abaixo do nó.
  const ocupado = new Set<string>();
  const cel = (r: number, c: number, t: number) => `${r}:${c}:${t}`;
  const trilha = new Map<string, number>();
  for (let c = 0; c <= maxCol; c++) {
    const daColuna = nos
      .filter((n) => col.get(n.id) === c)
      .map((n) => {
        const ant = ida(n.id, entradas).find((s) => raiaDe(s.de) === raiaDe(n.id));
        return { n, pref: ant ? trilha.get(ant.de) ?? 0 : 0, ordem: ant ? ant.i : Infinity };
      })
      .sort((a, b) => a.pref - b.pref || a.ordem - b.ordem);
    for (const { n, pref } of daColuna) {
      const r = raiaDe(n.id);
      const altura = 1 + (anotacoes.get(n.id)?.length ?? 0);
      let t = pref;
      while (Array.from({ length: altura }, (_, k) => cel(r, c, t + k)).some((k) => ocupado.has(k))) t++;
      for (let k = 0; k < altura; k++) ocupado.add(cel(r, c, t + k));
      trilha.set(n.id, t);
    }
  }

  // 4. Geometria.
  const trilhas = raias.map((_, r) =>
    Math.max(1, ...nos.filter((n) => raiaDe(n.id) === r).map((n) => trilha.get(n.id)! + 1 + (anotacoes.get(n.id)?.length ?? 0))),
  );
  const topo: number[] = [];
  const linhas: { r: number; t: number }[] = []; // todas as trilhas, de cima para baixo
  let yRaia = 0;
  raias.forEach((_, r) => {
    topo.push(yRaia);
    yRaia += RAIA_TOPO + trilhas[r] * TRILHA_H + RAIA_BASE;
    for (let t = 0; t < trilhas[r]; t++) linhas.push({ r, t });
  });
  const linhaGlobal = (r: number, t: number) => linhas.findIndex((l) => l.r === r && l.t === t);
  const folga = Array.from({ length: maxCol + 1 }, () => CORREDOR);
  for (const s of setas) {
    const rotulo = s.rotulo?.trim();
    // O rótulo vai sobre o começo da seta: o corredor depois do nó alarga para ele caber antes da primeira dobra.
    if (rotulo) folga[col.get(s.de)!] = Math.max(folga[col.get(s.de)!], larguraRotulo(rotulo, tipoRotulo(s)) + 30);
  }
  const centros: number[] = [];
  for (let c = 0, x = ESQ + CORREDOR / 2 + NO_W / 2; c <= maxCol; x += NO_W + folga[c++]) centros.push(x);
  const largura = Math.max(RAIA_W_MIN, centros[maxCol] + NO_W / 2 + CORREDOR / 2 + ESQ);
  const cx = (c: number) => centros[c];
  const cyRel = (t: number) => RAIA_TOPO + t * TRILHA_H + NO_Y;
  const cy = (r: number, t: number) => topo[r] + cyRel(t);
  // Trecho vertical entre a coluna c e a c+1, a meio corredor padrão antes da próxima caixa.
  const corredorX = (c: number) => (c < 0 ? ESQ : cx(c) + NO_W / 2 + folga[c] - CORREDOR / 2);
  const canalY = (r: number, t: number) => topo[r] + RAIA_TOPO + t * TRILHA_H; // entre a trilha t-1 e a t

  // 5. Rotas das setas (decisão 258). Cada seta tem a sua saída, o seu caminho e a sua chegada: duas setas nunca
  // dividem um trecho de linha, e cada ponta de um nó (direita, cima, baixo; esquerda na chegada) serve a uma seta só.
  // Para cada seta há vários caminhos possíveis (reto, em L, pelo corredor, pelo canal entre as trilhas); vale o de
  // menor custo: menos dobras, sem passar por cima de caixa, sem cruzar e sem encostar nas setas já traçadas.
  const centro = (id: string): Pt => [cx(col.get(id)!), cy(raiaDe(id), trilha.get(id)!)];
  const porta = (id: string, lado: Lado): Pt => {
    const [x, y] = centro(id), { w, h } = ESTILO_NO[no.get(id)!.tipo];
    return lado === 'direita' ? [x + w / 2, y] : lado === 'esquerda' ? [x - w / 2, y] : lado === 'cima' ? [x, y - h / 2] : [x, y + h / 2];
  };
  const linhaDe = (id: string) => linhaGlobal(raiaDe(id), trilha.get(id)!);
  // O que uma seta não pode atravessar: os nós, o texto embaixo dos eventos, as anotações e a etiqueta de cada raia.
  const caixas: Caixa[] = [];
  for (const n of nos) {
    const [x, y] = centro(n.id), { w, h } = ESTILO_NO[n.tipo];
    caixas.push({ x1: x - w / 2, y1: y - h / 2, x2: x + w / 2, y2: y + h / 2, dono: n.id });
    if (textoAbaixo(n.id)) caixas.push({ x1: x - 75, y1: y + h / 2 + 3, x2: x + 75, y2: y + h / 2 + 33 });
  }
  for (const [idNo, lista] of anotacoes) {
    const [r, c, t] = [raiaDe(idNo), col.get(idNo)!, trilha.get(idNo)!];
    lista.forEach((_, k) => { const y = topo[r] + RAIA_TOPO + (t + 1 + k) * TRILHA_H; caixas.push({ x1: cx(c) - 80, y1: y + 15, x2: cx(c) + 80, y2: y + TRILHA_H - 10 }); });
  }
  raias.forEach((_, r) => caixas.push({ x1: 16, y1: topo[r] + 9, x2: 216, y2: topo[r] + 49 }));

  const trechosDe = (linha: Pt[]): Trecho[] | null => {
    const lista: Trecho[] = [];
    for (let i = 0; i + 1 < linha.length; i++) {
      const [p, q] = [linha[i], linha[i + 1]];
      if (Math.abs(p[1] - q[1]) < 0.5) lista.push({ h: true, fixo: p[1], a: p[0], b: q[0] });
      else if (Math.abs(p[0] - q[0]) < 0.5) lista.push({ h: false, fixo: p[0], a: p[1], b: q[1] });
      else return null; // trecho inclinado: caminho inválido
    }
    return lista;
  };
  const corta = (t: Trecho, c: Caixa, m = 4) => (t.h
    ? t.fixo > c.y1 - m && t.fixo < c.y2 + m && Math.max(t.a, t.b) > c.x1 - m && Math.min(t.a, t.b) < c.x2 + m
    : t.fixo > c.x1 - m && t.fixo < c.x2 + m && Math.max(t.a, t.b) > c.y1 - m && Math.min(t.a, t.b) < c.y2 + m);
  /** Quanto dois trechos paralelos andam juntos (encostados ou a menos de 5 de distância). */
  const junto = (t: Trecho, u: Trecho) => (t.h !== u.h || Math.abs(t.fixo - u.fixo) >= 5 ? 0 : Math.max(0, Math.min(Math.max(t.a, t.b), Math.max(u.a, u.b)) - Math.max(Math.min(t.a, t.b), Math.min(u.a, u.b))));
  const cruza = (t: Trecho, u: Trecho) => {
    if (t.h === u.h) return false;
    const [hz, vt] = t.h ? [t, u] : [u, t];
    return vt.fixo > Math.min(hz.a, hz.b) + 1 && vt.fixo < Math.max(hz.a, hz.b) - 1 && hz.fixo > Math.min(vt.a, vt.b) + 1 && hz.fixo < Math.max(vt.a, vt.b) - 1;
  };

  const rotas = new Map<number, Rota>();
  // Quantas setas saem e quantas chegam por cada ponta de cada nó.
  const pontas = new Map<string, { sai: number; entra: number }>();
  const ponta = (id: string, lado: Lado) => { const k = `${id}|${lado}`; let p = pontas.get(k); if (!p) pontas.set(k, (p = { sai: 0, entra: 0 })); return p; };
  const colocar = (s: Seta, r: Rota) => { rotas.set(s.i, r); ponta(s.de, r.saida).sai++; ponta(s.para, r.entrada).entra++; };
  const tirar = (s: Seta) => { const r = rotas.get(s.i); if (!r) return; rotas.delete(s.i); ponta(s.de, r.saida).sai--; ponta(s.para, r.entrada).entra--; };
  const canal = (g: number, abaixo: boolean) => { const { r, t } = linhas[g]; const tt = abaixo ? t + 1 : t; return { y: canalY(r, tt), chave: `h${r}:${tt}` }; };

  type Recurso = { i: number; h: boolean; desloc: number[] }; // o trecho `i` do caminho anda num corredor ou num canal: pode deslocar
  type Candidato = { saida: Lado; entrada: Lado; pts: Pt[]; rec: Recurso[] };

  function candidatos(s: Seta): Candidato[] {
    const [cu, cv, gu, gv] = [col.get(s.de)!, col.get(s.para)!, linhaDe(s.de), linhaDe(s.para)];
    const [xs, ys] = centro(s.de), [xt, yt] = centro(s.para);
    const lista: Candidato[] = [];
    const add = (saida: Lado, entrada: Lado, pts: Pt[], rec: Recurso[] = []) => lista.push({ saida, entrada, pts, rec });
    const V = (i: number): Recurso => ({ i, h: false, desloc: DESLOC_V });
    const H = (i: number): Recurso => ({ i, h: true, desloc: DESLOC_H });
    const K = corredorX;
    const vindoDe = (y: number): Lado => (y < yt ? 'cima' : 'baixo'); // chega ao destino a partir de um canal
    const doDestino = [canal(gv, false), canal(gv, true)];
    if (cv > cu) {
      // Sai pela direita: reto; pelo corredor (logo depois da origem ou logo antes do destino); em L, chegando por cima ou por baixo.
      if (gu === gv) add('direita', 'esquerda', []);
      else {
        for (const k of new Set([cu, cv - 1])) add('direita', 'esquerda', [[K(k), ys], [K(k), yt]], [V(1)]);
        add('direita', vindoDe(ys), [[xt, ys]]);
      }
      // …ou pelo corredor e por um canal entre as trilhas, quando o caminho direto está ocupado.
      for (const q of [...doDestino, canal(gu, true), canal(gu, false)]) {
        if (cv - 1 > cu) add('direita', 'esquerda', [[K(cu), ys], [K(cu), q.y], [K(cv - 1), q.y], [K(cv - 1), yt]], [V(1), H(2), V(3)]);
        add('direita', vindoDe(q.y), [[K(cu), ys], [K(cu), q.y], [xt, q.y]], [V(1), H(2)]);
      }
    }
    for (const saida of ['baixo', 'cima'] as const) {
      const q = canal(gu, saida === 'baixo');
      // Sai por baixo ou por cima: em L até a linha do destino; reto, se o destino está na mesma coluna.
      if (cv > cu && gu !== gv) add(saida, 'esquerda', [[xs, yt]]);
      if (cv === cu && gu !== gv) add(saida, vindoDe(ys), []);
      // …ou pelo canal ao lado da origem: até o corredor antes do destino, ou até a coluna do destino.
      add(saida, 'esquerda', [[xs, q.y], [K(cv - 1), q.y], [K(cv - 1), yt]], [H(1), V(2)]);
      if (cv !== cu) add(saida, vindoDe(q.y), [[xs, q.y], [xt, q.y]], [H(1)]);
      for (const q2 of doDestino) {
        if (q2.chave === q.chave) continue;
        for (const k of new Set([cv > cu ? cu : cu - 1, cv - 1, cv])) add(saida, vindoDe(q2.y), [[xs, q.y], [K(k), q.y], [K(k), q2.y], [xt, q2.y]], [H(1), V(2), H(3)]);
      }
    }
    return lista;
  }

  /** O que o trecho custa frente às outras setas: anda junto com alguma (o pior), cruza alguma, passa por cima de uma caixa. */
  function conflitos(t: Trecho, i: number, primeiro: boolean, ultimo: boolean, s: Seta, comCaixas = true) {
    let juntos = 0, cruzes = 0, batidas = 0;
    for (const [j, r] of rotas) {
      if (j === i) continue;
      for (const u of r.trechos) { juntos += junto(t, u); if (cruza(t, u)) cruzes++; }
    }
    // O primeiro trecho sai da própria origem e o último chega no próprio destino: essas duas caixas não contam para eles.
    if (comCaixas) for (const c of caixas) if (!(primeiro && c.dono === s.de) && !(ultimo && c.dono === s.para) && corta(t, c)) batidas++;
    return { juntos, cruzes, batidas };
  }

  function avaliar(s: Seta, cand: Candidato): Rota | null {
    const linha: Pt[] = [porta(s.de, cand.saida), ...cand.pts.map((p): Pt => [p[0], p[1]]), porta(s.para, cand.entrada)];
    // Cada trecho de corredor ou de canal escolhe a faixa livre: a que menos encosta, cruza ou bate.
    for (const rec of cand.rec) {
      const [p, q] = [linha[rec.i], linha[rec.i + 1]];
      const base = rec.h ? p[1] : p[0];
      let melhor = 0, menor = Infinity;
      for (const d of rec.desloc) {
        const t: Trecho = rec.h ? { h: true, fixo: base + d, a: p[0], b: q[0] } : { h: false, fixo: base + d, a: p[1], b: q[1] };
        const c = conflitos(t, s.i, false, false, s);
        const custo = c.juntos * 10 + c.cruzes * 30 + c.batidas * 1000 + Math.abs(d) / 100;
        if (custo < menor) { menor = custo; melhor = d; }
      }
      if (rec.h) { p[1] = base + melhor; q[1] = base + melhor; } else { p[0] = base + melhor; q[0] = base + melhor; }
    }
    const trechos = trechosDe(linha);
    if (!trechos || trechos.some((t) => Math.abs(t.a - t.b) < 8)) return null;
    // Sai para fora da origem e chega para dentro do destino; nenhum trecho volta por cima do anterior.
    const [ini, fim] = [trechos[0], trechos[trechos.length - 1]];
    if (cand.saida === 'direita' ? !(ini.h && ini.b > ini.a) : cand.saida === 'baixo' ? !(!ini.h && ini.b > ini.a) : !(!ini.h && ini.b < ini.a)) return null;
    if (cand.entrada === 'esquerda' ? !(fim.h && fim.b > fim.a) : cand.entrada === 'cima' ? !(!fim.h && fim.b > fim.a) : !(!fim.h && fim.b < fim.a)) return null;
    for (let i = 0; i + 1 < trechos.length; i++) if (trechos[i].h === trechos[i + 1].h) return null;

    // O custo próprio do caminho: dobras, comprimento, caixas no meio e as preferências.
    let proprio = (trechos.length - 1) * 10 + trechos.reduce((a, t) => a + Math.abs(t.a - t.b), 0) / 40;
    trechos.forEach((t, i) => { for (const c of caixas) if (!(i === 0 && c.dono === s.de) && !(i === trechos.length - 1 && c.dono === s.para) && corta(t, c)) proprio += 1000; });
    // A ponta de baixo de um evento tem o texto dele.
    for (const [id, lado] of [[s.de, cand.saida], [s.para, cand.entrada]] as const) if (lado === 'baixo' && textoAbaixo(id)) proprio += 800;
    // Preferências: o retorno sai por baixo; a tarefa e o evento saem pela direita; a chegada é pela esquerda.
    if (s.volta) proprio += cand.saida === 'baixo' ? 0 : cand.saida === 'cima' ? 2 : 6;
    else if (!no.get(s.de)!.tipo.startsWith('gateway') && cand.saida !== 'direita') proprio += 4;
    if (cand.entrada !== 'esquerda') proprio += 3;
    // O rótulo vai sobre o primeiro trecho: precisa caber antes da primeira dobra.
    const rotulo = s.rotulo?.trim();
    if (rotulo && trechos.length > 1) {
      // Na horizontal, a largura do rótulo; na vertical, a altura dele (a caixa de "Sim"/"Não" é mais alta que o texto solto).
      const precisa = ini.h ? larguraRotulo(rotulo, tipoRotulo(s)) + 14 : tipoRotulo(s) === 'texto' ? 24 : 34;
      if (Math.abs(ini.a - ini.b) < precisa) proprio += 60;
    }
    const r: Rota = { saida: cand.saida, entrada: cand.entrada, linha, trechos, proprio };
    return r;
  }

  /** O custo de um caminho agora: o próprio, mais o que ele encosta e cruza nas outras setas e as pontas que divide. */
  function custoDe(s: Seta, r: Rota, colocada: boolean) {
    let custo = r.proprio;
    for (const t of r.trechos) { const c = conflitos(t, s.i, false, false, s, false); custo += (c.juntos > 0 ? 300 + c.juntos : 0) + c.cruzes * 30; }
    // Cada ponta serve a uma seta só (a própria seta, se já está colocada, conta uma vez). Quando o nó tem mais setas
    // do que pontas, o que menos atrapalha é juntar duas chegadas; duas saídas na mesma ponta custam mais; saída e
    // chegada na mesma ponta, só em último caso.
    const [ps, pe, eu] = [ponta(s.de, r.saida), ponta(s.para, r.entrada), colocada ? 1 : 0];
    custo += (ps.sai - eu > 0 ? 500 : 0) + (ps.entra > 0 ? 2000 : 0) + (pe.entra - eu > 0 ? 150 : 0) + (pe.sai > 0 ? 2000 : 0);
    return custo;
  }

  function tracar(s: Seta) {
    let melhor: Rota | null = null;
    let menor = Infinity;
    for (const cand of candidatos(s)) {
      const r = avaliar(s, cand);
      const custo = r ? custoDe(s, r, false) : Infinity;
      if (r && custo < menor) { melhor = r; menor = custo; }
    }
    // Sempre há um caminho; se nenhum passar na conferência (desenho muito apertado), vale o reto ou o do corredor.
    if (!melhor) {
      const [ys, yt, k] = [centro(s.de)[1], centro(s.para)[1], corredorX(col.get(s.para)! > col.get(s.de)! ? col.get(s.de)! : col.get(s.para)! - 1)];
      const linha: Pt[] = [porta(s.de, 'direita'), ...(ys === yt && col.get(s.para)! > col.get(s.de)! ? [] : [[k, ys], [k, yt]] as Pt[]), porta(s.para, 'esquerda')];
      melhor = { saida: 'direita', entrada: 'esquerda', linha, trechos: trechosDe(linha) ?? [], proprio: 9999 };
    }
    colocar(s, melhor);
  }

  // Quem escolhe primeiro: as saídas das decisões (cada uma fica com uma ponta do losango), depois as setas mais
  // curtas (a reta fica com a ponta da direita); os retornos, por último.
  const distancia = (s: Seta) => Math.abs(col.get(s.para)! - col.get(s.de)!) + Math.abs(linhaDe(s.para) - linhaDe(s.de));
  const deDecisao = (s: Seta) => ((saidas.get(s.de)?.length ?? 0) > 1 ? 0 : 1);
  const ordemDeTracado = [...setas].sort((a, b) => Number(a.volta) - Number(b.volta) || deDecisao(a) - deDecisao(b) || distancia(a) - distancia(b) || a.i - b.i);
  for (const s of ordemDeTracado) tracar(s);

  // Setas que chegam no mesmo nó (ou saem do mesmo nó) disputam as pontas e o espaço: a ordem em que escolhem muda o
  // resultado. Para cada grupo pequeno, testa todas as ordens e fica com a de menor custo total.
  const custoAtual = (s: Seta) => custoDe(s, rotas.get(s.i)!, true);
  const permutacoes = <T,>(l: T[]): T[][] => (l.length <= 1 ? [l] : l.flatMap((x, i) => permutacoes([...l.slice(0, i), ...l.slice(i + 1)]).map((p) => [x, ...p])));
  const grupos = [...entradas.values(), ...saidas.values()].filter((g) => g.length >= 2 && g.length <= 4);
  for (let vez = 0; vez < 2; vez++) {
    for (const grupo of grupos) {
      const total = () => grupo.reduce((a, s) => a + custoAtual(s), 0);
      let melhorTotal = total();
      let melhores = grupo.map((s) => rotas.get(s.i)!);
      for (const ordem of permutacoes(grupo)) {
        for (const s of grupo) tirar(s);
        for (const s of ordem) tracar(s);
        const t = total();
        if (t < melhorTotal - 0.01) { melhorTotal = t; melhores = grupo.map((s) => rotas.get(s.i)!); }
      }
      for (const s of grupo) tirar(s);
      grupo.forEach((s, i) => colocar(s, melhores[i]));
    }
  }

  // 6. XML.
  const celulas: string[] = [];
  raias.forEach((r, i) => {
    const altura = RAIA_TOPO + trilhas[i] * TRILHA_H + RAIA_BASE;
    // A etiqueta termina antes do primeiro corredor de setas (x = 230); nome longo quebra em duas linhas, com letra menor.
    const wCheia = Math.ceil(r.area.length * 8.2) + 28;
    const longo = wCheia > 200;
    const [wNome, hNome] = longo ? [200, 40] : [Math.max(110, wCheia), 30];
    celulas.push(
      `<mxCell id="raia_${i}" value="" style="${ESTILO_RAIA}" vertex="1" parent="1"><mxGeometry x="0" y="${topo[i]}" width="${largura}" height="${altura}" as="geometry"/></mxCell>`,
      `<mxCell id="raia_${i}_nome" value="${textoDaCelula(r.area)}" style="${ESTILO_RAIA_NOME}${longo ? 'fontSize=11;arcSize=40;' : ''}" vertex="1" parent="raia_${i}"><mxGeometry x="16" y="${longo ? 9 : 14}" width="${wNome}" height="${hNome}" as="geometry"/></mxCell>`,
    );
  });

  // O gateway exclusivo tem dois desenhos (decisão 258): o losango simples para a decisão de sim ou não, e o do "X"
  // quando alguma saída leva o nome de uma alternativa ("Pix", "Boleto") em vez de "Sim" ou "Não".
  const entreAlternativas = (n: FluxoDesenho['nos'][number]) =>
    n.tipo === 'gateway_exclusivo' && (saidas.get(n.id) ?? []).some((s) => !!s.rotulo?.trim() && !ehIndicador(s.rotulo.trim()));
  for (const n of nos) {
    const e = ESTILO_NO[n.tipo];
    const texto = n.texto.trim();
    const id = `n_${esc(n.id)}`;
    const [c, t] = [col.get(n.id)!, trilha.get(n.id)!];
    const [x, y] = [cx(c) - e.w / 2, cyRel(t) - e.h / 2];
    // O texto embaixo do início/fim é filho do círculo: move junto quando a pessoa arrasta.
    const circulo = CIRCULO[n.tipo];
    celulas.push(
      `<mxCell id="${id}" value="${textoDaCelula(n.tipo.startsWith('gateway') ? '' : circulo ?? texto)}" style="${entreAlternativas(n) ? ESTILO_GATEWAY_X : e.estilo}" vertex="1" parent="raia_${raiaDe(n.id)}"><mxGeometry x="${x}" y="${y}" width="${e.w}" height="${e.h}" as="geometry"/></mxCell>`,
    );
    if (circulo && textoAbaixo(n.id))
      celulas.push(
        `<mxCell id="t_${esc(n.id)}" value="${textoDaCelula(texto)}" style="${ESTILO_TEXTO_EVENTO}fontColor=${COR_TEXTO_EVENTO[n.tipo] ?? COR_TEXTO_PADRAO};" vertex="1" parent="${id}"><mxGeometry x="${(e.w - 150) / 2}" y="${e.h + 3}" width="150" height="30" as="geometry"/></mxCell>`,
      );
  }

  // O rótulo de cada saída fica no primeiro trecho da própria seta, que não é de mais ninguém. "Sim", "Não" e as
  // caixas de "Evento ocorrido" vão sobre a linha; a condição escrita, ao lado dela.
  type Rotulo = { s: Seta; texto: string; tipo: TipoRotulo; w: number; h: number; dx: number; dy: number; naChegada: boolean };
  const rotulos: Rotulo[] = [];
  for (const s of setas) {
    const texto = s.rotulo?.trim();
    if (!texto) continue;
    const { saida } = rotas.get(s.i)!;
    const tipo = tipoRotulo(s);
    const w = larguraRotulo(texto, tipo);
    const h = tipo === 'texto' ? (w >= 150 ? 34 : 18) : tipo === 'evento' && Math.ceil(texto.length * 6.5) + 18 > 170 ? 38 : 24;
    const sobre = tipo !== 'texto';
    const [dx, dy] = saida === 'direita' ? (sobre ? [8, -h / 2] : [4, -h - 4]) : saida === 'baixo' ? (sobre ? [-w / 2, 6] : [6, 4]) : sobre ? [-w / 2, -h - 6] : [6, -h - 4];
    rotulos.push({ s, texto, tipo, w, h, dx, dy, naChegada: false });
  }
  // Só quando duas saídas do mesmo nó tiveram de dividir a ponta (mais saídas do que pontas livres): os rótulos
  // cairiam no mesmo lugar, e cada um vai para a chegada da sua seta.
  for (const a of rotulos) for (const b of rotulos) {
    if (a === b || a.s.de !== b.s.de || rotas.get(a.s.i)!.saida !== rotas.get(b.s.i)!.saida) continue;
    a.naChegada = b.naChegada = true;
  }
  const rotuloDe = new Map(rotulos.map((r) => [r.s.i, r]));
  const X_DA_PORTA: Record<Lado, string> = { direita: 'X=1;%Y=0.5;', esquerda: 'X=0;%Y=0.5;', cima: 'X=0.5;%Y=0;', baixo: 'X=0.5;%Y=1;' };
  const caixasDosRotulos: Caixa[] = [];

  for (const s of setas) {
    const { saida, entrada, linha } = rotas.get(s.i)!;
    const portasDaSeta = `exit${X_DA_PORTA[saida].replace('%', 'exit')}exitDx=0;exitDy=0;entry${X_DA_PORTA[entrada].replace('%', 'entry')}entryDx=0;entryDy=0;`;
    const pontos = linha.slice(1, -1);
    const pts = pontos.length ? `<Array as="points">${pontos.map(([x, y]) => `<mxPoint x="${x}" y="${y}"/>`).join('')}</Array>` : '';
    celulas.push(
      `<mxCell id="c_${s.i}" value="" style="${s.mensagem ? ESTILO_MENSAGEM : s.volta ? ESTILO_SETA_SECUNDARIA : ESTILO_SETA}${portasDaSeta}" edge="1" parent="1" source="n_${esc(s.de)}" target="n_${esc(s.para)}"><mxGeometry relative="1" as="geometry">${pts}</mxGeometry></mxCell>`,
    );
    const r = rotuloDe.get(s.i);
    if (!r) continue;
    const { texto: rotulo, tipo, w, h } = r;
    // As saídas do gateway baseado em evento alternam as três caixas de "Evento ocorrido" (azul, amarela, neutra).
    const estilo = tipo === 'indicador' ? ESTILO_INDICADOR[rotulo.toLowerCase()]
      : tipo === 'evento' ? ESTILO_EVENTO_OCORRIDO[Math.max(0, (saidas.get(s.de) ?? []).indexOf(s)) % ESTILO_EVENTO_OCORRIDO.length]
      : ESTILO_ROTULO;
    // Junto da saída (x=-1) ou, quando dividiria o lugar com outra saída, junto da chegada (x=1): à esquerda
    // do destino e acima da seta; se a seta entra por cima ou por baixo, ao lado da ponta.
    const [pos, dx, dy] = !r.naChegada ? [-1, r.dx, r.dy] : entrada === 'esquerda' ? [1, -w - 8, -h - 4] : entrada === 'cima' ? [1, 6, -h - 8] : [1, 6, 8];
    const ancora = pos < 0 ? linha[0] : linha[linha.length - 1];
    caixasDosRotulos.push({ x1: ancora[0] + dx, y1: ancora[1] + dy, x2: ancora[0] + dx + w, y2: ancora[1] + dy + h });
    celulas.push(
      `<mxCell id="c_${s.i}_rotulo" value="${textoDaCelula(rotulo)}" style="${estilo}" vertex="1" connectable="0" parent="c_${s.i}"><mxGeometry x="${pos}" width="${w}" height="${h}" relative="1" as="geometry"><mxPoint x="${dx}" y="${dy}" as="offset"/></mxGeometry></mxCell>`,
    );
  }

  // A pergunta do gateway é um texto à parte (a "Condição do gateway" da biblioteca), filho do losango: acompanha
  // quando o losango é arrastado, mas pode ser movido sozinho, e deixa as quatro pontas livres para as setas.
  // Fica acima do losango; se uma seta usa a ponta de cima (ou algo já ocupa o lugar), vai para o canto mais livre.
  const todosOsTrechos = [...rotas.values()].flatMap((r) => r.trechos);
  const textosSoltos: Caixa[] = []; // as perguntas e as legendas já postas: uma não cai em cima da outra
  type Medida = { w: number; tw: number; h: number };
  type Lugar = { x: number; y: number; alinha: 'center' | 'left' | 'right'; vertical: 'bottom' | 'top'; m: Medida };
  /** A caixa de um texto de `n` letras numa largura `w`: quanto o texto ocupa de fato (`tw`) e a altura, pelas linhas. */
  const medir = (n: number, w: number, letra: number, linha: number): Medida => ({ w, tw: Math.min(w, Math.ceil(n * letra) + 4), h: Math.ceil((n * letra) / (w - 10)) * linha + 4 });
  /** Os quatro cantos do losango, perto e mais afastados (quando o rótulo de uma saída por cima ou por baixo ocupa o canto). */
  const cantos = (x: number, y: number, medida: (w: number) => Medida, larguras: [number, number], ordem: ('acima-esq' | 'acima-dir' | 'abaixo-esq' | 'abaixo-dir')[]) =>
    ([[larguras[0], 14], [larguras[1], 34]] as const).flatMap(([w, afasta]) => ordem.map((canto): Lugar => {
      const m = medida(w), acima = canto.startsWith('acima'), esq = canto.endsWith('esq');
      return { x: esq ? x - afasta - w : x + afasta, y: acima ? y - 20 - m.h : y + 20, alinha: esq ? 'right' : 'left', vertical: acima ? 'bottom' : 'top', m };
    }));
  /** Escolhe, entre os lugares (em ordem de preferência), o primeiro que não cai sobre seta, caixa, rótulo ou outro texto. */
  function acomodar(id: string, lugares: Lugar[]) {
    const r = raiaDe(id);
    const [limiteDeCima, limiteDeBaixo] = [topo[r] + 4, topo[r] + RAIA_TOPO + trilhas[r] * TRILHA_H + RAIA_BASE - 4];
    let melhor = lugares[0], menor = Infinity, justa: Caixa | null = null;
    lugares.forEach((l, i) => {
      // Só o pedaço da caixa que o texto ocupa de fato (ele encosta no losango, pelo alinhamento).
      const x1 = l.alinha === 'center' ? l.x + (l.m.w - l.m.tw) / 2 : l.alinha === 'right' ? l.x + l.m.w - l.m.tw : l.x;
      const c: Caixa = { x1, y1: l.y, x2: x1 + l.m.tw, y2: l.y + l.m.h };
      let custo = i;
      for (const t of todosOsTrechos) if (corta(t, c, 2)) custo += 100;
      for (const o of [...caixas, ...caixasDosRotulos, ...textosSoltos]) if (o.dono !== id && c.x1 < o.x2 + 2 && o.x1 < c.x2 + 2 && c.y1 < o.y2 + 2 && o.y1 < c.y2 + 2) custo += 100;
      if (c.y1 < limiteDeCima || c.y2 > limiteDeBaixo || c.x1 < 4 || c.x2 > largura - 4) custo += 100;
      if (custo < menor) { menor = custo; melhor = l; justa = c; }
    });
    if (justa) textosSoltos.push(justa);
    return melhor;
  }
  const textoSolto = (id: string, prefixo: string, texto: string, estilo: string, l: Lugar) => {
    const [x, y] = centro(id), e = ESTILO_NO[no.get(id)!.tipo];
    celulas.push(
      `<mxCell id="${prefixo}_${esc(id)}" value="${textoDaCelula(texto)}" style="${estilo}align=${l.alinha};verticalAlign=${l.vertical};" vertex="1" connectable="0" parent="n_${esc(id)}"><mxGeometry x="${l.x - (x - e.w / 2)}" y="${l.y - (y - e.h / 2)}" width="${l.m.w}" height="${l.m.h}" as="geometry"/></mxCell>`,
    );
  };
  // A pergunta: acima cabe a frase inteira (170); no canto, o que cabe até a caixa vizinha.
  for (const n of nos) {
    const texto = n.texto.trim();
    if (!n.tipo.startsWith('gateway') || !texto) continue;
    const [x, y] = centro(n.id);
    const medida = (w: number) => medir(texto.length, w, 6.6, 17);
    const cheia = medida(170);
    textoSolto(n.id, 'q', texto, ESTILO_PERGUNTA, acomodar(n.id, [
      { x: x - 85, y: y - 36 - cheia.h, alinha: 'center', vertical: 'bottom', m: cheia },
      ...cantos(x, y, medida, [110, 92], ['acima-esq', 'acima-dir', 'abaixo-esq', 'abaixo-dir']),
    ]));
  }
  // O paralelo tem dois usos, com o mesmo símbolo (decisão 295): abrir os caminhos ou esperar que todos cheguem.
  const soJunta = (n: FluxoDesenho['nos'][number]) => (saidas.get(n.id)?.length ?? 0) <= 1 && setas.filter((s) => s.para === n.id).length > 1;
  // A legenda dos gateways menos conhecidos (decisões 258 e 295): um texto pequeno e cinza, num canto livre do losango,
  // que diz em poucas palavras o que o símbolo significa. É um texto à parte, como a pergunta: pode ser movido ou apagado.
  for (const n of nos) {
    const legenda = n.tipo === 'gateway_evento' ? LEGENDA_DO_GATEWAY.evento : n.tipo === 'gateway_paralelo' ? (soJunta(n) ? LEGENDA_DO_GATEWAY.juncao : LEGENDA_DO_GATEWAY.paralelo) : entreAlternativas(n) ? LEGENDA_DO_GATEWAY.alternativas : '';
    if (!legenda) continue;
    const [x, y] = centro(n.id);
    const ordem = n.tipo === 'gateway_evento' || n.tipo === 'gateway_paralelo' ? ['acima-dir', 'acima-esq', 'abaixo-dir', 'abaixo-esq'] as const : ['abaixo-esq', 'abaixo-dir', 'acima-esq', 'acima-dir'] as const;
    textoSolto(n.id, 'l', legenda, ESTILO_LEGENDA, acomodar(n.id, cantos(x, y, (w) => medir(legenda.length, w, 5.4, 13), [104, 92], [...ordem])));
  }

  // Anotações na célula reservada abaixo do nó, ligadas por linha tracejada (a linha fica atrás da caixa).
  let ia = 0;
  for (const [idNo, lista] of anotacoes) {
    const [r, c, t] = [raiaDe(idNo), col.get(idNo)!, trilha.get(idNo)!];
    lista.forEach((a: Anotacao, k) => {
      const alerta = a.tipo === 'alerta';
      const linhasTexto = Math.ceil(a.texto.length / (alerta ? 19 : 23)); // o triângulo do alerta toma 24 da largura
      const h = Math.min(TRILHA_H - 25, Math.max(40, linhasTexto * 16 + 12));
      const id = `a_${ia++}`;
      celulas.push(
        `<mxCell id="${id}_ligacao" style="${ESTILO_LIGACAO_NOTA}" edge="1" parent="raia_${r}" source="${id}" target="n_${esc(idNo)}"><mxGeometry relative="1" as="geometry"/></mxCell>`,
        `<mxCell id="${id}" value="${textoDaCelula(a.texto)}" style="${alerta ? ESTILO_ALERTA : ESTILO_NOTA}" vertex="1" parent="raia_${r}"><mxGeometry x="${cx(c) - 80}" y="${RAIA_TOPO + (t + 1 + k) * TRILHA_H + 15}" width="160" height="${h}" as="geometry"/></mxCell>`,
      );
      // O triângulo de atenção é filho da caixa: move junto.
      if (alerta) celulas.push(`<mxCell id="${id}_icone" value="" style="${ESTILO_ALERTA_ICONE}" vertex="1" parent="${id}"><mxGeometry x="8" y="${(h - 18) / 2}" width="18" height="18" as="geometry"/></mxCell>`);
    });
  }

  return `<mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" page="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${celulas.join('')}</root></mxGraphModel>`;
}
