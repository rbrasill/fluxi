// BPMN desenhado no Visio (as formas BPMN do próprio Visio: Task, Gateway, Start Event, Pool / Lane…) → BPMN 2.0
// com desenho (DI), uma página do Visio por diagrama, para o mesmo conversor do Bizagi e do BPMN (decisão 226).
// Lê o pacote .vsdx (o .vdx chega aqui já reescrito como .vsdx, visio.mjs). O que cada forma é vem do nome do
// mestre (NameU, o nome universal, em inglês, igual em qualquer idioma do Visio) e, quando há, dos dados BPMN da
// forma (BpmnTaskType, BpmnTriggerOrResult, BpmnGatewayType). As ligações vêm das conexões (Connects) do Visio.
// Devolve null quando o desenho não é BPMN: aí o arquivo segue com a aparência do Visio.
import { unzipSync, strFromU8 } from 'fflate';
import { DOMParser } from '@xmldom/xmldom';
import { esc, texto } from './xpdl.mjs';

const PX = 96; // o Visio mede em polegadas; o desenho, em pixels
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const elems = (el, nome) => [...(el?.childNodes ?? [])].filter((n) => n.nodeType === 1 && (!nome || n.localName === nome));
const um = (el, nome) => elems(el, nome)[0];
const parse = (b) => new DOMParser({ onError: () => {} }).parseFromString(strFromU8(b), 'text/xml');

function resolver(base, alvo) {
  if (alvo.startsWith('/')) return alvo.slice(1);
  const out = [];
  for (const p of (base + alvo).split('/')) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); }
  return out.join('/');
}
function relacoes(zip, caminho) {
  const m = new Map();
  if (!zip[caminho]) return m;
  const base = caminho.replace(/_rels\/[^/]+\.rels$/, '');
  for (const r of [...parse(zip[caminho]).getElementsByTagName('Relationship')]) m.set(r.getAttribute('Id'), resolver(base, r.getAttribute('Target')));
  return m;
}
const relDe = (el) => { const r = um(el, 'Rel'); return r?.getAttributeNS(NS_R, 'id') || r?.getAttribute('r:id'); };

/** Células e seções de uma planilha (forma, página). */
function planilha(el) {
  const cel = new Map(), secoes = new Map();
  for (const c of elems(el)) {
    if (c.localName === 'Cell') cel.set(c.getAttribute('N'), c.getAttribute('V'));
    else if (c.localName === 'Section') {
      const rows = elems(c, 'Row').map((r) => ({ n: r.getAttribute('N'), t: r.getAttribute('T'), del: r.getAttribute('Del') === '1', cel: new Map(elems(r, 'Cell').map((x) => [x.getAttribute('N'), x.getAttribute('V')])) }));
      const lista = secoes.get(c.getAttribute('N')) ?? [];
      lista.push({ del: c.getAttribute('Del') === '1', rows, cel: new Map(elems(c, 'Cell').map((x) => [x.getAttribute('N'), x.getAttribute('V')])) });
      secoes.set(c.getAttribute('N'), lista);
    }
  }
  return { cel, secoes };
}
function textoDe(el) {
  const t = um(el, 'Text');
  if (!t) return '';
  return texto([...t.childNodes].filter((n) => n.nodeType === 3 || n.nodeType === 4).map((n) => n.nodeValue).join('').replace(/[\u2028\u2029]/g, '\n'));
}

const TAREFAS = { service: 'serviceTask', user: 'userTask', manual: 'manualTask', send: 'sendTask', receive: 'receiveTask', script: 'scriptTask', 'business rule': 'businessRuleTask' };
const GATILHOS = { timer: 'timerEventDefinition', message: 'messageEventDefinition', signal: 'signalEventDefinition', error: 'errorEventDefinition', escalation: 'escalationEventDefinition', conditional: 'conditionalEventDefinition', link: 'linkEventDefinition', compensation: 'compensateEventDefinition', cancel: 'cancelEventDefinition', terminate: 'terminateEventDefinition' };

