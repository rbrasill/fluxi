// XPDL 2.2 (o formato de dentro do .bpm do Bizagi, e o da exportação XPDL) → BPMN 2.0 com desenho (DI).
// Devolve também o "visual" de cada elemento (cores, fonte, texto de fora da forma), que o BPMN não guarda,
// e as setas sem ponta (soltas no original), para o desenho final.
import { DOMParser } from '@xmldom/xmldom';

const filhos = (el, nome) => [...(el?.childNodes ?? [])].filter((n) => n.nodeType === 1 && n.localName === nome);
const filho = (el, nome) => filhos(el, nome)[0];
const caminho = (el, ...nomes) => nomes.reduce((e, n) => filho(e, n), el);
const elementos = (el) => [...(el?.childNodes ?? [])].filter((n) => n.nodeType === 1);
const descendente = (el, nome) => el?.getElementsByTagNameNS ? [...el.getElementsByTagNameNS('*', nome)][0] : undefined;
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r\n?|\n/g, '&#10;');
// O BPMN não aceita id começando com número (o Bizagi usa GUIDs): prefixo, como na exportação BPMN do Bizagi.
const ID = (s) => (s ? 'Id_' + s : null);
// Cor do Bizagi: inteiro ARGB com sinal (-1 = branco, -16777216 = preto). Alfa zero = transparente.
export function cor(v) {
  if (v == null || v === '' || Number.isNaN(Number(v))) return null;
  const n = Number(v) >>> 0;
  if ((n >>> 24) === 0) return 'none';
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0').toUpperCase();
}
// Quebra de linha do Bizagi é \r (às vezes dupla); espaços nas pontas saem.
export const texto = (s) => String(s ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');

const TAREFAS = { TaskUser: 'userTask', TaskService: 'serviceTask', TaskManual: 'manualTask', TaskScript: 'scriptTask', TaskSend: 'sendTask', TaskReceive: 'receiveTask', TaskBusinessRule: 'businessRuleTask', TaskReference: 'task' };
const DEFINICOES = { Message: 'messageEventDefinition', Timer: 'timerEventDefinition', Conditional: 'conditionalEventDefinition', Signal: 'signalEventDefinition', Link: 'linkEventDefinition', Error: 'errorEventDefinition', Cancel: 'cancelEventDefinition', Compensation: 'compensateEventDefinition', Escalation: 'escalationEventDefinition', Terminate: 'terminateEventDefinition' };
const GATEWAYS = { Exclusive: 'exclusiveGateway', XOR: 'exclusiveGateway', Inclusive: 'inclusiveGateway', OR: 'inclusiveGateway', Parallel: 'parallelGateway', AND: 'parallelGateway', Complex: 'complexGateway', EventBased: 'eventBasedGateway' };

function lerVisual(g) {
  if (!g) return null;
  const f = filho(g, 'Formatting');
  const val = (n) => filho(f, n)?.textContent?.trim();
  return {
    fill: cor(g.getAttribute('FillColor')), borda: g.getAttribute('BorderVisible') === 'false' ? 'none' : cor(g.getAttribute('BorderColor')),
    fonte: f ? { tamanho: Number(val('SizeFont')) || null, negrito: val('Bold') === 'true', italico: val('Italic') === 'true', sublinhado: val('Underline') === 'true', cor: cor(val('ColorFont')), alinhamento: val('Alignment') } : null,
  };
}
function lerNo(el) {
  const g = caminho(el, 'NodeGraphicsInfos', 'NodeGraphicsInfo');
  const c = filho(g, 'Coordinates');
  if (!g || !c) return null;
  const expandido = g.getAttribute('Expanded') === 'true';
  const w = +(expandido && g.getAttribute('ExpandedWidth') || g.getAttribute('Width')), h = +(expandido && g.getAttribute('ExpandedHeight') || g.getAttribute('Height'));
  const t = g.getAttribute('TextWidth') ? { x: +g.getAttribute('TextX'), y: +g.getAttribute('TextY'), w: +g.getAttribute('TextWidth'), h: +g.getAttribute('TextHeight') } : null;
  return { x: +c.getAttribute('XCoordinate'), y: +c.getAttribute('YCoordinate'), w, h, expandido, texto: t, visual: lerVisual(g) };
}
/**
 * O tamanho aproximado de um texto curto na fonte dos rótulos do Bizagi (8 pontos). Serve quando o arquivo guarda
 * só o canto do rótulo, sem o tamanho: sem isso, um "Não" ao lado da seta seria centrado como se fosse largo.
 */
export function tamanhoDoTexto(t) {
  const linhas = String(t ?? '').split('\n');
  return { w: Math.min(150, Math.max(...linhas.map((l) => l.trim().length), 1) * 6 + 2), h: 14 * linhas.length };
}
function lerLigacao(el) {
  const g = caminho(el, 'ConnectorGraphicsInfos', 'ConnectorGraphicsInfo');
  if (!g) return null;
  const tx = g.getAttribute('TextX');
  return { pontos: filhos(g, 'Coordinates').map((c) => ({ x: +c.getAttribute('XCoordinate'), y: +c.getAttribute('YCoordinate') })), texto: tx ? { x: +tx, y: +g.getAttribute('TextY'), w: +g.getAttribute('TextWidth') || tamanhoDoTexto(texto(el.getAttribute('Name'))).w, h: +g.getAttribute('TextHeight') || tamanhoDoTexto(texto(el.getAttribute('Name'))).h } : null, visual: lerVisual(g) };
}

// Texto formatado do Bizagi (HTML): fica só o texto, um parágrafo por linha.
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const semHtml = (h) => (h ?? '').replace(/<\/p>\s*<p[^>]*>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTIDADES[e.toLowerCase()] ?? m)).trim();

