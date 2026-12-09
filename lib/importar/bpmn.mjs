// BPMN 2.0 de qualquer ferramenta (Bizagi, bpmn.io, Camunda, Signavio…), com os acertos que o BPMN exportado
// pelo Bizagi pede: o pool vazio "Processo principal", as raias sem a lista de elementos e as cores e fontes que
// ele guarda na extensão própria e nos estilos de rótulo.
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { tamanhoDoTexto, texto } from './xpdl.mjs';

const BPMN = 'http://www.omg.org/spec/BPMN/20100524/MODEL';
const todos = (doc, nome) => [...doc.getElementsByTagNameNS('*', nome)];

// Escorregões de XML que outras ferramentas aceitam: espaço antes do cabeçalho, cabeçalho malformado e prefixo
// usado sem ter sido declarado (bpmn:, dc:, di:…). O cabeçalho sai (o texto já chegou decodificado) e o prefixo
// que falta é declarado na raiz, com o endereço padrão quando é um dos conhecidos.
const PADRAO = {
  bpmn: 'http://www.omg.org/spec/BPMN/20100524/MODEL', bpmn2: 'http://www.omg.org/spec/BPMN/20100524/MODEL',
  bpmndi: 'http://www.omg.org/spec/BPMN/20100524/DI', dc: 'http://www.omg.org/spec/DD/20100524/DC',
  omgdc: 'http://www.omg.org/spec/DD/20100524/DC', di: 'http://www.omg.org/spec/DD/20100524/DI',
  omgdi: 'http://www.omg.org/spec/DD/20100524/DI', xsi: 'http://www.w3.org/2001/XMLSchema-instance',
};
function tolerante(xml) {
  xml = xml.replace(/^[\s\uFEFF]*(<\?xml[^>]*\?>)?\s*/, '');
  const declarados = new Set([...xml.matchAll(/xmlns:([\w.-]+)\s*=/g)].map((m) => m[1]));
  const usados = new Set([...xml.matchAll(/<\/?([A-Za-z_][\w.-]*):[A-Za-z_]/g), ...xml.matchAll(/\s([A-Za-z_][\w.-]*):[\w.-]+\s*=/g)]
    .map((m) => m[1]).filter((p) => p !== 'xmlns' && p !== 'xml'));
  const faltam = [...usados].filter((p) => !declarados.has(p));
  if (!faltam.length) return xml;
  const decl = faltam.map((p) => ` xmlns:${p}="${PADRAO[p] ?? 'urn:incflow:desconhecido:' + p}"`).join('');
  return xml.replace(/^(<[^\s>/!?]+)/, `$1${decl}`);
}

// Cor em CSS (#abc, #aabbcc, rgb(…), alguns nomes) para #RRGGBB.
const NOMES = { white: '#FFFFFF', black: '#000000', red: '#FF0000', green: '#008000', blue: '#0000FF', yellow: '#FFFF00', orange: '#FFA500', gray: '#808080', grey: '#808080', transparent: 'none' };
function corCss(v) {
  if (!v) return null;
  v = v.trim().toLowerCase();
  if (NOMES[v]) return NOMES[v];
  let m = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (m) return ('#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v.toUpperCase();
  m = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) return '#' + m.slice(1, 4).map((n) => Math.min(255, +n).toString(16).padStart(2, '0')).join('').toUpperCase();
  return null;
}

