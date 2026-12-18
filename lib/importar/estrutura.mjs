// BPMN sem desenho (só a estrutura do processo, sem posições): vira a estrutura que o organizador automático do
// INCFlow desenha (lib/fluxo/gerar-xml.ts, o mesmo dos fluxogramas da IA), em raias, no padrão INC (decisão 222).
// Nada é inventado além das posições: só entra o que está no arquivo.
import { DOMParser } from '@xmldom/xmldom';
import { texto } from './xpdl.mjs';

const todos = (el, nome) => [...el.getElementsByTagNameNS('*', nome)];
const filhos = (el) => [...(el?.childNodes ?? [])].filter((n) => n.nodeType === 1);
const nomeDe = (el) => texto(el.getAttribute('name') || '').replace(/\s+/g, ' ').trim();
// Nome que a ferramenta dá sozinha a toda seta ("Sequence Flow 2", "SequenceFlow_1"): não é condição, não vai no desenho.
const NOME_AUTOMATICO = /^(sequence\s*flow|message\s*flow|flow|fluxo(\s+de\s+sequ[eê]ncia)?)[\s_-]*\d*$/i;
const rotuloDe = (el) => { const n = nomeDe(el); return n && !NOME_AUTOMATICO.test(n) ? { rotulo: n } : {}; };

const TAREFAS = /^(task|userTask|serviceTask|manualTask|scriptTask|sendTask|receiveTask|businessRuleTask|subProcess|adHocSubProcess|transaction|callActivity)$/;
const EVENTOS = /^(startEvent|endEvent|intermediateCatchEvent|intermediateThrowEvent|boundaryEvent)$/;
const GATEWAYS = { exclusiveGateway: 'gateway_exclusivo', parallelGateway: 'gateway_paralelo', inclusiveGateway: 'gateway_inclusivo', eventBasedGateway: 'gateway_evento', complexGateway: 'gateway_inclusivo' };

/** O tipo de nó do desenho para um elemento do BPMN, ou null quando não é um nó do fluxo. */
function tipoDe(el) {
  const l = el.localName;
  if (TAREFAS.test(l)) return 'tarefa';
  if (GATEWAYS[l]) return GATEWAYS[l];
  if (!EVENTOS.test(l)) return null;
  const defs = filhos(el).map((n) => n.localName).filter((n) => n.endsWith('EventDefinition'));
  const tem = (d) => defs.includes(`${d}EventDefinition`);
  if (l === 'startEvent') {
    if (defs.length > 1 && el.getAttribute('parallelMultiple') === 'true') return 'inicio_paralelo';
    return tem('message') ? 'inicio_mensagem' : tem('conditional') ? 'inicio_condicional' : 'inicio';
  }
  if (l === 'endEvent') return 'fim';
  if (l === 'intermediateThrowEvent') return tem('link') ? 'link_saida' : tem('message') ? 'evento_mensagem_envio' : 'evento_intermediario';
  if (tem('link')) return 'link_entrada';
  return tem('timer') ? 'evento_tempo' : tem('message') ? 'evento_mensagem' : 'evento_intermediario';
}

/**
 * BPMN (já preparado) → { fluxo, avisos }. `fluxo` está no formato do organizador: raias, nós, conexões e
 * anotações. Lança Error com mensagem para a pessoa quando não há o que desenhar.
 */