/**
 * Um Diagram.xml (XPDL 2.2) → { bpmn, visual, soltas, avisos }.
 * As coordenadas do Bizagi são relativas ao pool; no BPMN viram absolutas.
 */
export function xpdlParaBpmn(xml, limite = { elementos: 5000 }) {
  if (/<!DOCTYPE/i.test(xml)) throw new Error('Arquivo com DOCTYPE recusado.');
  const avisos = [];
  const doc = new DOMParser({ onError: () => {} }).parseFromString(xml, 'text/xml');
  const pacote = doc.documentElement;
  if (!pacote || pacote.localName !== 'Package') throw new Error('Não é um diagrama XPDL.');
  const processos = new Map(filhos(filho(pacote, 'WorkflowProcesses'), 'WorkflowProcess').map((p) => [p.getAttribute('Id'), p]));
  const visual = new Map(); // id BPMN → visual
  const caixas = new Map(); // id BPMN → caixa absoluta
  const soltas = []; // setas sem origem ou destino no original
  const processosBpmn = [], participantes = [], di = [], diagramasExtras = [];
  let total = 0;

  const nomesDeRepositorio = new Map(filhos(filho(pacote, 'DataStores'), 'DataStore').map((d) => [d.getAttribute('Id'), d.getAttribute('Name')]));
  const pools = filhos(filho(pacote, 'Pools'), 'Pool').map((p) => ({ el: p, no: lerNo(p), proc: processos.get(p.getAttribute('Process')) }));
  const visiveis = pools.filter((p) => p.el.getAttribute('BoundaryVisible') !== 'false' && p.no && p.no.w > 0 && p.no.h > 0);
  // No arquivo do Bizagi, pools, elementos, setas e artefatos são medidos todos a partir do mesmo ponto (a página);
  // só as raias são medidas a partir do canto do seu pool. Conferido em arquivos das versões 1.5, 2.7, 3.7, 4.0 e
  // 4.2: nessa leitura todos os elementos caem dentro do seu pool, e em nenhuma outra.
  const origemPacote = { x: 0, y: 0 };

  const shape = (id, b, extra = '', rotulo = null) =>
    `<bpmndi:BPMNShape id="di_${id}" bpmnElement="${id}"${extra}><dc:Bounds x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" />${rotulo ? `<bpmndi:BPMNLabel><dc:Bounds x="${rotulo.x}" y="${rotulo.y}" width="${rotulo.w}" height="${rotulo.h}" /></bpmndi:BPMNLabel>` : ''}</bpmndi:BPMNShape>`;
  const edge = (id, pontos, o, rot) =>
    `<bpmndi:BPMNEdge id="di_${id}" bpmnElement="${id}">${pontos.map((p) => `<di:waypoint x="${o.x + p.x}" y="${o.y + p.y}" />`).join('')}${rot ? `<bpmndi:BPMNLabel><dc:Bounds x="${o.x + rot.x}" y="${o.y + rot.y}" width="${rot.w}" height="${rot.h}" /></bpmndi:BPMNLabel>` : ''}</bpmndi:BPMNEdge>`;
  // Pontos de uma seta que o Bizagi guardou sem traçado: reta entre as bordas das duas caixas.
  function retaEntre(a, b) {
    const borda = (c, alvo) => { const cx = c.x + c.w / 2, cy = c.y + c.h / 2, dx = alvo.x - cx, dy = alvo.y - cy; const k = Math.min(dx ? c.w / 2 / Math.abs(dx) : Infinity, dy ? c.h / 2 / Math.abs(dy) : Infinity); return { x: cx + dx * k, y: cy + dy * k }; };
    const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    return [borda(a, cb), borda(b, ca)];
  }

  /** As atividades e setas de um contêiner (processo ou subprocesso) → XML BPMN; preenche DI, visual e caixas. */
  function conteudo(container, o, raias, porta, planoDi) {
    const nos = [], fluxos = [];
    const ativs = filhos(filho(container, 'Activities'), 'Activity');
    for (const a of ativs) {
      if (++total > limite.elementos) throw new Error(`Diagrama grande demais (mais de ${limite.elementos} elementos).`);
      const id = ID(a.getAttribute('Id')), no = lerNo(a);
      const nome = texto(a.getAttribute('Name'));
      if (!no) { avisos.push(`"${nome || 'Elemento sem nome'}" não tem posição no original e ficou de fora.`); continue; }
      const b = { x: o.x + no.x, y: o.y + no.y, w: no.w, h: no.h };
      let tag = 'task', corpo = '', attrs = '', rotuloFora = false, extraDi = '';
      const ev = filho(a, 'Event'), impl = filho(a, 'Implementation'), route = filho(a, 'Route'), bloco = filho(a, 'BlockActivity');
      if (ev) {
        rotuloFora = true;
        const tipo = elementos(ev)[0];
        const gat = tipo?.getAttribute('Trigger') || tipo?.getAttribute('Result') || 'None';
        const lancamento = [...(tipo?.getElementsByTagNameNS?.('*', '*') ?? [])].some((n) => n.getAttribute?.('CatchThrow') === 'THROW');
        const alvo = tipo?.getAttribute('Target');
        if (tipo?.localName === 'StartEvent') tag = 'startEvent';
        else if (tipo?.localName === 'EndEvent') tag = 'endEvent';
        else if (alvo) { tag = 'boundaryEvent'; attrs = ` attachedToRef="${ID(alvo)}" cancelActivity="${tipo.getAttribute('Interrupting') === 'false' || tipo.getAttribute('IsInterrupting') === 'false' ? 'false' : 'true'}"`; }
        else tag = lancamento ? 'intermediateThrowEvent' : 'intermediateCatchEvent';
        if (gat === 'Multiple' || gat === 'ParallelMultiple') { corpo = '<messageEventDefinition /><signalEventDefinition />'; if (gat === 'ParallelMultiple') attrs += ' parallelMultiple="true"'; }
        else if (DEFINICOES[gat]) corpo = `<${DEFINICOES[gat]} />`;
        else if (gat !== 'None') avisos.push(`Evento "${nome || 'sem nome'}" com gatilho "${gat}" foi desenhado como evento simples.`);
      } else if (route) {
        rotuloFora = true;
        const t = route.getAttribute('GatewayType') || 'Exclusive';
        tag = route.getAttribute('ExclusiveType') === 'Event' || /Event/.test(t) ? 'eventBasedGateway' : GATEWAYS[t] || 'exclusiveGateway';
        if (tag === 'exclusiveGateway' && route.getAttribute('MarkerVisible') === 'true') extraDi = ' isMarkerVisible="true"';
      } else if (bloco) {
        const set = filhos(filho(container, 'ActivitySets'), 'ActivitySet').find((s) => s.getAttribute('Id') === bloco.getAttribute('ActivitySetId'))
          ?? filhos(filho(processoDe(container), 'ActivitySets'), 'ActivitySet').find((s) => s.getAttribute('Id') === bloco.getAttribute('ActivitySetId'));
        tag = a.getAttribute('IsATransaction') === 'true' || bloco.getAttribute('IsATransaction') === 'true' ? 'transaction' : 'subProcess';
        if (set?.getAttribute('TriggeredByEvent') === 'true' || a.getAttribute('TriggeredByEvent') === 'true') attrs += ' triggeredByEvent="true"';
        const temConteudo = set && filhos(filho(set, 'Activities'), 'Activity').length > 0;
        const expandido = no.expandido || bloco.getAttribute('View') === 'EXPANDED';
        extraDi = ` isExpanded="${expandido}"`;
        if (temConteudo) {
          // Expandido: o conteúdo fica dentro da caixa. Recolhido: vira uma página própria, como no Bizagi.
          const plano = expandido ? planoDi : [];
          // O que está dentro de um subprocesso aberto é medido a partir do canto da caixa dele (o resto, da página).
          const dentro = conteudo(set, expandido ? { x: b.x, y: b.y } : { x: 0, y: 0 }, [], porta, plano);
          corpo = dentro.xml;
          if (!expandido) diagramasExtras.push({ id, nome, di: plano });
        }
      } else if (impl) {
        const sub = filho(impl, 'SubFlow');
        const t = elementos(filho(impl, 'Task'))[0];
        tag = sub ? 'callActivity' : TAREFAS[t?.localName] || 'task';
      }
      const loop = filho(a, 'Loop');
      if (loop && tag !== 'startEvent' && !rotuloFora) {
        const lt = loop.getAttribute('LoopType');
        if (lt === 'Standard') corpo += '<standardLoopCharacteristics />';
        else if (lt === 'MultiInstance') {
          const mi = filho(loop, 'LoopMultiInstance');
          corpo += `<multiInstanceLoopCharacteristics isSequential="${(mi?.getAttribute('MI_Ordering') || mi?.getAttribute('MIOrdering')) === 'Sequential'}" />`;
        }
      }
      if (a.getAttribute('IsForCompensation') === 'true') attrs += ' isForCompensation="true"';
      nos.push(`<${tag} id="${id}" name="${esc(nome)}"${attrs}>${corpo}</${tag}>`);
      const rot = rotuloFora && no.texto && no.texto.w > 0 ? { x: o.x + no.texto.x, y: o.y + no.texto.y, w: no.texto.w, h: no.texto.h } : null;
      planoDi.push(shape(id, b, extraDi, rot));
      caixas.set(id, b);
      visual.set(id, { ...no.visual, larguraTexto: rotuloFora ? no.texto?.w : null, textoAcima: rotuloFora && no.texto ? no.texto.y + no.texto.h / 2 < no.y : false });
      // Raia pelo centro (o Bizagi não guarda em que raia cada elemento está).
      if (raias.length) {
        const cx = no.x + no.w / 2, cy = no.y + no.h / 2;
        const r = raias.find((r) => r.no && (r.vertical ? cx >= r.no.x && cx < r.no.x + r.no.w : cy >= r.no.y && cy < r.no.y + r.no.h));
        if (r) r.nos.push(id);
      }
      for (const sets of ['InputSets', 'OutputSets']) for (const s of filhos(filho(a, sets), sets.slice(0, -1)))
        for (const io of [...filhos(s, 'Input'), ...filhos(s, 'Output')]) porta.set(ID(io.getAttribute('ArtifactId')), id);
    }
    // Setas (padrão: "Condition Type=DEFAULT" marca o caminho padrão do gateway).
    const padroes = new Map();
    for (const t of filhos(filho(container, 'Transitions'), 'Transition')) {
      const id = ID(t.getAttribute('Id')), de = ID(t.getAttribute('From')), para = ID(t.getAttribute('To')), lig = lerLigacao(t);
      const nome = texto(t.getAttribute('Name'));
      const valido = (x) => x && x !== 'Id_null' && caixas.has(x);
      if (!valido(de) || !valido(para)) {
        if (lig?.pontos?.length >= 2) soltas.push({ id, nome, pontos: lig.pontos.map((p) => ({ x: o.x + p.x, y: o.y + p.y })), visual: lig.visual });
        avisos.push(`A seta "${nome || 'sem nome'}" não tem ${valido(de) ? 'destino' : 'origem'} no original: entrou como linha solta.`);
        continue;
      }
      if (filho(t, 'Condition')?.getAttribute('Type') === 'DEFAULT' || filho(t, 'Condition')?.getAttribute('Type') === 'OTHERWISE') padroes.set(de, id);
      fluxos.push(`<sequenceFlow id="${id}" name="${esc(nome)}" sourceRef="${de}" targetRef="${para}" />`);
      planoDi.push(edge(id, lig?.pontos?.length >= 2 ? lig.pontos : retaEntre(caixas.get(de), caixas.get(para)).map((p) => ({ x: p.x - o.x, y: p.y - o.y })), o, nome && lig?.texto ? lig.texto : null));
      if (lig?.visual) visual.set(id, lig.visual);
    }
    let xml = nos.join('') + fluxos.join('');
    for (const [gw, fluxo] of padroes) xml = xml.replace(new RegExp(`(<\\w*Gateway id="${gw}"[^>]*?)>`), `$1 default="${fluxo}">`);
    return { xml };
  }
  function processoDe(el) { let e = el; while (e && e.localName !== 'WorkflowProcess') e = e.parentNode; return e; }

  // Pools e processos.
  const comParticipante = [];
  for (const p of pools) {
    const proc = p.proc;
    const visivel = visiveis.includes(p);
    if (!proc) continue;
    const temNos = filhos(filho(proc, 'Activities'), 'Activity').length > 0;
    if (!visivel && !temNos) continue; // o "Processo principal" vazio que o Bizagi sempre cria
    const o = { x: 0, y: 0 };
    const vertical = (p.el.getAttribute('Orientation') || '').toUpperCase() === 'VERTICAL';
    // A raia é medida a partir do canto do pool: passa para a medida da página, como o resto.
    const raias = filhos(filho(p.el, 'Lanes'), 'Lane').map((l) => { const no = lerNo(l); if (no && p.no) { no.x += p.no.x; no.y += p.no.y; } return { el: l, no, nos: [], vertical }; });
    const topo = raias.filter((r) => r.no && !r.el.getAttribute('ParentLane'));
    const cabecalho = p.no && topo.length ? Math.min(...topo.map((r) => (vertical ? r.no.y - p.no.y : r.no.x - p.no.x))) : 0;
    if (p.no?.visual && cabecalho >= 10 && cabecalho <= 120) p.no.visual.cabecalho = cabecalho;
    const porta = new Map();
    const pid = ID(proc.getAttribute('Id'));
    const plano = [];
    const { xml } = conteudo(proc, o, raias, porta, plano);
    // Dados do processo.
    const dados = [];
    const dado = (d, xmlEl) => {
      const no = lerNo(d); if (!no) return;
      const id = ID(d.getAttribute('Id'));
      const b = { x: o.x + no.x, y: o.y + no.y, w: no.w, h: no.h };
      dados.push(xmlEl(id));
      plano.push(shape(id, b, '', no.texto && no.texto.w > 0 ? { x: o.x + no.texto.x, y: o.y + no.texto.y, w: no.texto.w, h: no.texto.h } : null));
      caixas.set(id, b);
      visual.set(id, { ...no.visual, larguraTexto: no.texto?.w, textoAcima: no.texto ? no.texto.y + no.texto.h / 2 < no.y : false });
    };
    for (const d of filhos(filho(proc, 'DataObjects'), 'DataObject')) dado(d, (id) => `<dataObject id="${id}_obj" /><dataObjectReference id="${id}" name="${esc(texto(d.getAttribute('Name')))}" dataObjectRef="${id}_obj" />`);
    for (const d of filhos(filho(proc, 'DataStoreReferences'), 'DataStoreReference')) dado(d, (id) => `<dataStoreReference id="${id}" name="${esc(texto(d.getAttribute('Name') || nomesDeRepositorio.get(d.getAttribute('DataStoreRef'))))}" />`);
    // Entradas e saídas do processo que aparecem no desenho (as invisíveis ligam dados às atividades).
    for (const io of [...filhos(filho(proc, 'DataInputOutputs'), 'DataInput'), ...filhos(filho(proc, 'DataInputOutputs'), 'DataOutput')]) {
      const no = lerNo(io);
      if (no && no.w > 0 && caminho(io, 'NodeGraphicsInfos', 'NodeGraphicsInfo')?.getAttribute('BorderVisible') !== 'false')
        dado(io, (id) => `<dataObject id="${id}_obj" /><dataObjectReference id="${id}" name="${esc(texto(io.getAttribute('Name')))}" dataObjectRef="${id}_obj" />`);
    }
    for (const da of filhos(filho(proc, 'DataAssociations'), 'DataAssociation')) {
      const id = ID(da.getAttribute('Id'));
      const de = porta.get(ID(da.getAttribute('From'))) ?? ID(da.getAttribute('From')), para = porta.get(ID(da.getAttribute('To'))) ?? ID(da.getAttribute('To'));
      if (!caixas.has(de) || !caixas.has(para) || de === para) { avisos.push('Uma ligação de dados com ponta invisível no original ficou de fora.'); continue; }
      dados.push(`<association id="${id}" sourceRef="${de}" targetRef="${para}" associationDirection="One" />`);
      const lig = lerLigacao(da);
      plano.push(edge(id, lig?.pontos?.length >= 2 ? lig.pontos : retaEntre(caixas.get(de), caixas.get(para)).map((q) => ({ x: q.x - o.x, y: q.y - o.y })), o, null));
    }
    const laneSet = raias.length ? (() => {
      // Raias dentro de raias (ParentLane): a mais externa leva as de dentro.
      const pai = (r) => r.el.getAttribute('ParentLane');
      const montar = (r) => {
        const filhasR = raias.filter((x) => pai(x) === r.el.getAttribute('Id'));
        const lid = ID(r.el.getAttribute('Id'));
        if (r.no) { plano.unshift(shape(lid, { x: o.x + r.no.x, y: o.y + r.no.y, w: r.no.w, h: r.no.h }, ` isHorizontal="${!vertical}"`)); visual.set(lid, r.no.visual); }
        const nos = filhasR.length ? [] : r.nos;
        return `<lane id="${lid}" name="${esc(texto(r.el.getAttribute('Name')))}">${nos.map((n) => `<flowNodeRef>${n}</flowNodeRef>`).join('')}${filhasR.length ? `<childLaneSet id="cls_${lid}">${filhasR.map(montar).join('')}</childLaneSet>` : ''}</lane>`;
      };
      return `<laneSet id="ls_${pid}">${raias.filter((r) => !pai(r) || !raias.some((x) => x.el.getAttribute('Id') === pai(r))).map(montar).join('')}</laneSet>`;
    })() : '';
    processosBpmn.push({ pid, nome: texto(proc.getAttribute('Name')), xml: laneSet + xml + dados.join('') });
    if (visivel) {
      const partId = ID(p.el.getAttribute('Id'));
      participantes.push(`<participant id="${partId}" name="${esc(texto(p.el.getAttribute('Name')))}" processRef="${pid}" />`);
      di.push(shape(partId, { x: p.no.x, y: p.no.y, w: p.no.w, h: p.no.h }, ` isHorizontal="${!vertical}"`));
      visual.set(partId, p.no.visual);
      caixas.set(partId, { x: p.no.x, y: p.no.y, w: p.no.w, h: p.no.h });
      comParticipante.push(pid);
    }
    di.push(...plano);
  }
  // Pools sem processo desenhado (caixa-preta).
  for (const p of visiveis) if (!p.proc || !processosBpmn.some((x) => x.pid === ID(p.proc.getAttribute('Id')))) {
    const partId = ID(p.el.getAttribute('Id'));
    if (participantes.some((x) => x.includes(`"${partId}"`))) continue;
    participantes.push(`<participant id="${partId}" name="${esc(texto(p.el.getAttribute('Name')))}" />`);
    di.push(shape(partId, { x: p.no.x, y: p.no.y, w: p.no.w, h: p.no.h }, ' isHorizontal="true"'));
    caixas.set(partId, { x: p.no.x, y: p.no.y, w: p.no.w, h: p.no.h });
  }

  // Artefatos e ligações do pacote: a origem é escolhida pela ligação que "encaixa" (a ponta toca a caixa).
  const artefatos = [];
  for (const art of filhos(filho(pacote, 'Artifacts'), 'Artifact')) {
    const no = lerNo(art); if (!no) continue;
    const id = ID(art.getAttribute('Id')), tipo = art.getAttribute('ArtifactType');
    const b = { x: origemPacote.x + no.x, y: origemPacote.y + no.y, w: no.w, h: no.h };
    if (art.getAttribute('BizAgiArtifactType') === 'FormattedText') {
      artefatos.push(`<textAnnotation id="${id}"><text>${esc(semHtml(art.getAttribute('TextAnnotation')))}</text></textAnnotation>`);
      di.push(shape(id, b)); caixas.set(id, b); visual.set(id, { ...no.visual, textoSolto: true });
      continue;
    }
    if (tipo === 'Annotation') artefatos.push(`<textAnnotation id="${id}"><text>${esc(texto(art.getAttribute('TextAnnotation')))}</text></textAnnotation>`);
    else if (tipo === 'Group') artefatos.push(`<group id="${id}" />`);
    else if (tipo === 'DataObject') artefatos.push(`<dataObject id="${id}_obj" /><dataObjectReference id="${id}" name="${esc(texto(art.getAttribute('Name')))}" dataObjectRef="${id}_obj" />`);
    else { avisos.push(`Um artefato do tipo "${tipo}" ficou de fora.`); continue; }
    di.push(shape(id, b));
    caixas.set(id, b);
    visual.set(id, no.visual);
  }
  // Ponta que aponta para o conteúdo de um subprocesso (ActivitySet) vale como a caixa do subprocesso.
  const donoDoConjunto = new Map();
  for (const b of [...pacote.getElementsByTagNameNS('*', 'BlockActivity')]) if (b.getAttribute('ActivitySetId')) donoDoConjunto.set(ID(b.getAttribute('ActivitySetId')), ID(b.parentNode.getAttribute('Id')));
  const ponta = (v) => { const id = v ? ID(v) : null; return id && !caixas.has(id) && donoDoConjunto.has(id) ? donoDoConjunto.get(id) : id; };
  // Ponta que o arquivo não diz a quem pertence (o Bizagi deixa assim nas mensagens para um pool fechado): vale a
  // caixa em que a ponta do traçado encosta, a menor delas.
  const caixaEm = (q) => {
    let achada = null, area = Infinity;
    for (const [id, c] of caixas) {
      if (q.x < c.x - 3 || q.x > c.x + c.w + 3 || q.y < c.y - 3 || q.y > c.y + c.h + 3) continue;
      if (c.w * c.h < area) { achada = id; area = c.w * c.h; }
    }
    return achada;
  };
  const pontas = (el) => {
    let de = ponta(el.getAttribute('Source')), para = ponta(el.getAttribute('Target'));
    const pts = lerLigacao(el)?.pontos;
    if (pts?.length >= 2) {
      if (!caixas.has(de)) de = caixaEm(pts[0]) ?? de;
      if (!caixas.has(para)) para = caixaEm(pts[pts.length - 1]) ?? para;
    }
    return de && de === para ? [null, null] : [de, para];
  };
  // Ligação desenhada com uma ponta no ar (sem origem ou sem destino no arquivo): entra como linha solta, no
  // traçado original; sem traçado, não há o que desenhar.
  let mensagensSoltas = 0, associacoesSoltas = 0, semTracado = 0;
  const solta = (el, tipo) => {
    const lig = lerLigacao(el);
    if (!(lig?.pontos?.length >= 2)) { semTracado++; return false; }
    soltas.push({ id: ID(el.getAttribute('Id')), nome: texto(el.getAttribute('Name')), pontos: lig.pontos, visual: lig.visual, tipo });
    return true;
  };
  for (const as of filhos(filho(pacote, 'Associations'), 'Association')) {
    const id = ID(as.getAttribute('Id')), [de, para] = pontas(as);
    if (!caixas.has(de) || !caixas.has(para)) { if (solta(as, 'associacao')) associacoesSoltas++; continue; }
    artefatos.push(`<association id="${id}" sourceRef="${de}" targetRef="${para}" />`);
    const lig = lerLigacao(as);
    di.push(edge(id, lig?.pontos?.length >= 2 ? lig.pontos : retaEntre(caixas.get(de), caixas.get(para)).map((q) => ({ x: q.x - origemPacote.x, y: q.y - origemPacote.y })), origemPacote, null));
  }
  // Mensagens entre pools.
  const mensagens = [];
  for (const m of filhos(filho(pacote, 'MessageFlows'), 'MessageFlow')) {
    const id = ID(m.getAttribute('Id')), [de, para] = pontas(m);
    if (!caixas.has(de) || !caixas.has(para)) { if (solta(m, 'mensagem')) mensagensSoltas++; continue; }
    const nome = texto(m.getAttribute('Name'));
    mensagens.push(`<messageFlow id="${id}" name="${esc(nome)}" sourceRef="${de}" targetRef="${para}" />`);
    const lig = lerLigacao(m);
    di.push(edge(id, lig?.pontos?.length >= 2 ? lig.pontos : retaEntre(caixas.get(de), caixas.get(para)).map((q) => ({ x: q.x - origemPacote.x, y: q.y - origemPacote.y })), origemPacote, nome && lig?.texto ? lig.texto : null));
  }
  const plural = (n, um, varios) => (n === 1 ? um : varios.replace('N', n));
  if (mensagensSoltas) avisos.push(plural(mensagensSoltas, 'Uma mensagem está com uma ponta no ar no original: entrou como linha solta.', 'N mensagens estão com uma ponta no ar no original: entraram como linhas soltas.'));
  if (associacoesSoltas) avisos.push(plural(associacoesSoltas, 'Uma associação está com uma ponta no ar no original: entrou como linha solta.', 'N associações estão com uma ponta no ar no original: entraram como linhas soltas.'));
  if (semTracado) avisos.push(plural(semTracado, 'Uma ligação sem ponta e sem traçado no original ficou de fora.', 'N ligações sem ponta e sem traçado no original ficaram de fora.'));
  if (!processosBpmn.length && !participantes.length) throw new Error('O diagrama está vazio.');
  if (processosBpmn.length) processosBpmn[0].xml += artefatos.join('');
  const pkg = pacote.getAttribute('Id');
  const colab = participantes.length ? ID('colab_' + pkg) : null;
  const plano = colab ?? processosBpmn[0].pid;
  const extras = diagramasExtras.map((d) => `<bpmndi:BPMNDiagram id="dg_${d.id}" name="${esc(d.nome)}"><bpmndi:BPMNPlane id="pl_${d.id}" bpmnElement="${d.id}">${d.di.join('')}</bpmndi:BPMNPlane></bpmndi:BPMNDiagram>`).join('');
  const bpmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="${ID('def_' + pkg)}" targetNamespace="http://incflow/importado">
${processosBpmn.map((p) => `<process id="${p.pid}" name="${esc(p.nome)}">${p.xml}</process>`).join('\n')}
${colab ? `<collaboration id="${colab}">${participantes.join('')}${mensagens.join('')}</collaboration>` : ''}
<bpmndi:BPMNDiagram id="dg_principal"><bpmndi:BPMNPlane id="pl_principal" bpmnElement="${plano}">${di.join('')}</bpmndi:BPMNPlane></bpmndi:BPMNDiagram>${extras}
</definitions>`;
  if (!colab && mensagens.length) avisos.push('Mensagens sem pool ficaram de fora.');
  if (processosBpmn.some((p) => !comParticipante.includes(p.pid)) && colab) avisos.push('Há elementos fora de qualquer pool: entram soltos no desenho.');
  return { bpmn, visual, soltas, avisos, nome: texto(pacote.getAttribute('Name')) };
}