export function prepararBpmn(xml, limite = { elementos: 5000 }) {
  if (/<!DOCTYPE/i.test(xml)) throw new Error('Arquivo com DOCTYPE recusado.');
  const avisos = [];
  xml = tolerante(xml);
  const doc = new DOMParser({ onError: () => {} }).parseFromString(xml, 'text/xml');
  const raiz = doc.documentElement;
  if (!raiz || raiz.localName !== 'definitions') throw new Error('Não é um arquivo BPMN 2.0.');
  const visual = new Map();
  const desenhados = todos(doc, 'BPMNShape').length + todos(doc, 'BPMNEdge').length;
  if (desenhados > limite.elementos) throw new Error(`Diagrama grande demais (mais de ${limite.elementos} elementos).`);
  // 000) Ids inválidos no XML (com espaço, começando por número…): viram válidos, e toda referência a eles também
  //      (atributos e textos de referência), para o leitor não descartar o bloco inteiro.
  const valido = /^[A-Za-z_\u00C0-\uFFFF][\w.\-\u00C0-\uFFFF]*$/;
  const trocados = new Map();
  const usadosIds = new Set(todos(doc, '*').map((e) => e.getAttribute?.('id')).filter(Boolean));
  for (const el of todos(doc, '*')) {
    const id = el.getAttribute?.('id');
    if (id && !valido.test(id)) {
      let novo = 'id_' + id.replace(/[^\w.\-]/g, '_');
      while (usadosIds.has(novo)) novo += '_';
      usadosIds.add(novo); trocados.set(id, novo); el.setAttribute('id', novo);
    }
  }
  if (trocados.size) for (const el of todos(doc, '*')) {
    for (const at of [...(el.attributes ?? [])]) if (at.name !== 'id' && at.name !== 'name' && trocados.has(at.value)) el.setAttribute(at.name, trocados.get(at.value));
    const txt = !['text', 'documentation', 'script', 'conditionExpression'].includes(el.localName) && el.firstChild?.nodeType === 3 && el.childNodes.length === 1 ? el.firstChild.nodeValue.trim() : null;
    if (txt && trocados.has(txt)) el.firstChild.nodeValue = trocados.get(txt);
  }
  // 00) Ids repetidos (há exportações com dois processos de mesmo id): os repetidos ganham sufixo; cada pool que
  //     apontava para o id repetido passa a apontar, na ordem, para o seu processo.
  const vistos = new Map();
  for (const el of todos(doc, '*')) {
    const id = el.getAttribute?.('id'); if (!id) continue;
    const n = (vistos.get(id) ?? 0) + 1; vistos.set(id, n);
    if (n > 1) el.setAttribute('id', `${id}__${n}`);
  }
  for (const [id, n] of vistos) {
    if (n < 2) continue;
    const parts = todos(doc, 'participant').filter((p) => p.getAttribute('processRef') === id);
    parts.forEach((p, i) => { if (i > 0) p.setAttribute('processRef', `${id}__${i + 1}`); });
  }
  // 0) Variações de ferramenta: referência do desenho com prefixo ("bpmn2:_id", GenMyModel) e formas do desenho
  //    sem id (iGrafx). Os ids que existem no arquivo valem; o prefixo sai quando o id sem ele existe.
  const ids = new Set(todos(doc, '*').map((e) => e.getAttribute?.('id')).filter(Boolean));
  let semId = 0;
  for (const el of todos(doc, '*')) {
    for (const at of ['bpmnElement', 'sourceElement', 'targetElement', 'sourceRef', 'targetRef', 'attachedToRef', 'processRef', 'default']) {
      const v = el.getAttribute?.(at);
      if (v && !ids.has(v) && v.includes(':') && ids.has(v.split(':').pop())) el.setAttribute(at, v.split(':').pop());
    }
    if (['BPMNShape', 'BPMNEdge', 'BPMNPlane', 'BPMNDiagram', 'BPMNLabel'].includes(el.localName) && !el.getAttribute('id')) el.setAttribute('id', `di_gerado_${++semId}`);
  }
  // Texto de referência (incoming, outgoing, flowNodeRef…) com prefixo também.
  for (const el of todos(doc, '*')) {
    if (['incoming', 'outgoing', 'flowNodeRef', 'sourceRef', 'targetRef'].includes(el.localName) && el.firstChild?.nodeValue?.includes(':')) {
      const v = el.firstChild.nodeValue.trim();
      if (!ids.has(v) && ids.has(v.split(':').pop())) el.firstChild.nodeValue = v.split(':').pop();
    }
  }
  // Desenho apontando direto para o objeto de dados (sem a referência que o BPMN pede): cria a referência.
  for (const s of todos(doc, 'BPMNShape')) {
    const alvo = todos(doc, 'dataObject').find((d) => d.getAttribute('id') === s.getAttribute('bpmnElement'));
    if (!alvo) continue;
    const ref = doc.createElementNS(BPMN, 'dataObjectReference');
    ref.setAttribute('id', alvo.getAttribute('id') + '_ref');
    if (alvo.getAttribute('name')) ref.setAttribute('name', alvo.getAttribute('name'));
    ref.setAttribute('dataObjectRef', alvo.getAttribute('id'));
    alvo.parentNode.insertBefore(ref, alvo.nextSibling);
    s.setAttribute('bpmnElement', ref.getAttribute('id'));
  }
  const shapes = new Map(todos(doc, 'BPMNShape').map((s) => [s.getAttribute('bpmnElement'), s]));
  const caixa = (id) => { const b = shapes.get(id) && [...shapes.get(id).childNodes].find((n) => n.localName === 'Bounds'); return b ? { x: +b.getAttribute('x'), y: +b.getAttribute('y'), w: +b.getAttribute('width'), h: +b.getAttribute('height') } : null; };

  // 0a) Raia medida a partir do canto do pool (o BPMN exportado pelo Bizagi 4 grava assim num dos eixos): se a
  //     raia fica para fora do seu pool e, somada à posição dele, cabe dentro, passa para a medida da página.
  for (const p of todos(doc, 'participant')) {
    const proc = todos(doc, 'process').find((x) => x.getAttribute('id') === p.getAttribute('processRef'));
    const c = caixa(p.getAttribute('id')); if (!proc || !c || !(c.w > 0)) continue;
    const dentroX = (x, w) => x >= c.x - 2 && x + w <= c.x + c.w + 2, dentroY = (y, h) => y >= c.y - 2 && y + h <= c.y + c.h + 2;
    for (const l of todos(proc, 'lane')) {
      const b = caixa(l.getAttribute('id')); if (!b) continue;
      const limites = [...shapes.get(l.getAttribute('id')).childNodes].find((n) => n.localName === 'Bounds');
      if (!dentroX(b.x, b.w) && dentroX(b.x + c.x, b.w)) limites.setAttribute('x', String(b.x + c.x));
      if (!dentroY(b.y, b.h) && dentroY(b.y + c.y, b.h)) limites.setAttribute('y', String(b.y + c.y));
    }
  }
  // 0a2) Repositório ou objeto de dados sem nome no desenho: leva o nome do dado a que se refere (o Bizagi grava lá).
  for (const [tipo, at, alvoTipo] of [['dataStoreReference', 'dataStoreRef', 'dataStore'], ['dataObjectReference', 'dataObjectRef', 'dataObject']]) {
    for (const r of todos(doc, tipo)) {
      if (r.getAttribute('name')) continue;
      const nome = todos(doc, alvoTipo).find((d) => d.getAttribute('id') === r.getAttribute(at))?.getAttribute('name');
      if (nome) r.setAttribute('name', nome);
    }
  }

  // 0a3) Posição de rótulo que não diz nada (o BPMN exportado pelo Bizagi grava assim): tudo zero quer dizer "sem
  //      posição guardada", e o rótulo fica no lugar padrão; só o canto, sem o tamanho, ganha o tamanho do texto.
  const nomes = new Map(todos(doc, '*').filter((e) => e.getAttribute?.('id') && e.hasAttribute('name')).map((e) => [e.getAttribute('id'), texto(e.getAttribute('name'))]));
  for (const rot of todos(doc, 'BPMNLabel')) {
    const lim = [...rot.childNodes].find((n) => n.localName === 'Bounds'); if (!lim) continue;
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((a) => Number(lim.getAttribute(a)) || 0);
    if (!x && !y && !w && !h) { rot.removeChild(lim); continue; }
    if (w > 0 && h > 0) continue;
    const t = tamanhoDoTexto(nomes.get(rot.parentNode.getAttribute('bpmnElement')) ?? '');
    if (!(w > 0)) lim.setAttribute('width', String(t.w));
    if (!(h > 0)) lim.setAttribute('height', String(t.h));
  }

  // 0b) Subprocesso sem a marca de aberto/fechado (o Bizagi não grava isExpanded): se alguma coisa de dentro dele
  //     está desenhada no mesmo plano, ele está aberto no desenho.
  for (const tipo of ['subProcess', 'transaction', 'adHocSubProcess']) for (const sp of todos(doc, tipo)) {
    const s = shapes.get(sp.getAttribute('id'));
    if (!s || s.hasAttribute('isExpanded')) continue;
    const plano = s.parentNode;
    const dentro = [...sp.childNodes].some((c) => c.nodeType === 1 && shapes.get(c.getAttribute('id'))?.parentNode === plano);
    if (dentro) s.setAttribute('isExpanded', 'true');
  }

  // 1) Pool vazio (o Bizagi sempre grava um "Processo principal" sem nada): sai, com o desenho dele.
  for (const p of todos(doc, 'participant')) {
    const proc = todos(doc, 'process').find((x) => x.getAttribute('id') === p.getAttribute('processRef'));
    // Só o pool realmente vazio (sem raias) e só se houver outro pool: um desenho que é só pools e raias fica.
    const vazio = proc && ![...proc.childNodes].some((n) => n.nodeType === 1 && !['documentation', 'extensionElements'].includes(n.localName)
      && !(n.localName === 'laneSet' && !todos(n, 'lane').length))
      && todos(doc, 'participant').length > 1;
    if (vazio) {
      shapes.get(p.getAttribute('id'))?.parentNode.removeChild(shapes.get(p.getAttribute('id')));
      p.parentNode.removeChild(p);
      proc.parentNode.removeChild(proc);
    }
  }
  // 2) Raias sem flowNodeRef (o Bizagi não grava): cada elemento vai para a raia que contém o seu centro.
  for (const proc of todos(doc, 'process')) {
    const lanes = todos(proc, 'lane').filter((l) => ![...l.childNodes].some((n) => n.localName === 'childLaneSet' && [...n.childNodes].some((c) => c.localName === 'lane')));
    if (!lanes.length || lanes.some((l) => [...l.childNodes].some((n) => n.localName === 'flowNodeRef'))) continue;
    const nos = [...proc.childNodes].filter((n) => n.nodeType === 1 && /Event$|Task$|^task$|Gateway$|^subProcess$|^callActivity$|^transaction$/.test(n.localName));
    for (const no of nos) {
      const c = caixa(no.getAttribute('id')); if (!c) continue;
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      const lane = lanes.find((l) => { const b = caixa(l.getAttribute('id')); return b && cx >= b.x && cx < b.x + b.w && cy >= b.y && cy < b.y + b.h; });
      if (!lane) continue;
      const ref = doc.createElementNS(BPMN, 'flowNodeRef');
      ref.appendChild(doc.createTextNode(no.getAttribute('id')));
      lane.appendChild(ref);
    }
  }
  // 2b) Condição vazia ou "None" (o Signavio grava em toda seta): não é condição, e desenharia o losango de
  //     seta condicional saindo de tarefa.
  for (const c of todos(doc, 'conditionExpression')) {
    const v = (c.textContent ?? '').trim();
    if (!v || /^none$/i.test(v)) c.parentNode.removeChild(c);
  }
  // 2c) Seta de sequência ligada a uma anotação (algumas ferramentas deixam): no BPMN isso é associação (pontilhada).
  const anotacoes = new Set(todos(doc, 'textAnnotation').map((a) => a.getAttribute('id')));
  for (const f of todos(doc, 'sequenceFlow')) {
    if (!anotacoes.has(f.getAttribute('sourceRef')) && !anotacoes.has(f.getAttribute('targetRef'))) continue;
    const a = doc.createElementNS(f.namespaceURI, f.prefix ? f.prefix + ':association' : 'association');
    for (const at of ['id', 'sourceRef', 'targetRef']) a.setAttribute(at, f.getAttribute(at));
    f.parentNode.replaceChild(a, f);
    for (const r of [...todos(doc, 'incoming'), ...todos(doc, 'outgoing')]) if (r.textContent.trim() === f.getAttribute('id')) r.parentNode.removeChild(r);
  }

  // 3) Cores (extensão do Bizagi) e fontes (BPMNLabelStyle do desenho).
  const estilos = new Map(todos(doc, 'BPMNLabelStyle').map((s) => { const f = [...s.childNodes].find((n) => n.localName === 'Font'); return [s.getAttribute('id'), f ? { tamanho: Number(f.getAttribute('size')) || null, negrito: f.getAttribute('isBold') === 'true', italico: f.getAttribute('isItalic') === 'true', sublinhado: f.getAttribute('isUnderline') === 'true' } : null]; }));
  const corBizagi = (v) => (!v ? null : /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : v === 'Transparent' ? 'none' : v === 'White' ? '#FFFFFF' : v === 'Black' ? '#000000' : null);
  for (const props of todos(doc, 'BizagiProperties')) {
    let el = props.parentNode; while (el && !el.getAttribute?.('id')) el = el.parentNode;
    if (!el) continue;
    const p = Object.fromEntries([...props.childNodes].filter((n) => n.localName === 'BizagiProperty').map((n) => [n.getAttribute('name'), n.getAttribute('value')]));
    visual.set(el.getAttribute('id'), { fill: corBizagi(p.bgColor), borda: corBizagi(p.borderColor), fonte: { cor: corBizagi(p.textColor) } });
  }
  const emPontos = /bizagi/i.test(raiz.getAttribute('exporter') ?? '') || todos(doc, 'BizagiExtensions').length > 0;
  if (!emPontos) for (const [k, f] of estilos) if (f?.tamanho) estilos.set(k, { ...f, px: f.tamanho, tamanho: null });
  // Cores do Signavio (signavioMetaData bgcolor/bordercolor no próprio elemento).
  for (const m of todos(doc, 'signavioMetaData')) {
    const chave = m.getAttribute('metaKey'); if (chave !== 'bgcolor' && chave !== 'bordercolor') continue;
    let el = m.parentNode; while (el && !el.getAttribute?.('id')) el = el.parentNode;
    const cor = corCss(m.getAttribute('metaValue')); if (!el || !cor) continue;
    const v = visual.get(el.getAttribute('id')) ?? {};
    v[chave === 'bgcolor' ? 'fill' : 'borda'] = cor;
    visual.set(el.getAttribute('id'), v);
  }
  for (const s of todos(doc, 'BPMNShape')) {
    const id = s.getAttribute('bpmnElement');
    const label = [...s.childNodes].find((n) => n.localName === 'BPMNLabel');
    const fonte = label && estilos.get(label.getAttribute('labelStyle'));
    const v = visual.get(id) ?? {};
    if (fonte) v.fonte = { ...(v.fonte ?? {}), ...fonte };
    // Rótulo de fora (eventos, gateways, dados): largura e lado do texto que o desenho guarda.
    const b = label && [...label.childNodes].find((n) => n.localName === 'Bounds'), c = caixa(id);
    if (b && c && +b.getAttribute('width') > 0 && !(+b.getAttribute('x') === 0 && +b.getAttribute('y') === 0)) {
      v.larguraTexto = +b.getAttribute('width');
      v.textoAcima = +b.getAttribute('y') + +b.getAttribute('height') / 2 < c.y;
    }
    if (Object.keys(v).length) visual.set(id, v);
  }
  // Cabeçalho do pool: vai até onde começam as suas raias (cada ferramenta usa uma largura).
  for (const p of todos(doc, 'participant')) {
    const proc = todos(doc, 'process').find((x) => x.getAttribute('id') === p.getAttribute('processRef'));
    const c = caixa(p.getAttribute('id')); if (!proc || !c) continue;
    const horizontal = shapes.get(p.getAttribute('id')).getAttribute('isHorizontal') !== 'false';
    const raias = todos(proc, 'lane').map((l) => caixa(l.getAttribute('id'))).filter(Boolean);
    if (!raias.length) continue;
    const cabecalho = Math.min(...raias.map((r) => (horizontal ? r.x - c.x : r.y - c.y)));
    if (cabecalho >= 10 && cabecalho <= 120) visual.set(p.getAttribute('id'), { ...(visual.get(p.getAttribute('id')) ?? {}), cabecalho });
  }
  // Cores do padrão "BPMN in Color" (color:background-color, color:border-color, color:color no rótulo) e da
  // extensão do bpmn.io (bioc:fill, bioc:stroke), que Camunda, bpmn.io e outras ferramentas gravam no desenho.
  const atrCor = (el, nomes) => [...(el.attributes ?? [])].find((a) => nomes.includes(a.localName) && /color|biocolor/i.test(a.namespaceURI ?? ''))?.value;
  for (const s of [...todos(doc, 'BPMNShape'), ...todos(doc, 'BPMNEdge')]) {
    const fill = corCss(atrCor(s, ['background-color', 'fill'])), borda = corCss(atrCor(s, ['border-color', 'stroke']));
    const label = [...s.childNodes].find((n) => n.localName === 'BPMNLabel');
    const fonte = label && corCss(atrCor(label, ['color']));
    if (!fill && !borda && !fonte) continue;
    const id = s.getAttribute('bpmnElement'), v = visual.get(id) ?? {};
    if (fill) v.fill = fill;
    if (borda) v.borda = borda;
    if (fonte || borda) v.fonte = { ...(v.fonte ?? {}), cor: fonte ?? borda };
    visual.set(id, v);
  }
  // Nomes com quebra de linha do Windows.
  for (const el of todos(doc, '*')) if (el.getAttribute?.('name')?.includes('\r')) el.setAttribute('name', texto(el.getAttribute('name')));
  return { bpmn: new XMLSerializer().serializeToString(doc), visual, avisos, nome: texto(todos(doc, 'collaboration')[0]?.getAttribute('name') || todos(doc, 'process')[0]?.getAttribute('name') || '') };
}