export function estruturaDoBpmn(xml, limite = { elementos: 5000 }) {
  const doc = new DOMParser({ onError: () => {} }).parseFromString(xml, 'text/xml');
  const avisos = [];
  const participantes = todos(doc, 'participant');
  const nomeDoPool = new Map(participantes.filter((p) => p.getAttribute('processRef')).map((p) => [p.getAttribute('processRef'), nomeDe(p)]));
  // Pools na ordem do arquivo (a da colaboração primeiro); processo sem pool também entra.
  const processos = todos(doc, 'process');
  const ordem = [...participantes.map((p) => processos.find((x) => x.getAttribute('id') === p.getAttribute('processRef'))).filter(Boolean), ...processos];
  const vistos = new Set();
  const comConteudo = [...new Set(ordem)].filter((p) => filhos(p).some((n) => tipoDe(n)));
  const variosPools = comConteudo.length > 1;

  const raias = [], nos = [], conexoes = [], anotacoes = [];
  const idNo = new Set();
  let escondidos = 0, dados = 0, mensagensDeFora = 0;

  for (const proc of comConteudo) {
    if (vistos.has(proc)) continue;
    vistos.add(proc);
    const nomePool = nomeDoPool.get(proc.getAttribute('id')) || nomeDe(proc) || (variosPools ? `Processo ${vistos.size}` : 'Processo');
    // Raias: só as de último nível (as que têm os elementos); o nome leva o do pool quando há mais de um pool.
    const folhas = todos(proc, 'lane').filter((l) => !todos(l, 'lane').length);
    const raiaDoNo = new Map();
    for (const l of folhas) {
      const id = `r${raias.length + 1}`;
      const nomeRaia = nomeDe(l) || 'Raia';
      raias.push({ id, area: variosPools ? `${nomePool} · ${nomeRaia}` : nomeRaia });
      for (const ref of todos(l, 'flowNodeRef')) raiaDoNo.set(ref.textContent.trim(), id);
    }
    let raiaDoPool = null;
    const raiaPadrao = () => {
      if (!raiaDoPool) { raiaDoPool = `r${raias.length + 1}`; raias.push({ id: raiaDoPool, area: nomePool }); }
      return raiaDoPool;
    };
    // Nós do nível de cima do processo; o que está dentro de um subprocesso fica dentro dele (não é desenhado).
    for (const el of filhos(proc)) {
      const tipo = tipoDe(el);
      if (!tipo) {
        if (/^(dataObject|dataObjectReference|dataStoreReference)$/.test(el.localName)) dados++;
        continue;
      }
      const id = el.getAttribute('id');
      if (!id || idNo.has(id)) continue;
      if (nos.length >= limite.elementos) throw new Error(`Diagrama grande demais (mais de ${limite.elementos} elementos).`);
      if (tipo === 'tarefa') escondidos += filhos(el).filter((n) => tipoDe(n)).length;
      idNo.add(id);
      let nome = nomeDe(el);
      // Evento de borda sem nome: diz em que atividade está, já que no desenho ele fica solto.
      if (el.localName === 'boundaryEvent' && !nome) {
        const dono = filhos(proc).find((n) => n.getAttribute('id') === el.getAttribute('attachedToRef'));
        if (dono && nomeDe(dono)) nome = `Na borda de "${nomeDe(dono)}"`;
      }
      nos.push({ id, tipo, raia: raiaDoNo.get(id) ?? raiaPadrao(), texto: nome });
    }
    for (const f of filhos(proc).filter((n) => n.localName === 'sequenceFlow')) {
      const de = f.getAttribute('sourceRef'), para = f.getAttribute('targetRef');
      if (idNo.has(de) && idNo.has(para)) conexoes.push({ de, para, ...rotuloDe(f) });
    }
  }
  if (!nos.length) throw new Error('O arquivo não tem elementos de processo para desenhar.');

  for (const m of todos(doc, 'messageFlow')) {
    const de = m.getAttribute('sourceRef'), para = m.getAttribute('targetRef');
    if (idNo.has(de) && idNo.has(para)) conexoes.push({ de, para, mensagem: true, ...rotuloDe(m) });
    else mensagensDeFora++;
  }
  // Anotação ligada a um nó: vai como nota embaixo dele.
  const textos = new Map(todos(doc, 'textAnnotation').map((a) => [a.getAttribute('id'), texto(todos(a, 'text')[0]?.textContent ?? '').trim()]));
  let anotacoesSoltas = 0;
  const usadas = new Set();
  for (const a of todos(doc, 'association')) {
    const de = a.getAttribute('sourceRef'), para = a.getAttribute('targetRef');
    const [nota, alvo] = textos.has(de) ? [de, para] : textos.has(para) ? [para, de] : [];
    if (!nota || !textos.get(nota) || !idNo.has(alvo) || usadas.has(nota)) continue;
    usadas.add(nota);
    anotacoes.push({ no: alvo, tipo: 'nota', texto: textos.get(nota) });
  }
  for (const [id, t] of textos) if (t && !usadas.has(id)) anotacoesSoltas++;

  const conta = (n, um, varios) => (n === 1 ? um : varios.replace('N', n));
  if (escondidos) avisos.push(conta(escondidos, 'Um elemento de dentro de subprocesso não foi desenhado: o subprocesso aparece como uma caixa.', 'N elementos de dentro de subprocessos não foram desenhados: cada subprocesso aparece como uma caixa.'));
  if (dados) avisos.push(conta(dados, 'Um objeto ou repositório de dados não foi desenhado.', 'N objetos ou repositórios de dados não foram desenhados.'));
  if (mensagensDeFora) avisos.push(conta(mensagensDeFora, 'Uma mensagem para um pool sem elementos não foi desenhada.', 'N mensagens para pools sem elementos não foram desenhadas.'));
  if (anotacoesSoltas) avisos.push(conta(anotacoesSoltas, 'Uma anotação sem ligação com um elemento não foi desenhada.', 'N anotações sem ligação com um elemento não foram desenhadas.'));

  const titulo = nomeDe(todos(doc, 'collaboration')[0] ?? doc.documentElement) || nomeDe(comConteudo[0]) || '';
  return { fluxo: { titulo, raias, nos, conexoes, anotacoes }, avisos, nome: titulo };
}