/** O que a forma é, pelo nome do mestre e pelos dados BPMN. null: não é forma BPMN. */
function classificar(nome, prop, umaDimensao) {
  const n = String(nome ?? '').toLowerCase().replace(/\.\d+$/, '').trim();
  if (umaDimensao) {
    if (/message flow/.test(n)) return { k: 'mensagem' };
    if (/association/.test(n)) return { k: 'associacao' };
    return { k: 'seta' }; // Sequence Flow, Dynamic connector ou qualquer linha que ligue duas formas BPMN
  }
  if (!n) return null;
  if (/cff container|^pool$/.test(n)) return { k: 'pool' };
  if (/pool \/ lane|swimlane|^lane$/.test(n)) return { k: 'raia' };
  if (/gateway/.test(n)) {
    const t = `${n} ${String(prop('BpmnGatewayType') ?? '').toLowerCase()} ${String(prop('BpmnExclusiveType') ?? '').toLowerCase()}`;
    const tag = /parallel/.test(t) ? 'parallelGateway' : /inclusive/.test(t) ? 'inclusiveGateway' : /complex/.test(t) ? 'complexGateway' : /event/.test(t) ? 'eventBasedGateway' : 'exclusiveGateway';
    return { k: 'no', tag };
  }
  // "Event" sozinho é forma de fluxograma comum (estêncil de diagrama de fluxo de dados): o BPMN diz qual evento.
  if (/\b(start|end|intermediate|boundary)\b.*\bevent\b|\bevent\b.*\b(start|end|intermediate)\b/.test(n)) {
    const tipo = `${String(prop('BpmnEventType') ?? '').toLowerCase()} ${n}`;
    const tag = /start/.test(tipo) ? 'startEvent' : /end/.test(tipo) ? 'endEvent' : /throw/.test(tipo) ? 'intermediateThrowEvent' : 'intermediateCatchEvent';
    const g = `${n} ${String(prop('BpmnTriggerOrResult') ?? '').toLowerCase()}`;
    const def = Object.keys(GATILHOS).find((k) => g.includes(k));
    const corpo = /multiple/.test(g) ? '<messageEventDefinition /><signalEventDefinition />' : def ? `<${GATILHOS[def]} />` : '';
    return { k: 'no', tag, corpo, evento: true };
  }
  if (/call activity/.test(n)) return { k: 'no', tag: 'callActivity' };
  if (/transaction/.test(n)) return { k: 'no', tag: 'transaction', di: ' isExpanded="false"' };
  if (/sub-?process/.test(n)) return { k: 'no', tag: 'subProcess', di: ` isExpanded="${/expanded/.test(n) || String(prop('BpmnIsCollapsed') ?? '').toLowerCase() === 'false'}"` };
  if (/\btask\b/.test(n)) {
    const t = String(prop('BpmnTaskType') ?? '').toLowerCase();
    return { k: 'no', tag: Object.entries(TAREFAS).find(([k]) => t.includes(k) || n.includes(k))?.[1] ?? 'task' };
  }
  if (/data object/.test(n)) return { k: 'dado' };
  if (/data store/.test(n)) return { k: 'repositorio' };
  if (/annotation/.test(n)) return { k: 'anotacao' };
  if (/^group$/.test(n)) return { k: 'grupo' };
  return null;
}

/**
 * Pacote .vsdx (bytes) → null (não é BPMN) ou { paginas: [{ bpmn, visual, soltas, avisos, nome }], avisos }.
 */
export function lerBpmnDoVisio(vsdx, limites = { elementos: 5000 }) {
  let zip;
  try { zip = unzipSync(vsdx, { filter: (f) => /^visio\/(pages|masters)\//.test(f.name) && /\.xml(\.rels)?$/.test(f.name) }); } catch { return null; }
  // Mestres: nome e as formas de dentro (as células que a forma herda).
  const mestres = new Map();
  const relM = relacoes(zip, 'visio/masters/_rels/masters.xml.rels');
  const docM = zip['visio/masters/masters.xml'] && parse(zip['visio/masters/masters.xml']);
  for (const m of docM ? elems(docM.documentElement, 'Master') : []) {
    const formas = new Map();
    const arq = relM.get(relDe(m));
    if (arq && zip[arq]) {
      const raiz = parse(zip[arq]).documentElement;
      const todas = (el) => elems(um(el, 'Shapes'), 'Shape').flatMap((s) => [s, ...todas(s)]);
      for (const s of todas(raiz)) formas.set(s.getAttribute('ID'), { pl: planilha(s), el: s });
    }
    mestres.set(m.getAttribute('ID'), { nome: m.getAttribute('NameU') || m.getAttribute('Name') || '', formas, principal: formas.values().next().value });
  }
  const relP = relacoes(zip, 'visio/pages/_rels/pages.xml.rels');
  const docP = zip['visio/pages/pages.xml'] && parse(zip['visio/pages/pages.xml']);
  if (!docP) return null;
  const paginas = [];
  let nosNoArquivo = 0, total = 0;
  for (const [ip, pg] of elems(docP.documentElement, 'Page').entries()) {
    if (pg.getAttribute('Background') === '1') continue; // fundo (moldura, logotipo): não é processo
    const arq = relP.get(relDe(pg));
    if (!arq || !zip[arq]) continue;
    const raiz = parse(zip[arq]).documentElement;
    const folha = planilha(um(pg, 'PageSheet'));
    const formas = new Map();
    // Uma forma: as células dela ou, quando não tem, as do mestre (o Visio só grava o que muda).
    const ler = (el, pai, mestreDoPai) => {
      const mestre = mestres.get(el.getAttribute('Master')) ?? mestreDoPai ?? null;
      const doMestre = el.getAttribute('Master') ? mestre?.principal : mestre?.formas.get(el.getAttribute('MasterShape'));
      const f = { id: el.getAttribute('ID'), el, pai, pl: planilha(el), herda: doMestre?.pl, mestre: el.getAttribute('Master') ? mestre : null, filhos: [] };
      formas.set(f.id, f);
      for (const s of elems(um(el, 'Shapes'), 'Shape')) f.filhos.push(ler(s, f, mestre));
      return f;
    };
    const topo = elems(um(raiz, 'Shapes'), 'Shape').map((s) => ler(s, null, null));
    total += formas.size;
    if (total > limites.elementos * 8) throw new Error(`Diagrama grande demais (mais de ${limites.elementos} elementos).`);
    const cel = (f, n, padrao = 0) => { const v = f.pl.cel.get(n) ?? f.herda?.cel.get(n); const x = parseFloat(v); return Number.isFinite(x) ? x : padrao; };
    const prop = (f) => (n) => {
      for (const pl of [f.pl, f.herda]) for (const s of pl?.secoes.get('Property') ?? []) { const r = s.rows.find((x) => x.n === n); if (r?.cel.get('Value')) return r.cel.get('Value'); }
      return null;
    };
    // Coordenadas: de dentro da forma para a página (grupo dentro de grupo, giro e espelhamento).
    const paraPai = (f, x, y) => {
      const w = cel(f, 'Width'), h = cel(f, 'Height');
      let dx = x - cel(f, 'LocPinX', w / 2), dy = y - cel(f, 'LocPinY', h / 2);
      if (cel(f, 'FlipX')) dx = -dx;
      if (cel(f, 'FlipY')) dy = -dy;
      const a = cel(f, 'Angle'), c = Math.cos(a), s = Math.sin(a);
      return { x: cel(f, 'PinX') + dx * c - dy * s, y: cel(f, 'PinY') + dx * s + dy * c };
    };
    const naPagina = (f, x, y) => { let p = { x, y }; for (let s = f; s; s = s.pai) p = paraPai(s, p.x, p.y); return p; };
    let alturaPagina = parseFloat(folha.cel.get('PageHeight'));
    const px = (p) => ({ x: Math.round(p.x * PX), y: Math.round((alturaPagina - p.y) * PX) });
    const caixaDe = (f) => {
      const w = cel(f, 'Width'), h = cel(f, 'Height');
      const cs = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => naPagina(f, x, y));
      const xs = cs.map((p) => p.x), ys = cs.map((p) => p.y);
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    const umaDimensao = (f) => f.pl.secoes.has('XForm1D') || f.pl.cel.has('BeginX') || f.herda?.cel.has('BeginX');

    // O que cada forma é. Grupo que não é BPMN: o que estiver dentro dele também conta.
    const achadas = [];
    const percorrer = (f) => {
      const k = f.mestre ? classificar(f.mestre.nome, prop(f), umaDimensao(f)) : null;
      if (k) { achadas.push({ f, k }); return; }
      if (!f.mestre && umaDimensao(f)) { achadas.push({ f, k: { k: 'seta' } }); return; }
      if (f.filhos.length && !f.mestre) { f.filhos.forEach(percorrer); return; }
      achadas.push({ f, k: null });
    };
    topo.forEach(percorrer);
    const nos = achadas.filter((a) => a.k?.k === 'no');
    // A página só conta como BPMN se as formas BPMN não forem minoria: um fluxograma comum com uma ou outra forma de
    // nome parecido (o estêncil básico do Visio tem "Subprocess") entraria quase todo como texto solto.
    const outras = achadas.filter((a) => !a.k && a.f.mestre).length;
    const naoBpmn = outras > nos.length;
    if (!naoBpmn) nosNoArquivo += nos.length;
    // Altura da página que o arquivo não diz: a maior altura do desenho.
    if (!Number.isFinite(alturaPagina) || alturaPagina <= 0) alturaPagina = Math.max(0, ...achadas.map((a) => caixaDe(a.f).y1)) + 0.5;
    const caixa = (f) => { const c = caixaDe(f); const a = px({ x: c.x0, y: c.y1 }), b = px({ x: c.x1, y: c.y0 }); return { x: a.x, y: a.y, w: Math.max(1, b.x - a.x), h: Math.max(1, b.y - a.y) }; };
    paginas.push({ ip, nome: pg.getAttribute('Name') || pg.getAttribute('NameU') || `Página ${paginas.length + 1}`, achadas, formas, raiz, cel, caixa, naPagina, px, prop, naoBpmn });
  }
  // Menos de duas atividades, eventos ou decisões nas páginas BPMN do arquivo inteiro: não é um BPMN.
  if (nosNoArquivo < 2) return null;
  return { paginas: paginas.map((p) => montarPagina(p)).filter(Boolean) };
}

/** Uma página do Visio → { bpmn, visual, soltas, avisos, nome }. */
function montarPagina(p) {
  const { achadas, formas, raiz, caixa, px, cel, naPagina } = p;
  const pre = `v${p.ip + 1}_`;
  const ID = (f) => pre + f.id;
  const avisos = [], visual = new Map(), soltas = [];
  const FICOU_DE_FORA = `A página "${p.nome}" não tem formas BPMN e ficou de fora. Para trazê-la, importe com a aparência do Visio.`;
  if (p.naoBpmn) return { vazia: true, nome: p.nome, avisos: [FICOU_DE_FORA.replace('não tem formas BPMN', 'não é um BPMN')] };
  const pools = [], raias = [], nos = [], dados = [], anotacoes = [], linhas = [];
  let ignoradas = 0, textosSoltos = 0;
  // O texto da forma; o título do contêiner e da raia o Visio guarda numa forma de dentro dela.
  const textoFundo = (f) => textoDe(f.el) || f.filhos.map(textoFundo).find(Boolean) || '';
  for (const { f, k } of achadas) {
    const t = k && (k.k === 'pool' || k.k === 'raia' || k.k === 'no') ? textoFundo(f) : textoDe(f.el);
    if (!k) {
      // Forma que não é BPMN: o texto dela fica, como texto solto; sem texto, fica de fora.
      if (t && !umaDim(f)) { anotacoes.push({ f, texto: t, b: caixa(f), solto: true }); textosSoltos++; } else if (!umaDim(f)) ignoradas++;
      continue;
    }
    if (k.k === 'pool') pools.push({ f, b: caixa(f), nome: t, raias: [], nos: [] });
    else if (k.k === 'raia') raias.push({ f, b: caixa(f), nome: t, nos: [] });
    else if (k.k === 'no') nos.push({ f, k, b: caixa(f), nome: t || p.prop(f)('BpmnName') || '' });
    else if (k.k === 'dado' || k.k === 'repositorio') dados.push({ f, k, b: caixa(f), nome: t });
    else if (k.k === 'anotacao') anotacoes.push({ f, texto: t, b: caixa(f) });
    else if (k.k === 'grupo') ignoradas++;
    else linhas.push({ f, k, nome: t });
  }
  function umaDim(f) { return f.pl.secoes.has('XForm1D') || f.pl.cel.has('BeginX'); }
  if (!nos.length && !pools.length) {
    avisos.push(FICOU_DE_FORA);
    return { vazia: true, nome: p.nome, avisos };
  }
  const centro = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const dentro = (pt, b) => pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h;
  // Raias sem pool (o Visio sem o contêiner): um pool em volta delas, sem título.
  for (const r of raias) {
    const pool = pools.filter((q) => dentro(centro(r.b), q.b)).sort((a, b) => a.b.w * a.b.h - b.b.w * b.b.h)[0];
    if (pool) pool.raias.push(r);
    else {
      const x = Math.min(r.b.x), y = Math.min(r.b.y);
      pools.push({ f: { id: `${r.f.id}_pool` }, b: { x, y, w: r.b.w, h: r.b.h }, nome: '', raias: [r], nos: [], sintetico: true });
    }
  }
  // Raias soltas vizinhas formam um pool só.
  const sinteticos = pools.filter((q) => q.sintetico);
  if (sinteticos.length > 1) {
    const rs = sinteticos.flatMap((q) => q.raias);
    const x0 = Math.min(...rs.map((r) => r.b.x)), y0 = Math.min(...rs.map((r) => r.b.y)), x1 = Math.max(...rs.map((r) => r.b.x + r.b.w)), y1 = Math.max(...rs.map((r) => r.b.y + r.b.h));
    for (const q of sinteticos) pools.splice(pools.indexOf(q), 1);
    pools.push({ f: { id: `${rs[0].f.id}_pool` }, b: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, nome: '', raias: rs, nos: [], sintetico: true });
  }
  const menorQueContem = (lista, pt) => lista.filter((q) => dentro(pt, q.b)).sort((a, b) => a.b.w * a.b.h - b.b.w * b.b.h)[0];
  const fora = { nos: [] };
  for (const n of [...nos, ...dados]) {
    const c = centro(n.b);
    const pool = menorQueContem(pools, c);
    (pool ?? fora).nos.push(n);
    if (pool) { const r = menorQueContem(pool.raias, c); if (r) r.nos.push(n); }
  }
  // Ligações: pelas conexões do Visio (Connect) e, na ponta solta, pela forma em que a ponta encosta.
  const ligacoes = new Map();
  for (const c of elems(um(raiz, 'Connects'), 'Connect')) {
    const de = c.getAttribute('FromSheet'), cel1 = c.getAttribute('FromCell') ?? '';
    const l = ligacoes.get(de) ?? {};
    if (/^Begin/.test(cel1)) l.inicio = c.getAttribute('ToSheet'); else if (/^End/.test(cel1)) l.fim = c.getAttribute('ToSheet');
    ligacoes.set(de, l);
  }
  const porForma = new Map([...nos, ...dados, ...anotacoes.filter((a) => !a.solto)].map((n) => [n.f.id, n]));
  for (const q of pools) if (!q.sintetico) porForma.set(q.f.id, q);
  const subir = (id) => { for (let f = formas.get(id); f; f = f.pai) if (porForma.has(f.id)) return porForma.get(f.id); return null; };
  const alvos = [...nos, ...dados, ...anotacoes.filter((a) => !a.solto), ...pools.filter((q) => !q.sintetico)];
  const encostada = (pt) => alvos.filter((n) => pt.x >= n.b.x - 4 && pt.x <= n.b.x + n.b.w + 4 && pt.y >= n.b.y - 4 && pt.y <= n.b.y + n.b.h + 4).sort((a, b) => a.b.w * a.b.h - b.b.w * b.b.h)[0];
  // O traçado da linha: os pontos da geometria dela, na página.
  const tracado = (f) => {
    const pts = [];
    const w = cel(f, 'Width'), h = cel(f, 'Height');
    for (const s of f.pl.secoes.get('Geometry') ?? []) {
      if (s.del || s.cel.get('NoShow') === '1') continue;
      for (const r of s.rows) {
        if (r.del || !/^(Rel)?(MoveTo|LineTo|ArcTo|EllipticalArcTo|NURBSTo|PolylineTo|SplineStart|SplineKnot)$/.test(r.t ?? '')) continue;
        let x = parseFloat(r.cel.get('X')), y = parseFloat(r.cel.get('Y'));
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (/^Rel/.test(r.t)) { x *= w; y *= h; }
        pts.push(px(naPagina(f, x, y)));
      }
      if (pts.length) break;
    }
    const ini = px({ x: cel(f, 'BeginX'), y: cel(f, 'BeginY') }), fim = px({ x: cel(f, 'EndX'), y: cel(f, 'EndY') });
    const limpos = pts.filter((q, i) => !i || q.x !== pts[i - 1].x || q.y !== pts[i - 1].y);
    return limpos.length >= 2 ? limpos : [ini, fim];
  };
  const fluxos = new Map(), mensagens = [], associacoes = [];
  let soltasN = 0, entrePools = 0;
  const poolDe = (n) => pools.find((q) => q.nos.includes(n)) ?? null;
  for (const l of linhas) {
    const pts = tracado(l.f);
    const con = ligacoes.get(l.f.id) ?? {};
    const de = (con.inicio && subir(con.inicio)) || encostada(pts[0]);
    const para = (con.fim && subir(con.fim)) || encostada(pts[pts.length - 1]);
    const id = ID(l.f);
    if (!de || !para || de === para) {
      if (pts.length >= 2) { soltas.push({ id, nome: l.nome, pontos: pts, tipo: l.k.k === 'mensagem' ? 'mensagem' : l.k.k === 'associacao' ? 'associacao' : 'seta' }); soltasN++; }
      continue;
    }
    let tipo = l.k.k;
    // Seta entre pools diferentes não existe no BPMN: vira mensagem.
    if (tipo === 'seta' && (pools.includes(de) || pools.includes(para) || poolDe(de) !== poolDe(para))) { tipo = 'mensagem'; entrePools++; }
    if (tipo === 'seta' && (dados.includes(de) || dados.includes(para) || anotacoes.includes(de) || anotacoes.includes(para))) tipo = 'associacao';
    const item = { id, de, para, nome: l.nome, pts };
    if (tipo === 'mensagem') mensagens.push(item);
    else if (tipo === 'associacao') associacoes.push(item);
    else { const pool = poolDe(de); (fluxos.get(pool) ?? fluxos.set(pool, []).get(pool)).push(item); }
  }
  const shape = (id, b, extra = '') => `<bpmndi:BPMNShape id="di_${id}" bpmnElement="${id}"${extra}><dc:Bounds x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" /></bpmndi:BPMNShape>`;
  const edge = (it) => `<bpmndi:BPMNEdge id="di_${it.id}" bpmnElement="${it.id}">${it.pts.map((q) => `<di:waypoint x="${q.x}" y="${q.y}" />`).join('')}</bpmndi:BPMNEdge>`;
  const di = [];
  const noXml = (n) => {
    const id = ID(n.f);
    if (n.k.k === 'dado') return `<dataObject id="${id}_obj" /><dataObjectReference id="${id}" name="${esc(n.nome)}" dataObjectRef="${id}_obj" />`;
    if (n.k.k === 'repositorio') return `<dataStoreReference id="${id}" name="${esc(n.nome)}" />`;
    return `<${n.k.tag} id="${id}" name="${esc(n.nome)}">${n.k.corpo ?? ''}</${n.k.tag}>`;
  };
  for (const n of [...nos, ...dados]) {
    di.push(shape(ID(n.f), n.b, n.k.di ?? ''));
    if (n.k.evento) visual.set(ID(n.f), { larguraTexto: Math.max(80, n.b.w * 2.5) });
  }
  const processos = [], participantes = [];
  const pid = (q) => `${pre}proc_${q.f.id}`;
  const fluxoXml = (it) => `<sequenceFlow id="${it.id}" name="${esc(it.nome)}" sourceRef="${ID(it.de.f)}" targetRef="${ID(it.para.f)}" />`;
  for (const q of pools) {
    const vertical = q.raias.length > 0 && q.raias.every((r) => r.b.h > r.b.w);
    const laneSet = q.raias.length ? `<laneSet id="${pid(q)}_ls">${q.raias.map((r) => `<lane id="${ID(r.f)}" name="${esc(r.nome)}">${r.nos.map((n) => `<flowNodeRef>${ID(n.f)}</flowNodeRef>`).join('')}</lane>`).join('')}</laneSet>` : '';
    processos.push(`<process id="${pid(q)}" name="${esc(q.nome)}">${laneSet}${q.nos.map(noXml).join('')}${(fluxos.get(q) ?? []).map(fluxoXml).join('')}</process>`);
    participantes.push(`<participant id="${ID(q.f)}" name="${esc(q.nome)}" processRef="${pid(q)}" />`);
    di.unshift(shape(ID(q.f), q.b, ` isHorizontal="${!vertical}"`), ...q.raias.map((r) => shape(ID(r.f), r.b, ` isHorizontal="${!vertical}"`)));
    // O título do pool: a faixa até a primeira raia.
    const cab = q.raias.length ? Math.min(...q.raias.map((r) => (vertical ? r.b.y - q.b.y : r.b.x - q.b.x))) : 0;
    if (cab >= 10 && cab <= 120) visual.set(ID(q.f), { cabecalho: cab });
  }
  // Fora de qualquer pool (ou sem pool nenhum): um processo próprio.
  const semPool = fora.nos.length || !pools.length;
  const procFora = `${pre}proc`;
  const anotXml = anotacoes.map((a) => `<textAnnotation id="${ID(a.f)}"><text>${esc(a.texto)}</text></textAnnotation>`).join('');
  for (const a of anotacoes) { di.push(shape(ID(a.f), a.b)); if (a.solto) visual.set(ID(a.f), { textoSolto: true }); }
  const assocXml = associacoes.map((it) => `<association id="${it.id}" sourceRef="${ID(it.de.f)}" targetRef="${ID(it.para.f)}" />`).join('');
  if (semPool) processos.push(`<process id="${procFora}">${fora.nos.map(noXml).join('')}${(fluxos.get(null) ?? []).map(fluxoXml).join('')}${anotXml}${assocXml}</process>`);
  else processos[0] = processos[0].replace(/<\/process>$/, `${anotXml}${assocXml}</process>`);
  for (const it of [...[...fluxos.values()].flat(), ...mensagens, ...associacoes]) di.push(edge(it));
  const colab = pools.length ? `${pre}colab` : null;
  const msgXml = mensagens.map((it) => `<messageFlow id="${it.id}" name="${esc(it.nome)}" sourceRef="${ID(it.de.f)}" targetRef="${ID(it.para.f)}" />`).join('');
  const bpmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="${pre}def" targetNamespace="http://incflow/importado">
${processos.join('\n')}
${colab ? `<collaboration id="${colab}">${participantes.join('')}${msgXml}</collaboration>` : ''}
<bpmndi:BPMNDiagram id="${pre}dg"><bpmndi:BPMNPlane id="${pre}pl" bpmnElement="${colab ?? procFora}">${di.join('')}</bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</definitions>`;
  const plural = (n, um, varios) => (n === 1 ? um : varios.replace('N', n));
  if (soltasN) avisos.push(plural(soltasN, 'Uma linha não está ligada a duas formas no original: entrou como linha solta.', 'N linhas não estão ligadas a duas formas no original: entraram como linhas soltas.'));
  if (entrePools) avisos.push(plural(entrePools, 'Uma seta ligava pools diferentes: entrou como mensagem, que é como o BPMN liga pools.', 'N setas ligavam pools diferentes: entraram como mensagens, que é como o BPMN liga pools.'));
  if (textosSoltos) avisos.push(plural(textosSoltos, 'Uma forma que não é BPMN entrou só com o texto.', 'N formas que não são BPMN entraram só com o texto.'));
  if (ignoradas) avisos.push(plural(ignoradas, 'Uma forma sem texto que não é BPMN ficou de fora.', 'N formas sem texto que não são BPMN ficaram de fora.'));
  if (!colab && mensagens.length) avisos.push('Mensagens sem pool ficaram de fora.');
  return { bpmn, visual, soltas, avisos, nome: p.nome };
}
